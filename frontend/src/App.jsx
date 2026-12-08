import React, { useState, useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Search, Wind, ShieldCheck, AlertTriangle, Database, MapPin, Radio, RefreshCw, ArrowUpRight, ArrowDownRight, Clock, CheckCircle2, XCircle, Navigation, Download, Sun, GitCompare, Eye, Flame, Building2, Cpu, Layers, ChevronRight, Sparkles, X, Info, TrendingUp } from 'lucide-react';
import {
  ResponsiveContainer, ComposedChart, Line, Area, BarChart, Bar, XAxis, YAxis,
  Tooltip, CartesianGrid, ReferenceLine, Cell
} from 'recharts';

const API_BASE = import.meta.env.VITE_API_URL || '/api';
const PRESET_CITIES = ['Kolkata', 'New Delhi', 'Mumbai', 'Bengaluru', 'Chennai', 'Hyderabad', 'Bardhaman', 'Pune'];
const INDIA_REGIONS = ['All India', 'East', 'North', 'West', 'South', 'Central & NE'];

const CPCB_BANDS = [
  { label: 'Good', range: '0–50', color: '#10B981' },
  { label: 'Moderate', range: '51–100', color: '#F59E0B' },
  { label: 'Poor', range: '101–200', color: '#F97316' },
  { label: 'Very Poor', range: '201–300', color: '#EF4444' },
  { label: 'Severe', range: '301–400', color: '#DB2777' },
  { label: 'Hazardous', range: '401–500', color: '#7E22CE' },
];

const THEME = {
  Good: {
    pill: 'bg-emerald-500/15 text-emerald-900 border-emerald-400/40',
    dot: 'bg-emerald-500',
    stroke: '#10B981',
    aura: 'from-sky-400/30 via-emerald-300/20 to-teal-200/30',
    sky: 'https://images.unsplash.com/photo-1513002749550-c59d786b8e6c?auto=format&fit=crop&w=1200&q=80',
    advisory: 'Crisp atmospheric dispersion. Ideal conditions for outdoor sports, running, and natural cross-ventilation.'
  },
  Moderate: {
    pill: 'bg-amber-500/15 text-amber-950 border-amber-400/40',
    dot: 'bg-amber-500',
    stroke: '#F59E0B',
    aura: 'from-amber-300/30 via-sky-200/20 to-emerald-200/25',
    sky: 'https://images.unsplash.com/photo-1504608524841-42fe6f032b4b?auto=format&fit=crop&w=1200&q=80',
    advisory: 'Acceptable ambient air quality. Sensitive individuals should moderate prolonged exertion near heavy traffic corridors.'
  },
  Poor: {
    pill: 'bg-orange-500/15 text-orange-950 border-orange-400/40',
    dot: 'bg-orange-500',
    stroke: '#F97316',
    aura: 'from-orange-400/30 via-amber-300/20 to-rose-300/25',
    sky: 'https://images.unsplash.com/photo-1534088568595-a066f410bcda?auto=format&fit=crop&w=1200&q=80',
    advisory: 'Elevated particulate load. Use N95 protection during extended commutes and limit strenuous outdoor workouts.'
  },
  'Very Poor': {
    pill: 'bg-red-500/15 text-red-950 border-red-400/40',
    dot: 'bg-red-500',
    stroke: '#EF4444',
    aura: 'from-rose-400/30 via-orange-300/20 to-amber-300/25',
    sky: 'https://images.unsplash.com/photo-1485236715568-ddc5ee6ca227?auto=format&fit=crop&w=1200&q=80',
    advisory: 'High respiratory load. Avoid outdoor exertion and keep indoor HEPA air purifiers active.'
  },
  Severe: {
    pill: 'bg-pink-600/15 text-pink-950 border-pink-400/40',
    dot: 'bg-pink-600',
    stroke: '#DB2777',
    aura: 'from-pink-500/30 via-rose-400/20 to-indigo-400/25',
    sky: 'https://images.unsplash.com/photo-1485236715568-ddc5ee6ca227?auto=format&fit=crop&w=1200&q=80',
    advisory: 'Critical air quality episode. Minimize outdoor transit and keep windows sealed.'
  },
  Hazardous: {
    pill: 'bg-purple-600/15 text-purple-950 border-purple-400/40',
    dot: 'bg-purple-600',
    stroke: '#7E22CE',
    aura: 'from-purple-500/30 via-pink-400/20 to-slate-400/25',
    sky: 'https://images.unsplash.com/photo-1485236715568-ddc5ee6ca227?auto=format&fit=crop&w=1200&q=80',
    advisory: 'Severe atmospheric emergency. Remain indoors with active air filtration.'
  }
};

const POLLUTANTS = [
  { key: 'pm25', label: 'PM2.5', name: 'Fine Particulate Matter', unit: 'µg/m³', limit: 60, window: '24h Mean', source: 'Vehicular exhaust, biomass combustion & secondary aerosols', impact: 'Penetrates deep into alveolar lung tissue and bloodstream.' },
  { key: 'pm10', label: 'PM10', name: 'Respirable Coarse Dust', unit: 'µg/m³', limit: 100, window: '24h Mean', source: 'Road dust resuspension, construction & windblown mineral dust', impact: 'Irritates upper respiratory airways and triggers bronchial inflammation.' },
  { key: 'no2', label: 'NO₂', name: 'Nitrogen Dioxide', unit: 'µg/m³', limit: 80, window: '24h Mean', source: 'Internal combustion engines, thermal power plants & industrial boilers', impact: 'Lowers immunity to respiratory infections and aggravates asthma.' },
  { key: 'so2', label: 'SO₂', name: 'Sulphur Dioxide', unit: 'µg/m³', limit: 80, window: '24h Mean', source: 'Coal-fired power generation, refineries & diesel freight', impact: 'Causes bronchoconstriction and reacts to form fine sulfate aerosols.' },
  { key: 'o3', label: 'O₃', name: 'Tropospheric Ozone', unit: 'µg/m³', limit: 100, window: '8h Mean', source: 'Photochemical sunlight reaction between NOx and volatile organic compounds', impact: 'Peaks in afternoon sunlight; causes chest tightness and airway irritation.' },
  { key: 'co', label: 'CO', name: 'Carbon Monoxide', unit: 'mg/m³', limit: 2.0, window: '8h Mean', source: 'Incomplete fuel combustion in congested urban traffic', impact: 'Reduces oxygen delivery to vital organs and cardiovascular tissue.' },
];

