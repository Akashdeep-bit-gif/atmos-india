process.on('unhandledRejection', (e) => console.warn('[WARN] Async error:', e?.message || e));
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const mysql = require('mysql2/promise');
const { spawn } = require('child_process');
const readline = require('readline');
const path = require('path');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 5000;
const PYTHON_BIN = path.join(__dirname, '..', 'ml-engine', 'venv', 'Scripts', 'python.exe');
const WORKER_SCRIPT = path.join(__dirname, '..', 'ml-engine', 'predict_worker.py');
const http = axios.create({ timeout: 9500 });
const CACHE_TTL = 60 * 1000;
const cache = new Map();
let gridCache = { ts: 0, data: null };
let memoryHistory = [];
let dbPool = null;

const INDIA_HUBS = [
  { city: 'New Delhi', state: 'Delhi', region: 'North', lat: 28.6139, lon: 77.2090 },
  { city: 'Kolkata', state: 'West Bengal', region: 'East', lat: 22.5726, lon: 88.3639 },
  { city: 'Mumbai', state: 'Maharashtra', region: 'West', lat: 19.0760, lon: 72.8777 },
  { city: 'Bengaluru', state: 'Karnataka', region: 'South', lat: 12.9716, lon: 77.5946 },
  { city: 'Chennai', state: 'Tamil Nadu', region: 'South', lat: 13.0827, lon: 80.2707 },
  { city: 'Hyderabad', state: 'Telangana', region: 'South', lat: 17.3850, lon: 78.4867 },
  { city: 'Pune', state: 'Maharashtra', region: 'West', lat: 18.5204, lon: 73.8567 },
  { city: 'Ahmedabad', state: 'Gujarat', region: 'West', lat: 23.0225, lon: 72.5714 },
  { city: 'Jaipur', state: 'Rajasthan', region: 'North', lat: 26.9124, lon: 75.7873 },
  { city: 'Lucknow', state: 'Uttar Pradesh', region: 'North', lat: 26.8467, lon: 80.9462 },
  { city: 'Patna', state: 'Bihar', region: 'East', lat: 25.5941, lon: 85.1376 },
  { city: 'Bhubaneswar', state: 'Odisha', region: 'East', lat: 20.2961, lon: 85.8245 },
  { city: 'Bardhaman', state: 'West Bengal', region: 'East', lat: 23.2324, lon: 87.8615 },
  { city: 'Guwahati', state: 'Assam', region: 'Central & NE', lat: 26.1445, lon: 91.7362 },
  { city: 'Bhopal', state: 'Madhya Pradesh', region: 'Central & NE', lat: 23.2599, lon: 77.4126 },
  { city: 'Chandigarh', state: 'Chandigarh', region: 'North', lat: 30.7333, lon: 76.7794 },
];

try {
  dbPool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'aqi_forecast_db',
    connectionLimit: 5,
  });
} catch {}

let pyWorker = null, reqSeq = 0;
const pending = new Map();
function bootWorker() {
  pyWorker = spawn(PYTHON_BIN, [WORKER_SCRIPT], { stdio: ['pipe', 'pipe', 'pipe'] });
  readline.createInterface({ input: pyWorker.stdout }).on('line', (line) => {
    try {
      const msg = JSON.parse(line);
      if (msg.status === 'READY') return;
      const p = pending.get(msg.req_id);
      if (p) { pending.delete(msg.req_id); msg.ok ? p.resolve(msg.data) : p.reject(new Error(msg.error)); }
    } catch {}
  });
  pyWorker.on('close', () => setTimeout(bootWorker, 500));
}
bootWorker();

function runMl(city, history, pollutants, weather) {
  return new Promise((resolve, reject) => {
    const req_id = ++reqSeq;
    const t = setTimeout(() => { pending.delete(req_id); reject(new Error('ML timeout')); }, 5000);
    pending.set(req_id, {
      resolve: (d) => { clearTimeout(t); resolve(d); },
      reject: (e) => { clearTimeout(t); reject(e); },
    });
    pyWorker.stdin.write(JSON.stringify({ req_id, city, history, pollutants, weather }) + '\n');
  });
}

function cpcbAqi(p) {
  const bp = {
    pm25: [[0,30,0,50],[30,60,51,100],[60,90,101,200],[90,120,201,300],[120,250,301,400],[250,500,401,500]],
    pm10: [[0,50,0,50],[50,100,51,100],[100,250,101,200],[250,350,201,300],[350,430,301,400],[430,600,401,500]],
    no2:  [[0,40,0,50],[40,80,51,100],[80,180,101,200],[180,280,201,300],[280,400,301,400],[400,600,401,500]],
    so2:  [[0,40,0,50],[40,80,51,100],[80,380,101,200],[380,800,201,300],[800,1600,301,400],[1600,2400,401,500]],
    o3:   [[0,50,0,50],[50,100,51,100],[100,168,101,200],[168,208,201,300],[208,748,301,400],[748,1000,401,500]],
    co:   [[0,1,0,50],[1,2,51,100],[2,10,101,200],[10,17,201,300],[17,34,301,400],[34,50,401,500]],
  };
  const names = { pm25: 'PM2.5', pm10: 'PM10', no2: 'NO₂', so2: 'SO₂', o3: 'O₃', co: 'CO' };
  let max = 0, dominant = 'PM2.5';
  for (const [k, list] of Object.entries(bp)) {
    const v = Math.max(0, Number(p[k] || 0));
    let sub = 500;
    for (const [cL, cH, iL, iH] of list) if (v >= cL && v <= cH) { sub = ((iH - iL) / (cH - cL)) * (v - cL) + iL; break; }
    if (sub >= max) { max = sub; dominant = names[k]; }
  }
  return { aqi: Math.round(max), dominant };
}

// Official CPCB Rolling Standard: 24h mean for PM2.5/PM10/NO2/SO2, 8h mean for O3/CO
function computeRollingCpcb(hourly, anchorIdx, fallback) {
  const meanSlice = (arr, hrs) => {
    const start = Math.max(0, anchorIdx - hrs + 1);
    const s = (arr || []).slice(start, anchorIdx + 1).filter(v => v != null);
    return s.length ? s.reduce((a, b) => a + b, 0) / s.length : null;
  };
  const p = {
    pm25: Number((meanSlice(hourly.pm2_5, 24) ?? fallback.pm25).toFixed(2)),
    pm10: Number((meanSlice(hourly.pm10, 24) ?? fallback.pm10).toFixed(2)),
    no2:  Number((meanSlice(hourly.nitrogen_dioxide, 24) ?? fallback.no2).toFixed(2)),
    so2:  Number((meanSlice(hourly.sulphur_dioxide, 24) ?? fallback.so2).toFixed(2)),
    o3:   Number((meanSlice(hourly.ozone, 8) ?? fallback.o3).toFixed(2)),
    co:   Number(((meanSlice(hourly.carbon_monoxide, 8) ?? fallback.co * 1000) / 1000).toFixed(2)),
  };
  return { pollutants: p, ...cpcbAqi(p) };
}

const getCategory = (a) => a <= 50 ? 'Good' : a <= 100 ? 'Moderate' : a <= 200 ? 'Poor' : a <= 300 ? 'Very Poor' : a <= 400 ? 'Severe' : 'Hazardous';

async function resolvePin(pin) {
  try {
    const r = await http.get(`https://api.postalpincode.in/pincode/${pin}`);
    const po = r.data?.[0]?.PostOffice?.[0];
    if (!po) return null;
    const g = await http.get('https://geocoding-api.open-meteo.com/v1/search', { params: { name: po.District, count: 1, countryCode: 'IN' } });
    const p = g.data.results?.[0];
    return p ? { city: `${po.Name} (${pin})`, admin1: po.State, admin2: po.District, country: 'India', elevation: p.elevation ?? null, latitude: p.latitude, longitude: p.longitude } : null;
  } catch { return null; }
}