const getCat = (a) => (a <= 50 ? 'Good' : a <= 100 ? 'Moderate' : a <= 200 ? 'Poor' : a <= 300 ? 'Very Poor' : a <= 400 ? 'Severe' : 'Hazardous');

function RadialGauge({ aqi, stroke, category }) {
  const pct = Math.min(1, Math.max(0, (Number(aqi) || 0) / 500));
  const r = 50, c = 2 * Math.PI * r;
  return (
    <div className="relative w-32 h-32 flex items-center justify-center shrink-0">
      <svg className="w-full h-full -rotate-[225deg]" viewBox="0 0 120 120">
        <circle cx="60" cy="60" r={r} fill="none" stroke="rgba(15,23,42,0.08)" strokeWidth="10" strokeDasharray={`${c * 0.75} ${c}`} strokeLinecap="round" />
        <circle cx="60" cy="60" r={r} fill="none" stroke={stroke} strokeWidth="10" strokeDasharray={`${c * 0.75} ${c}`} strokeDashoffset={c * (1 - pct * 0.75)} strokeLinecap="round" className="transition-all duration-700" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Index</span>
        <span className="text-lg font-extrabold text-slate-900 font-mono-num">{Math.round(pct * 100)}%</span>
        <span className="text-[10px] font-semibold text-slate-600">{category}</span>
      </div>
    </div>
  );
}

function RadarMap({ latitude, longitude, city, aqi, color, scope, grid, onPick }) {
  const ref = useRef(null), mapRef = useRef(null), grpRef = useRef(null);

  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const map = L.map(ref.current, { center: [latitude, longitude], zoom: 11, zoomControl: false, attributionControl: false });
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', { maxZoom: 16 }).addTo(map);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}', { maxZoom: 16 }).addTo(map);
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    mapRef.current = map;
    grpRef.current = L.layerGroup().addTo(map);
    setTimeout(() => map.invalidateSize(), 200);
    return () => { map.remove(); mapRef.current = null; };
  }, []);

  useEffect(() => {
    const map = mapRef.current, grp = grpRef.current;
    if (!map || !grp) return;
    grp.clearLayers();
    if (scope === 'india' && grid?.length) {
      map.flyTo([22.6, 82.8], 4.5, { duration: 0.8 });
      grid.forEach((st) => {
        const s = THEME[st.category] || THEME.Moderate;
        const icon = L.divIcon({
          className: '',
          html: `<div style="padding:2px 7px;border-radius:9999px;background:${s.stroke};color:#fff;font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:700;border:2px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,0.22);cursor:pointer;">${st.live_aqi}</div>`,
          iconSize: [36, 22], iconAnchor: [18, 11],
        });
        L.marker([st.lat, st.lon], { icon }).bindTooltip(`${st.city} • AQI ${st.live_aqi}`).on('click', () => onPick(st.city)).addTo(grp);
      });
      return;
    }
    map.flyTo([latitude, longitude], 11, { duration: 0.8 });
    L.circle([latitude, longitude], { radius: 9000, color, weight: 1.5, fillColor: color, fillOpacity: 0.1 }).addTo(grp);
    const icon = L.divIcon({
      className: '',
      html: `<div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;"><span class="station-pulse" style="position:absolute;width:28px;height:28px;border-radius:9999px;background:${color};"></span><span style="position:relative;width:14px;height:14px;border-radius:9999px;background:${color};border:2.5px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.3);"></span></div>`,
      iconSize: [28, 28], iconAnchor: [14, 14],
    });
    L.marker([latitude, longitude], { icon }).addTo(grp);
  }, [latitude, longitude, city, aqi, color, scope, grid]);

  return <div ref={ref} className="w-full h-64 rounded-2xl overflow-hidden border border-white/80 shadow-inner z-0" />;
}