async function resolveLocation({ cityQuery, lat, lon, indiaOnly }) {
  if (lat !== undefined && lon !== undefined && !Number.isNaN(Number(lat))) {
    const nLat = Number(lat), nLon = Number(lon);
    try {
      const r = await http.get('https://api.bigdatacloud.net/data/reverse-geocode-client', { params: { latitude: nLat, longitude: nLon } });
      return { city: r.data.city || r.data.locality || 'GPS Station', admin1: r.data.principalSubdivision || '', admin2: '', country: r.data.countryName || 'India', elevation: null, latitude: nLat, longitude: nLon };
    } catch { return { city: 'GPS Station', admin1: '', admin2: '', country: 'India', elevation: null, latitude: nLat, longitude: nLon }; }
  }
  if (/^\d{6}$/.test(cityQuery)) { const p = await resolvePin(cityQuery); if (p) return p; }
  let res = [];
  if (indiaOnly) {
    const r = await http.get('https://geocoding-api.open-meteo.com/v1/search', { params: { name: cityQuery, count: 5, countryCode: 'IN' } });
    res = r.data.results || [];
  }
  if (!res.length) {
    const r = await http.get('https://geocoding-api.open-meteo.com/v1/search', { params: { name: cityQuery, count: 5 } });
    res = r.data.results || [];
  }
  if (!res.length) { const e = new Error(`Location "${cityQuery}" not found.`); e.statusCode = 404; throw e; }
  const p = res[0];
  return { city: p.name, admin1: p.admin1 || '', admin2: p.admin2 || '', country: p.country || 'India', elevation: p.elevation ?? null, latitude: p.latitude, longitude: p.longitude };
}

app.get('/api/india/search', async (req, res) => {
  const q = (req.query.q || '').trim();
  if (q.length < 2) return res.json([]);
  try {
    if (/^\d{6}$/.test(q)) { const p = await resolvePin(q); return res.json(p ? [{ id: Number(q), name: p.city, admin1: p.admin1, admin2: p.admin2, country: 'India', latitude: p.latitude, longitude: p.longitude }] : []); }
    const params = { name: q, count: 8, format: 'json' };
    if (req.query.scope !== 'global') params.countryCode = 'IN';
    const r = await http.get('https://geocoding-api.open-meteo.com/v1/search', { params });
    res.json((r.data.results || []).map((p) => ({ id: p.id, name: p.name, admin1: p.admin1 || '', admin2: p.admin2 || '', country: p.country || 'India', latitude: p.latitude, longitude: p.longitude })));
  } catch { res.json([]); }
});

app.get('/api/india/grid', async (req, res) => {
  if (req.query.refresh !== 'true' && gridCache.data && Date.now() - gridCache.ts < CACHE_TTL) return res.json(gridCache.data);
  try {
    const r = await http.get('https://air-quality-api.open-meteo.com/v1/air-quality', {
      params: {
        latitude: INDIA_HUBS.map(s => s.lat).join(','),
        longitude: INDIA_HUBS.map(s => s.lon).join(','),
        current: 'pm2_5,pm10,nitrogen_dioxide,sulphur_dioxide,ozone,carbon_monoxide',
        hourly: 'pm2_5,pm10,nitrogen_dioxide,sulphur_dioxide,ozone,carbon_monoxide',
        past_days: 1,
        forecast_days: 1,
        timezone: 'auto',
      },
    });
    const list = Array.isArray(r.data) ? r.data : [r.data];
    const grid = INDIA_HUBS.map((st, i) => {
      const c = list[i]?.current || {}, h = list[i]?.hourly || { time: [] };
      const instant = { pm25: c.pm2_5 ?? 0, pm10: c.pm10 ?? 0, no2: c.nitrogen_dioxide ?? 0, so2: c.sulphur_dioxide ?? 0, o3: c.ozone ?? 0, co: (c.carbon_monoxide ?? 0) / 1000 };
      let idx = h.time.findIndex(t => t.startsWith((c.time || '').slice(0, 13)));
      if (idx < 0) idx = Math.max(0, h.time.length - 1);
      const { aqi, dominant, pollutants } = computeRollingCpcb(h, idx, instant);
      return { ...st, live_aqi: aqi, category: getCategory(aqi), dominant_pollutant: dominant, pm25: Number(pollutants.pm25.toFixed(1)) };
    });
    gridCache = { ts: Date.now(), data: grid };
    res.json(grid);
  } catch { res.status(503).json({ error: 'Grid sync failed' }); }
});

app.get('/api/aqi', async (req, res) => {
  const { city, lat, lon, refresh, scope } = req.query;
  const indiaOnly = scope !== 'global';
  const key = lat !== undefined ? `gps:${Number(lat).toFixed(2)},${Number(lon).toFixed(2)}` : `${indiaOnly ? 'IN' : 'GL'}:${(city || 'Kolkata').trim().toLowerCase()}`;
  if (refresh !== 'true' && cache.has(key) && Date.now() - cache.get(key).ts < CACHE_TTL) return res.json(cache.get(key).data);

  try {
    const t0 = performance.now();
    const meta = await resolveLocation({ cityQuery: (city || 'Kolkata').trim(), lat, lon, indiaOnly });
    const [aqRes, wxRes] = await Promise.all([
      http.get('https://air-quality-api.open-meteo.com/v1/air-quality', {
        params: { latitude: meta.latitude, longitude: meta.longitude, current: 'pm2_5,pm10,nitrogen_dioxide,sulphur_dioxide,ozone,carbon_monoxide,dust,uv_index,aerosol_optical_depth,ammonia,us_aqi,european_aqi', hourly: 'pm2_5,pm10,nitrogen_dioxide,sulphur_dioxide,ozone,carbon_monoxide', past_days: 7, forecast_days: 2, timezone: 'auto' },
      }),
      http.get('https://api.open-meteo.com/v1/forecast', {
        params: { latitude: meta.latitude, longitude: meta.longitude, current: 'temperature_2m,relative_humidity_2m,wind_speed_10m,surface_pressure,visibility', timezone: 'auto' },
      }),
    ]);

    const cur = aqRes.data.current, wx = wxRes.data.current || {}, h = aqRes.data.hourly;
    const instant = { pm25: Number((cur.pm2_5 ?? 0).toFixed(2)), pm10: Number((cur.pm10 ?? 0).toFixed(2)), no2: Number((cur.nitrogen_dioxide ?? 0).toFixed(2)), so2: Number((cur.sulphur_dioxide ?? 0).toFixed(2)), o3: Number((cur.ozone ?? 0).toFixed(2)), co: Number(((cur.carbon_monoxide ?? 0) / 1000).toFixed(2)) };
    const satellite = { dust: Number((cur.dust ?? 0).toFixed(1)), uv_index: Number((cur.uv_index ?? 0).toFixed(1)), aod: Number((cur.aerosol_optical_depth ?? 0).toFixed(2)), ammonia: Number((cur.ammonia ?? 0).toFixed(1)), us_aqi: Math.round(cur.us_aqi ?? 0), eu_aqi: Math.round(cur.european_aqi ?? 0) };
    const weather = { temperature: Number((wx.temperature_2m ?? 0).toFixed(1)), humidity: Math.round(wx.relative_humidity_2m ?? 0), wind_speed: Number((wx.wind_speed_10m ?? 0).toFixed(1)), pressure: Math.round(wx.surface_pressure ?? 1013), visibility_km: Number(((wx.visibility ?? 10000) / 1000).toFixed(1)) };

    let idx = h.time.findIndex(t => t.startsWith((cur.time || '').slice(0, 13)));
    if (idx < 24) idx = Math.min(167, h.time.length - 25);

    const { aqi: live_aqi, dominant, pollutants } = computeRollingCpcb(h, idx, instant);
    const category = getCategory(live_aqi);

    const past7 = [], pastDates = [];
    for (let d = 6; d >= 0; d--) {
      const end = idx - d * 24 + 1, start = Math.max(0, end - 24);
      const avg = a => { const s = (a || []).slice(start, end).filter(v => v != null); return s.length ? s.reduce((x, y) => x + y, 0) / s.length : 0; };
      past7.push(cpcbAqi({ pm25: avg(h.pm2_5), pm10: avg(h.pm10), no2: avg(h.nitrogen_dioxide), so2: avg(h.sulphur_dioxide), o3: avg(h.ozone), co: avg(h.carbon_monoxide) / 1000 }).aqi);
      pastDates.push(new Date(h.time[Math.max(0, end - 1)]).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
    }
    past7[past7.length - 1] = live_aqi;

    const next24 = [];
    for (let i = idx + 1; i <= Math.min(h.time.length - 1, idx + 24); i++) {
      next24.push({ time: (h.time[i] || '').slice(11, 16), aqi: cpcbAqi({ pm25: h.pm2_5[i] ?? instant.pm25, pm10: h.pm10[i] ?? instant.pm10, no2: h.nitrogen_dioxide[i] ?? instant.no2, so2: h.sulphur_dioxide[i] ?? instant.so2, o3: h.ozone[i] ?? instant.o3, co: (h.carbon_monoxide[i] ?? instant.co * 1000) / 1000 }).aqi });
    }

    let clean_window = null;
    if (next24.length >= 3) {
      let best = Infinity, bIdx = 0;
      for (let i = 0; i <= next24.length - 3; i++) { const a = (next24[i].aqi + next24[i+1].aqi + next24[i+2].aqi) / 3; if (a < best) { best = a; bIdx = i; } }
      clean_window = { start_time: next24[bIdx].time, end_time: next24[Math.min(next24.length - 1, bIdx + 3)].time, avg_aqi: Math.round(best) };
    }

    const mlT0 = performance.now();
    const ml = await runMl(meta.city, past7, pollutants, weather);
    const mlMs = Number((performance.now() - mlT0).toFixed(1));

    const payload = {
      ...meta,
      elevation: meta.elevation ?? (aqRes.data.elevation != null ? Math.round(aqRes.data.elevation) : null),
      observed_at: cur.time,
      live_aqi,
      instant_aqi: cpcbAqi(instant).aqi,
      category,
      dominant_pollutant: dominant,
      pollutants,
      satellite,
      weather,
      clean_window,
      hourly_24h: next24,
      telemetry_timing: { total_ms: Math.round(performance.now() - t0), ml_inference_ms: mlMs },
      chart_series: [
        ...past7.map((v, i) => ({ date: pastDates[i], actual_aqi: v, predicted_aqi: i === past7.length - 1 ? v : null })),
        ...ml.forecast.map(f => ({ date: f.day_label, actual_aqi: null, predicted_aqi: f.predicted_aqi, range: [f.lower_bound, f.upper_bound] })),
      ],
      predicted_peak: ml.predicted_peak,
      model_diagnostics: ml.model_diagnostics,
    };

    cache.set(key, { ts: Date.now(), data: payload });
    const log = { id: Date.now(), city_name: payload.city, live_aqi, aqi_category: category, predicted_peak_aqi: ml.predicted_peak.aqi, searched_at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) };
    memoryHistory = [log, ...memoryHistory.slice(0, 14)];
    if (dbPool) dbPool.execute('INSERT INTO prediction_logs (city_name, country, latitude, longitude, live_aqi, aqi_category, dominant_pollutant, predicted_peak_aqi, predicted_peak_date, data_source) VALUES (?,?,?,?,?,?,?,?,?,?)', [payload.city, payload.country, payload.latitude, payload.longitude, live_aqi, category, dominant, ml.predicted_peak.aqi, ml.predicted_peak.date, 'CPCB_24H_ROLLING_CAMS']).catch(() => {});

    res.json(payload);
  } catch (err) {
    res.status(err.statusCode || 503).json({ error: err.message || 'Telemetry unavailable.' });
  }
});

app.get('/api/history', async (_req, res) => {
  if (dbPool) {
    try {
      const [rows] = await dbPool.query('SELECT id, city_name, live_aqi, aqi_category, predicted_peak_aqi, DATE_FORMAT(searched_at, "%b %d, %H:%i") AS searched_at FROM prediction_logs ORDER BY id DESC LIMIT 10');
      return res.json(rows);
    } catch {}
  }
  res.json(memoryHistory);
});


const __distDir = require('path').join(__dirname, '../frontend/dist');
if (require('fs').existsSync(__distDir)) {
  app.use(express.static(__distDir));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(require('path').join(__distDir, 'index.html')));
}
app.listen(PORT, () => console.log(`[OK] ATMOS CPCB-Aligned Backend live on http://localhost:${PORT}`));