export default function App() {
  const [query, setQuery] = useState('Kolkata');
  const [searchScope, setSearchScope] = useState('india');
  const [suggestions, setSuggestions] = useState([]);
  const [showDrop, setShowDrop] = useState(false);
  const [data, setData] = useState(null);
  const [indiaGrid, setIndiaGrid] = useState([]);
  const [region, setRegion] = useState('All India');
  const [sortDesc, setSortDesc] = useState(true);
  const [mapScope, setMapScope] = useState('station');
  const [compareCity, setCompareCity] = useState('');
  const [compareData, setCompareData] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [modal, setModal] = useState(null);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [lastSync, setLastSync] = useState('');
  const activeTargetRef = useRef({ city: 'Kolkata' });
  const boxRef = useRef(null);

  useEffect(() => {
    const fn = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setShowDrop(false); };
    document.addEventListener('mousedown', fn);
    return () => document.removeEventListener('mousedown', fn);
  }, []);

  useEffect(() => {
    if (query.trim().length < 2) { setSuggestions([]); return; }
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`${API_BASE}/india/search?q=${encodeURIComponent(query.trim())}&scope=${searchScope}`);
        if (r.ok) setSuggestions(await r.json());
      } catch {}
    }, 220);
    return () => clearTimeout(t);
  }, [query, searchScope]);

  const loadHistory = async () => {
    try { const r = await fetch(`${API_BASE}/history`); if (r.ok) setHistory(await r.json()); } catch {}
  };

  const loadGrid = async (refresh = false) => {
    try {
      const r = await fetch(`${API_BASE}/india/grid${refresh ? '?refresh=true' : ''}`);
      if (r.ok) { const g = await r.json(); if (Array.isArray(g)) setIndiaGrid(g); }
    } catch {}
  };

  const loadStation = async ({ city, lat, lon, label, refresh = false, silent = false }) => {
    if (!silent) setLoading(true);
    setError(null); setShowDrop(false);
    try {
      const p = new URLSearchParams({ scope: searchScope });
      if (lat !== undefined) { p.set('lat', lat); p.set('lon', lon); }
      else { const c = (city || query).trim(); if (!c) return; setQuery(c); p.set('city', c); }
      if (refresh) p.set('refresh', 'true');
      const r = await fetch(`${API_BASE}/aqi?${p}`);
      const b = await r.json();
      if (!r.ok) throw new Error(b.error || 'Telemetry sync failed.');
      if (label) b.city = label;
      setData(b);
      activeTargetRef.current = lat !== undefined ? { lat, lon, label: label || b.city } : { city: b.city };
      setLastSync(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      if (lat !== undefined && !silent) setQuery(b.city);
      loadHistory();
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  };

  useEffect(() => {
    loadStation({ city: 'Kolkata' });
    loadGrid();
    const onPrompt = (e) => { e.preventDefault(); setInstallPrompt(e); };
    const onWake = () => { if (document.visibilityState === 'visible') { loadStation({ ...activeTargetRef.current, refresh: true, silent: true }); loadGrid(true); } };
    const timer = setInterval(() => { loadStation({ ...activeTargetRef.current, refresh: true, silent: true }); loadGrid(true); }, 60000);
    window.addEventListener('beforeinstallprompt', onPrompt);
    document.addEventListener('visibilitychange', onWake);
    return () => { clearInterval(timer); window.removeEventListener('beforeinstallprompt', onPrompt); document.removeEventListener('visibilitychange', onWake); };
  }, []);

  const handleGps = () => {
    if (!navigator.geolocation) return;
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { setGpsLoading(false); loadStation({ lat: pos.coords.latitude, lon: pos.coords.longitude, refresh: true }); },
      () => { setGpsLoading(false); setError('GPS access denied. Search any city or 6-digit PIN manually.'); }
    );
  };

  const handleCompare = async (e) => {
    e.preventDefault();
    if (!compareCity.trim()) return;
    const r = await fetch(`${API_BASE}/aqi?city=${encodeURIComponent(compareCity.trim())}&scope=${searchScope}`);
    if (r.ok) setCompareData(await r.json());
  };

  const exportCsv = () => {
    if (!data) return;
    const rows = [['Date', 'Observed_AQI', 'Predicted_AQI'], ...data.chart_series.map(r => [r.date, r.actual_aqi ?? '', r.predicted_aqi ?? ''])];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([rows.map(r => r.join(',')).join('\n')], { type: 'text/csv' }));
    a.download = `ATMOS_${data.city}_Report.csv`;
    a.click();
  };

  const theme = data ? (THEME[data.category] || THEME.Moderate) : THEME.Moderate;
  const delta = data ? data.predicted_peak.aqi - data.live_aqi : 0;
  const scalePos = data ? Math.min(97, Math.max(3, (data.live_aqi / 500) * 100)) : 0;
  const forecastDays = data ? data.chart_series.filter(d => d.actual_aqi === null && d.predicted_aqi !== null) : [];
  const diurnal = data?.hourly_24h?.filter((_, i) => i % 2 === 0) || [];
  const gridList = indiaGrid
    .filter(s => region === 'All India' || s.region === region)
    .sort((a, b) => (sortDesc ? b.live_aqi - a.live_aqi : a.live_aqi - b.live_aqi));

  return (
    <div className="min-h-screen pb-10">
      {/* Floating Spatial Glass Dock */}
      <div className="sticky top-3 z-30 w-full max-w-[1880px] mx-auto px-4 sm:px-6 xl:px-8">
        <header className="spatial-glass rounded-3xl px-4 sm:px-6 py-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-center gap-3.5 flex-wrap">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500 via-teal-600 to-cyan-700 text-white flex items-center justify-center shadow-lg shadow-teal-600/25">
              <Wind className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-lg font-extrabold tracking-tight text-slate-900">ATMOS</span>
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-gradient-to-r from-emerald-500/15 to-cyan-500/15 text-teal-900 border border-teal-400/30">
                  India Spatial
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] sm:text-xs font-bold bg-teal-50/90 text-teal-800 border border-teal-200/80 whitespace-nowrap"><Radio className="w-3 h-3 text-teal-600 animate-pulse shrink-0" /><span>Live 60s</span>{lastSync && <span className="font-mono-num text-teal-700">• {lastSync}</span>}</span>
              </div>
              <p className="text-xs text-slate-500 hidden sm:block">Satellite Atmospheric Intelligence & Recursive ML Forecasting</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div ref={boxRef} className="relative flex-1 sm:w-80 lg:w-96">
              <form onSubmit={(e) => { e.preventDefault(); loadStation({ city: query }); }} className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={query}
                    onFocus={() => setShowDrop(true)}
                    onChange={(e) => { setQuery(e.target.value); setShowDrop(true); }}
                    placeholder="City, district, or 6-digit PIN..."
                    className="w-full pl-10 pr-20 py-2.5 rounded-2xl bg-white/80 border border-white text-sm font-medium text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/40 shadow-2xs"
                  />
                  <button
                    type="button"
                    onClick={() => setSearchScope(s => s === 'india' ? 'global' : 'india')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-xl bg-slate-900/5 hover:bg-slate-900/10 text-[10px] font-bold text-teal-800 cursor-pointer"
                  >
                    {searchScope === 'india' ? 'INDIA' : 'GLOBAL'}
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-slate-900 to-teal-900 hover:from-teal-700 hover:to-cyan-700 text-white font-semibold text-sm shadow-md shadow-slate-900/15 transition cursor-pointer"
                >
                  {loading ? '...' : 'Analyze'}
                </button>
              </form>

              {showDrop && suggestions.length > 0 && (
                <div className="absolute left-0 right-0 mt-2 rounded-2xl bg-white/95 backdrop-blur-2xl border border-white shadow-2xl overflow-hidden z-50">
                  {suggestions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => { setQuery(s.name); loadStation({ lat: s.latitude, lon: s.longitude, label: s.name }); }}
                      className="w-full px-4 py-2.5 text-left hover:bg-teal-50/70 flex items-center justify-between text-xs border-b border-slate-100 last:border-0 cursor-pointer"
                    >
                      <div>
                        <p className="font-bold text-slate-900">{s.name}</p>
                        <p className="text-[11px] text-slate-500">{[s.admin2, s.admin1, s.country].filter(Boolean).join(', ')}</p>
                      </div>
                      <span className="font-mono-num text-[10px] text-slate-400">{s.latitude.toFixed(2)}°N</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button onClick={handleGps} className="spatial-pill active:scale-[0.98] transition-transform duration-150 px-3.5 py-2.5 rounded-2xl text-xs font-semibold text-teal-900 hover:bg-white flex items-center gap-1.5 cursor-pointer">
              <Navigation className={`w-3.5 h-3.5 ${gpsLoading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Near Me</span>
            </button>

            <button onClick={() => setModal({ type: 'cpcb' })} className="spatial-pill active:scale-[0.98] transition-transform duration-150 px-3.5 py-2.5 rounded-2xl text-xs font-semibold text-indigo-900 hover:bg-white flex items-center gap-1.5 cursor-pointer">
              <Info className="w-3.5 h-3.5 text-indigo-600" />
              <span>Specs & CPCB</span>
            </button>

            <button onClick={() => { loadStation({ city: data?.city || query, refresh: true }); loadGrid(true); }} className="spatial-pill active:scale-[0.98] transition-transform duration-150 p-2.5 rounded-2xl text-slate-700 hover:bg-white cursor-pointer" title="Refresh">
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>

            {installPrompt && (<button onClick={async () => { installPrompt.prompt(); await installPrompt.userChoice; setInstallPrompt(null); }} className="px-3.5 py-2.5 rounded-2xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold shadow-sm cursor-pointer">Install App</button>)}{data && (
              <button onClick={exportCsv} className="spatial-pill active:scale-[0.98] transition-transform duration-150 px-3.5 py-2.5 rounded-2xl text-xs font-semibold text-slate-800 hover:bg-white flex items-center gap-1.5 cursor-pointer">
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">CSV</span>
              </button>
            )}
          </div>
        </header>

        {/* Quick Hub Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-2 pt-2.5 text-xs">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {PRESET_CITIES.map((c) => {
              const active = data?.city?.toLowerCase() === c.toLowerCase();
              return (
                <button
                  key={c}
                  onClick={() => loadStation({ city: c })}
                  className={`px-3.5 py-1.5 rounded-full font-semibold transition cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'spatial-pill active:scale-[0.98] transition-transform duration-150 text-slate-600 hover:text-slate-950 hover:bg-white'
                  }`}
                >
                  {c}
                </button>
              );
            })}
          </div>
          {installPrompt && (<button onClick={async () => { installPrompt.prompt(); await installPrompt.userChoice; setInstallPrompt(null); }} className="px-3.5 py-2.5 rounded-2xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold shadow-sm cursor-pointer">Install App</button>)}{data && (
            <div className="hidden md:flex items-center gap-3 text-[11px] font-mono-num text-slate-600 spatial-pill active:scale-[0.98] transition-transform duration-150 px-3.5 py-1 rounded-full">
              <span className="flex items-center gap-1"><Clock className="w-3 h-3 text-teal-600" /> {data.observed_at?.replace('T', ' ')}</span>
              <span>•</span>
              <span>IPC: <strong className="text-slate-900">{data.telemetry_timing?.ml_inference_ms}ms</strong></span>
            </div>
          )}
        </div>
      </div>

      {/* Main Spatial Bento Grid */}
      <main className="w-full max-w-[1880px] mx-auto px-4 sm:px-6 xl:px-8 mt-5 space-y-6">
        {error && (
          <div className="spatial-glass rounded-3xl p-5 border-red-300 flex items-center justify-between">
            <div className="flex items-center gap-3 text-red-800 text-sm font-medium">
              <XCircle className="w-5 h-5 text-red-600" />
              <span>{error}</span>
            </div>
            <button onClick={() => loadStation({ city: query, refresh: true })} className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold cursor-pointer">Retry</button>
          </div>
        )}

        {installPrompt && (<button onClick={async () => { installPrompt.prompt(); await installPrompt.userChoice; setInstallPrompt(null); }} className="px-3.5 py-2.5 rounded-2xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold shadow-sm cursor-pointer">Install App</button>)}{data && (
          <>
            {/* HERO BENTO: Atmospheric Sky Glass Card + Spatial Radar */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 relative rounded-3xl spatial-glass overflow-hidden flex flex-col justify-between min-h-[380px]">
                <img
                  src={theme.sky}
                  alt=""
                  onError={(e) => { e.currentTarget.style.display = 'none'; }}
                  className="absolute inset-0 w-full h-full object-cover opacity-30 mix-blend-multiply pointer-events-none"
                />
                <div className={`absolute inset-0 bg-gradient-to-br ${theme.aura} pointer-events-none`} />

                <div className="relative z-10 p-6 sm:p-8 flex flex-col justify-between h-full space-y-6">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-lg font-extrabold text-slate-900">
                        <MapPin className="w-5 h-5 text-teal-700" />
                        <span>{data.city}{data.admin1 ? `, ${data.admin1}` : ''}</span>
                      </div>
                      <p className="text-xs text-slate-600 font-mono-num mt-0.5">
                        {data.country} • {Number(data.latitude).toFixed(3)}°N, {Number(data.longitude).toFixed(3)}°E
                        {Number.isFinite(Number(data.elevation)) ? ` • Elev ${Math.round(Number(data.elevation))}m` : ''}
                      </p>
                    </div>
                    <span className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-extrabold border backdrop-blur-md ${theme.pill}`}>
                      <span className={`w-2.5 h-2.5 rounded-full ${theme.dot}`} />
                      {data.category}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-6">
                    <div className="flex items-center gap-5">
                      <RadialGauge aqi={data.live_aqi} stroke={theme.stroke} category={data.category} />
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-widest text-slate-600">CPCB 24h National AQI</p>
                        <div className="text-6xl sm:text-7xl font-black tracking-tight text-slate-900 font-mono-num leading-none my-1">
                          {data.live_aqi}
                        </div>
                        <p className="text-xs text-slate-700">
                          Dominant Pollutant: <strong className="font-extrabold text-slate-900">{data.dominant_pollutant}</strong>
                        </p>
                      </div>
                    </div>

                    {data.satellite && (
                      <div className="flex sm:flex-col gap-2.5">
                        <div className="spatial-pill active:scale-[0.98] transition-transform duration-150 px-4 py-2.5 rounded-2xl flex items-center justify-between gap-5">
                          <span className="text-xs font-semibold text-slate-600">US EPA</span>
                          <span className="text-base font-extrabold text-slate-900 font-mono-num">{data.satellite.us_aqi}</span>
                        </div>
                        <div className="spatial-pill active:scale-[0.98] transition-transform duration-150 px-4 py-2.5 rounded-2xl flex items-center justify-between gap-5">
                          <span className="text-xs font-semibold text-slate-600">EU EAQI</span>
                          <span className="text-base font-extrabold text-indigo-700 font-mono-num">{data.satellite.eu_aqi}</span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Spectrum Bar */}
                  <div className="space-y-1.5">
                    <div className="relative h-3 w-full rounded-full overflow-hidden flex bg-white/60 p-0.5 shadow-inner">
                      {CPCB_BANDS.map((b) => (
                        <div key={b.label} style={{ width: '16.666%', backgroundColor: b.color }} className="h-full first:rounded-l-full last:rounded-r-full opacity-90" />
                      ))}
                      <div style={{ left: `${scalePos}%` }} className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-white border-[3px] border-slate-900 shadow-md transition-all duration-500" />
                    </div>
                    <div className="grid grid-cols-6 text-[10px] font-mono-num font-semibold text-slate-600">
                      <span>0 Good</span><span>51 Mod</span><span>101 Poor</span><span>201 V.Poor</span><span>301 Sev</span><span className="text-right">500 Haz</span>
                    </div>
                  </div>

                  {/* Glass Summary Pills */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {data.clean_window && (
                      <div className="spatial-pill active:scale-[0.98] transition-transform duration-150 rounded-2xl p-3.5 flex items-center gap-3">
                        <div className="p-2.5 rounded-xl bg-amber-400/20 text-amber-700"><Sun className="w-4 h-4" /></div>
                        <div>
                          <p className="text-[11px] font-semibold text-slate-500">Cleanest 24h Window</p>
                          <p className="text-xs font-extrabold text-slate-900 font-mono-num">{data.clean_window.start_time} – {data.clean_window.end_time} (Avg {data.clean_window.avg_aqi})</p>
                        </div>
                      </div>
                    )}
                    <div className="spatial-pill active:scale-[0.98] transition-transform duration-150 rounded-2xl p-3.5 flex items-center justify-between">
                      <div>
                        <p className="text-[11px] font-semibold text-slate-500">7-Day ML Forecast Peak</p>
                        <p className="text-xs font-extrabold text-indigo-800 font-mono-num">{data.predicted_peak?.aqi} AQI ({data.predicted_peak?.date})</p>
                      </div>
                      <span className={`inline-flex items-center text-xs font-extrabold font-mono-num ${delta > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                        {delta > 0 ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownRight className="w-4 h-4" />}
                        {Math.abs(delta)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Radar Glass Panel */}
              <div className="lg:col-span-5 spatial-glass rounded-3xl p-6 flex flex-col justify-between gap-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">{mapScope === 'india' ? 'All-India 16-Hub Radar' : 'Station Dispersion Perimeter'}</h2>
                    <p className="text-xs text-slate-500">{mapScope === 'india' ? 'Tap any city badge to inspect' : `9 km radius • Wind ${data.weather?.wind_speed ?? 0} km/h`}</p>
                  </div>
                  <div className="spatial-pill active:scale-[0.98] transition-transform duration-150 p-1 rounded-2xl flex text-xs font-bold">
                    <button onClick={() => setMapScope('station')} className={`px-3 py-1.5 rounded-xl transition cursor-pointer ${mapScope === 'station' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}>Local</button>
                    <button onClick={() => { setMapScope('india'); if (!indiaGrid.length) loadGrid(); }} className={`px-3 py-1.5 rounded-xl transition cursor-pointer ${mapScope === 'india' ? 'bg-teal-700 text-white' : 'text-slate-600'}`}>All India</button>
                  </div>
                </div>

                <RadarMap
                  latitude={data.latitude}
                  longitude={data.longitude}
                  city={data.city}
                  aqi={data.live_aqi}
                  color={theme.stroke}
                  scope={mapScope}
                  grid={indiaGrid}
                  onPick={(c) => { setMapScope('station'); loadStation({ city: c }); }}
                />

                <div className="grid grid-cols-4 gap-2.5 text-center">
                  {[
                    { k: 'Temp', v: `${data.weather?.temperature ?? '—'}°C` },
                    { k: 'Humidity', v: `${data.weather?.humidity ?? '—'}%` },
                    { k: 'Visibility', v: `${data.weather?.visibility_km ?? '10.0'} km` },
                    { k: 'Pressure', v: `${data.weather?.pressure ?? '1013'}` },
                  ].map((w) => (
                    <div key={w.k} className="spatial-pill active:scale-[0.98] transition-transform duration-150 rounded-2xl p-2.5">
                      <p className="text-[10px] font-semibold text-slate-500">{w.k}</p>
                      <p className="text-xs font-extrabold text-slate-900 font-mono-num mt-0.5">{w.v}</p>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* SATELLITE TELEMETRY & ADVISORY ROW */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {data.satellite && (
                <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-4">
                  {[
                    { label: 'Mineral Dust', val: data.satellite.dust, unit: 'µg/m³', icon: Wind, tint: 'bg-amber-500/15 text-amber-700' },
                    { label: 'Aerosol Optical', val: data.satellite.aod, unit: 'AOD', icon: Eye, tint: 'bg-sky-500/15 text-sky-700' },
                    { label: 'Solar UV Index', val: data.satellite.uv_index, unit: 'UVI', icon: Flame, tint: 'bg-orange-500/15 text-orange-700' },
                    { label: 'Ammonia (NH₃)', val: data.satellite.ammonia, unit: 'µg/m³', icon: Sparkles, tint: 'bg-emerald-500/15 text-emerald-700' },
                  ].map((s) => {
                    const Icon = s.icon;
                    return (
                      <div key={s.label} className="spatial-glass rounded-3xl p-4 flex flex-col justify-between hover:-translate-y-0.5 transition">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-500">{s.label}</span>
                          <span className={`p-2 rounded-xl ${s.tint}`}><Icon className="w-4 h-4" /></span>
                        </div>
                        <p className="text-2xl font-black text-slate-900 font-mono-num mt-3">
                          {s.val} <span className="text-xs font-medium text-slate-400">{s.unit}</span>
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="lg:col-span-5 spatial-glass rounded-3xl p-5 flex flex-col justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-2xl bg-teal-500/15 text-teal-800 shrink-0">
                    {data.live_aqi <= 100 ? <ShieldCheck className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5 text-orange-600" />}
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">{theme.advisory}</p>
                </div>
                <form onSubmit={handleCompare} className="flex items-center gap-2 pt-2 border-t border-slate-200/60">
                  <GitCompare className="w-4 h-4 text-indigo-600 shrink-0" />
                  <input
                    type="text"
                    value={compareCity}
                    onChange={(e) => setCompareCity(e.target.value)}
                    placeholder="Compare live vs. Mumbai, Delhi..."
                    className="flex-1 px-3 py-1.5 rounded-xl bg-white/80 border border-white text-xs focus:outline-none"
                  />
                  <button type="submit" className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer">Compare</button>
                </form>
                {compareData && (
                  <div className="flex justify-between text-xs font-mono-num font-bold text-slate-800 bg-white/60 px-3 py-1.5 rounded-xl">
                    <span>{data.city}: {data.live_aqi}</span>
                    <span className="text-indigo-700">{compareData.city}: {compareData.live_aqi} ({compareData.category})</span>
                  </div>
                )}
              </div>
            </section>

            {/* FORECAST CHARTS + CLICKABLE 7-DAY POP-UP CARDS */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-8 spatial-glass rounded-3xl p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">14-Day Atmospheric Trajectory & Recursive ML Horizon</h2>
                    <p className="text-xs text-slate-500">Click any forecast day card below to inspect confidence bounds</p>
                  </div>
                  <div className="flex items-center gap-4 text-xs font-bold">
                    <span className="flex items-center gap-1.5 text-emerald-700"><span className="w-3 h-1 rounded bg-emerald-500 inline-block" /> Observed</span>
                    <span className="flex items-center gap-1.5 text-indigo-700"><span className="w-3 h-1 rounded bg-indigo-600 inline-block" /> Forecast</span>
                  </div>
                </div>

                <div style={{ width: '100%', height: 255 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={data.chart_series} margin={{ top: 12, right: 16, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" vertical={false} />
                      <XAxis dataKey="date" stroke="#64748B" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis stroke="#64748B" fontSize={11} tickLine={false} axisLine={false} domain={[0, (m) => Math.ceil((m + 45) / 50) * 50]} />
                      <Tooltip contentStyle={{ backgroundColor: 'rgba(255,255,255,0.92)', backdropFilter: 'blur(12px)', borderRadius: '16px', border: '1px solid #fff', fontSize: '12px' }} />
                      <ReferenceLine y={100} stroke="#F59E0B" strokeDasharray="4 4" label={{ value: 'CPCB Moderate (100)', fill: '#B45309', fontSize: 10, position: 'insideBottomRight' }} />
                      <Area type="monotone" dataKey="range" fill="#6366F1" fillOpacity={0.12} stroke="none" name="Confidence Band" />
                      <Line type="monotone" dataKey="actual_aqi" stroke="#10B981" strokeWidth={3} dot={{ r: 4, fill: '#10B981' }} name="Observed AQI" connectNulls />
                      <Line type="monotone" dataKey="predicted_aqi" stroke="#4F46E5" strokeWidth={3} strokeDasharray="6 5" dot={{ r: 4, fill: '#4F46E5' }} name="Predicted AQI" connectNulls />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>

                {forecastDays.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-7 gap-2.5 pt-2">
                    {forecastDays.map((f, idx) => {
                      const cat = getCat(f.predicted_aqi);
                      const st = THEME[cat] || THEME.Moderate;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setModal({ type: 'forecast', item: { ...f, category: cat, step: idx + 1 } })}
                          className="spatial-pill active:scale-[0.98] transition-transform duration-150 rounded-2xl p-3 text-center hover:bg-white hover:-translate-y-1 hover:shadow-md transition cursor-pointer"
                        >
                          <p className="text-[10px] font-bold text-slate-500">{f.date}</p>
                          <p className="text-lg font-black text-slate-900 font-mono-num my-0.5">{f.predicted_aqi}</p>
                          <span className={`inline-block px-2 py-0.5 rounded-full text-[9px] font-extrabold border ${st.pill}`}>{cat}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="lg:col-span-4 spatial-glass rounded-3xl p-6 flex flex-col justify-between">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">Next 24h Diurnal Profile</h2>
                  <p className="text-xs text-slate-500">Hourly dispersion & boundary layer cycle</p>
                </div>
                <div style={{ width: '100%', height: 260 }} className="my-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={diurnal} margin={{ top: 8, right: 4, left: -24, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" vertical={false} />
                      <XAxis dataKey="time" stroke="#64748B" fontSize={10} tickLine={false} axisLine={false} />
                      <YAxis stroke="#64748B" fontSize={10} tickLine={false} axisLine={false} />
                      <Tooltip contentStyle={{ backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: '14px', border: '1px solid #fff', fontSize: '12px' }} />
                      <Bar dataKey="aqi" name="Hourly AQI" radius={[6, 6, 0, 0]}>
                        {diurnal.map((e, i) => (
                          <Cell key={i} fill={e.aqi <= 50 ? '#10B981' : e.aqi <= 100 ? '#F59E0B' : e.aqi <= 200 ? '#F97316' : '#E11D48'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <p className="text-xs text-slate-600">Optimal window: <strong className="font-mono-num text-slate-900">{data.clean_window?.start_time} – {data.clean_window?.end_time}</strong></p>
              </div>
            </section>

            {/* CLICKABLE POLLUTANTS (OPEN GLASS POP-UP) + AUDIT LOG */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 spatial-glass rounded-3xl p-6">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">Criteria Pollutants (CPCB Rolling Standard)</h2>
                    <p className="text-xs text-slate-500">Click any pollutant tile for health impact & breakpoint breakdown</p>
                  </div>
                  <span className="text-xs font-mono-num font-bold text-indigo-700">MAE ±{data.model_diagnostics?.mae} AQI</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  {POLLUTANTS.map((p) => {
                    const val = Number(data.pollutants?.[p.key] ?? 0);
                    const pct = Math.min(100, Math.round((val / p.limit) * 100));
                    const bar = pct > 100 ? 'from-rose-500 to-pink-600' : pct > 70 ? 'from-amber-400 to-orange-500' : 'from-emerald-400 to-teal-600';
                    return (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => setModal({ type: 'pollutant', item: { ...p, value: val, pct } })}
                        className="spatial-pill active:scale-[0.98] transition-transform duration-150 rounded-2xl p-4 text-left hover:bg-white hover:-translate-y-1 hover:shadow-lg transition cursor-pointer group"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold text-slate-900">{p.label}</span>
                          <span className="text-[10px] font-semibold text-teal-700 opacity-75 group-hover:opacity-100 flex items-center gap-0.5">Inspect <ArrowUpRight className="w-3 h-3" /></span>
                        </div>
                        <p className="text-2xl font-black text-slate-900 font-mono-num mt-1.5">
                          {val.toFixed(1)} <span className="text-[11px] font-normal text-slate-500">{p.unit}</span>
                        </p>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">{p.name}</p>
                        <div className="w-full h-2 bg-slate-200/70 rounded-full mt-3 overflow-hidden">
                          <div className={`h-full bg-gradient-to-r ${bar} rounded-full`} style={{ width: `${pct}%` }} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-5 spatial-glass rounded-3xl p-6 flex flex-col">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2"><Database className="w-4 h-4 text-teal-700" /> Live Telemetry Audit Log</h2>
                    <p className="text-xs text-slate-500">MySQL `prediction_logs` real-time stream</p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-500/15 px-3 py-1 rounded-full">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Synced
                  </span>
                </div>
                <div className="divide-y divide-slate-200/60 overflow-y-auto max-h-72">
                  {history.map((row, i) => (
                    <div key={row.id || i} className="py-3 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-bold text-slate-900">{row.city_name}</p>
                        <p className="text-[11px] text-slate-500 font-mono-num">{row.searched_at}</p>
                      </div>
                      <div className="text-right font-mono-num">
                        <p className="font-extrabold text-slate-900">Live {row.live_aqi} → <span className="text-indigo-700">Peak {row.predicted_peak_aqi}</span></p>
                        <span className="text-[11px] text-slate-500">{row.aqi_category}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* ALL-INDIA 16-HUB REGIONAL MONITOR */}
            {indiaGrid.length > 0 && (
              <section className="spatial-glass rounded-3xl p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Building2 className="w-5 h-5 text-teal-700" />
                    <h2 className="text-base font-extrabold text-slate-900">Pan-India 16-Hub Live Telemetry Grid</h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {INDIA_REGIONS.map((r) => (
                      <button
                        key={r}
                        onClick={() => setRegion(r)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${region === r ? 'bg-slate-900 text-white' : 'spatial-pill active:scale-[0.98] transition-transform duration-150 text-slate-600 hover:bg-white'}`}
                      >
                        {r}
                      </button>
                    ))}
                    <button onClick={() => setSortDesc(s => !s)} className="spatial-pill active:scale-[0.98] transition-transform duration-150 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-900 cursor-pointer">
                      {sortDesc ? 'Highest ↓' : 'Cleanest ↑'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {gridList.map((st) => {
                    const s = THEME[st.category] || THEME.Moderate;
                    return (
                      <button
                        key={st.city}
                        onClick={() => { loadStation({ city: st.city }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                        className="spatial-pill active:scale-[0.98] transition-transform duration-150 rounded-2xl p-4 text-left hover:bg-white hover:-translate-y-0.5 hover:shadow-md transition cursor-pointer"
                      >
                        <div className="flex items-start justify-between">
                          <div>
                            <p className="text-sm font-extrabold text-slate-900 flex items-center gap-1">{st.city} <ChevronRight className="w-3.5 h-3.5 text-slate-400" /></p>
                            <p className="text-[11px] text-slate-500">{st.state}</p>
                          </div>
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${s.pill}`}>{st.category}</span>
                        </div>
                        <div className="mt-3 flex items-baseline justify-between font-mono-num">
                          <span className="text-2xl font-black text-slate-900">{st.live_aqi}</span>
                          <span className="text-[11px] text-slate-500">PM2.5: <strong className="text-slate-900">{st.pm25}</strong></span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        )}
      </main>

      {/* INTERACTIVE FROSTED-GLASS POP-UP MODAL */}
      {modal && (
        <div onClick={() => setModal(null)} className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/35 backdrop-blur-md">
          <div onClick={(e) => e.stopPropagation()} className="animate-modal w-full max-w-lg rounded-t-3xl sm:rounded-3xl animate-sheet pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:pb-6 bg-white/90 backdrop-blur-2xl border border-white shadow-[0_24px_60px_rgba(15,23,42,0.22)] p-6 sm:p-7 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-teal-700">
                  {modal.type === 'pollutant' ? 'CPCB Pollutant Telemetry' : modal.type === 'forecast' ? `ML Forecast Horizon • Day +${modal.item.step}` : 'System & CPCB Architecture'}
                </span>
                <h3 className="text-xl font-black text-slate-900 mt-0.5">
                  {modal.type === 'pollutant' ? `${modal.item.label} — ${modal.item.name}` : modal.type === 'forecast' ? `${data?.city} • ${modal.item.date}` : 'CPCB Parity & ML Pipeline'}
                </h3>
              </div>
              <button onClick={() => setModal(null)} className="p-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {modal.type === 'pollutant' && (
              <div className="space-y-4 text-xs">
                <div className="p-4 rounded-2xl bg-slate-900/5 flex items-center justify-between">
                  <div>
                    <p className="text-slate-500 font-semibold">Rolling Concentration ({modal.item.window})</p>
                    <p className="text-3xl font-black text-slate-900 font-mono-num mt-0.5">{modal.item.value} <span className="text-xs font-normal">{modal.item.unit}</span></p>
                  </div>
                  <div className="text-right font-mono-num">
                    <p className="text-slate-500 font-semibold">CPCB Safe Limit</p>
                    <p className="text-lg font-extrabold text-teal-800">{modal.item.limit} {modal.item.unit}</p>
                  </div>
                </div>
                <div>
                  <p className="font-bold text-slate-900">Primary Urban Sources</p>
                  <p className="text-slate-600 mt-0.5 leading-relaxed">{modal.item.source}</p>
                </div>
                <div>
                  <p className="font-bold text-slate-900">Physiological Impact</p>
                  <p className="text-slate-600 mt-0.5 leading-relaxed">{modal.item.impact}</p>
                </div>
              </div>
            )}

            {modal.type === 'forecast' && (
              <div className="space-y-4 text-xs">
                <div className="p-4 rounded-2xl bg-indigo-500/10 border border-indigo-400/25 flex items-center justify-between">
                  <div>
                    <p className="text-indigo-900 font-semibold">Projected CPCB AQI</p>
                    <p className="text-4xl font-black text-slate-900 font-mono-num mt-0.5">{modal.item.predicted_aqi}</p>
                  </div>
                  <div className="text-right">
                    <span className={`px-3 py-1 rounded-full font-extrabold border ${(THEME[modal.item.category] || THEME.Moderate).pill}`}>{modal.item.category}</span>
                    {modal.item.range && <p className="font-mono-num text-slate-600 mt-2">95% Band: {modal.item.range[0]} – {modal.item.range[1]}</p>}
                  </div>
                </div>
                <p className="text-slate-700 leading-relaxed">{(THEME[modal.item.category] || THEME.Moderate).advisory}</p>
              </div>
            )}

            {modal.type === 'cpcb' && data?.model_diagnostics && (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-3 gap-2.5 text-center font-mono-num">
                  <div className="p-3 rounded-2xl bg-emerald-500/10"><p className="text-[10px] text-slate-500">GBR R²</p><p className="text-lg font-black text-emerald-900">{data.model_diagnostics.r2_score}</p></div>
                  <div className="p-3 rounded-2xl bg-indigo-500/10"><p className="text-[10px] text-slate-500">Val MAE</p><p className="text-lg font-black text-indigo-900">±{data.model_diagnostics.mae}</p></div>
                  <div className="p-3 rounded-2xl bg-sky-500/10"><p className="text-[10px] text-slate-500">Features</p><p className="text-lg font-black text-sky-900">{data.model_diagnostics.features_used}</p></div>
                </div>
                <p className="text-slate-700 leading-relaxed">
                  <strong>CPCB National Parity:</strong> Computes 24-hour rolling means for PM2.5, PM10, NO₂, SO₂ and 8-hour rolling means for O₃ and CO using linear breakpoint interpolation, matching official CPCB SAMEER & smartphone telemetry.
                </p>
                <p className="text-slate-700 leading-relaxed">
                  <strong>ML Pipeline:</strong> {data.model_diagnostics.algorithm} trained on {data.model_diagnostics.training_samples} observations using autoregressive lags (t₋₁..t₋₇), rolling volatility, and Fourier seasonality via a RAM-resident Python worker.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
      {/* ATMOS Mobile Glass Dock */}
      <nav className="sm:hidden fixed bottom-3 inset-x-3 z-40 rounded-2xl bg-white/85 backdrop-blur-xl border border-white/70 shadow-[0_10px_30px_rgba(15,23,42,0.14)] px-2 py-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom,0px))] flex items-center justify-around">
        <button onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-teal-800 font-bold text-[10px] active:scale-95 transition-transform">
          <Wind className="w-4 h-4 text-teal-600" />
          <span>Live AQI</span>
        </button>
        <button onClick={() => { const el = [...document.querySelectorAll('h2,h3,p,span')].find(n => /7-Day/i.test(n.textContent)); el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }} className="flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-slate-700 font-bold text-[10px] active:scale-95 transition-transform">
          <TrendingUp className="w-4 h-4 text-indigo-600" />
          <span>7-Day ML</span>
        </button>
        <button onClick={() => setModal({ type: 'cpcb' })} className="flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-slate-700 font-bold text-[10px] active:scale-95 transition-transform">
          <Info className="w-4 h-4 text-slate-700" />
          <span>CPCB Specs</span>
        </button>
        <button onClick={() => { loadStation({ ...activeTargetRef.current, refresh: true }); loadGrid(true); }} className="flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-slate-700 font-bold text-[10px] active:scale-95 transition-transform">
          <RefreshCw className={`w-4 h-4 text-teal-700 ${loading ? 'animate-spin' : ''}`} />
          <span>Sync Now</span>
        </button>
      </nav>
    </div>
  );
}
