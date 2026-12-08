import json
import os
import sys
from datetime import datetime, timedelta
import joblib
import numpy as np
import pandas as pd

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH = os.path.join(BASE_DIR, "models", "aqi_model.pkl")
METRICS_PATH = os.path.join(BASE_DIR, "models", "metrics.json")

def classify_aqi(aqi):
    if aqi <= 50: return "Good"
    if aqi <= 100: return "Moderate"
    if aqi <= 200: return "Poor"
    if aqi <= 300: return "Very Poor"
    if aqi <= 400: return "Severe"
    return "Hazardous"

def build_step_features(target_date, lag_window, pollutants, feature_columns):
    doy = target_date.timetuple().tm_yday
    dow = target_date.weekday()
    recent_3, recent_7 = lag_window[-3:], lag_window[-7:]
    row = {
        "PM2.5": float(pollutants.get("pm25", 45.0)),
        "PM10": float(pollutants.get("pm10", 85.0)),
        "NO2": float(pollutants.get("no2", 30.0)),
        "SO2": float(pollutants.get("so2", 12.0)),
        "O3": float(pollutants.get("o3", 38.0)),
        "CO": float(pollutants.get("co", 0.9)),
        "aqi_lag_1": lag_window[-1], "aqi_lag_2": lag_window[-2], "aqi_lag_3": lag_window[-3],
        "aqi_lag_4": lag_window[-4], "aqi_lag_5": lag_window[-5], "aqi_lag_6": lag_window[-6], "aqi_lag_7": lag_window[-7],
        "rolling_mean_3": float(np.mean(recent_3)),
        "rolling_mean_7": float(np.mean(recent_7)),
        "rolling_std_7": float(np.std(recent_7, ddof=1)) if len(recent_7) > 1 else 0.0,
        "day_of_year_sin": float(np.sin(2 * np.pi * doy / 365.25)),
        "day_of_year_cos": float(np.cos(2 * np.pi * doy / 365.25)),
        "day_of_week_sin": float(np.sin(2 * np.pi * dow / 7.0)),
        "day_of_week_cos": float(np.cos(2 * np.pi * dow / 7.0)),
        "is_weekend": int(dow >= 5),
    }
    return pd.DataFrame([[row[col] for col in feature_columns]], columns=feature_columns)

def main():
    artifact = joblib.load(MODEL_PATH)
    model = artifact["model"]
    feature_columns = artifact["feature_columns"]
    val_mae = float(artifact.get("validation_mae", 12.0))
    with open(METRICS_PATH, "r", encoding="utf-8") as f:
        diagnostics = json.load(f)

    # Signal readiness to Node.js parent
    print(json.dumps({"status": "READY"}), flush=True)

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        req = json.loads(line)
        req_id = req.get("req_id")
        try:
            city = req["city"]
            history_aqi = [float(x) for x in req["history"][-7:]]
            while len(history_aqi) < 7:
                history_aqi.insert(0, history_aqi[0] if history_aqi else 75.0)

            evolving = dict(req["pollutants"])
            wind_speed = float(req.get("weather", {}).get("wind_speed", 10.0))
            # Atmospheric dispersion factor: higher wind slightly improves dispersion
            dispersion = float(np.clip(1.0 - (wind_speed - 12.0) * 0.003, 0.94, 1.05))

            lag_window = list(history_aqi)
            base_date = datetime.now()
            forecasts = []

            for horizon in range(1, 8):
                target_date = base_date + timedelta(days=horizon)
                X_step = build_step_features(target_date, lag_window, evolving, feature_columns)
                raw_pred = float(model.predict(X_step)[0]) * dispersion
                blended = 0.85 * raw_pred + 0.15 * float(np.mean(lag_window[-7:]))
                pred_aqi = int(np.clip(round(blended), 10, 500))

                ratio = np.clip(pred_aqi / max(lag_window[-1], 1.0), 0.85, 1.15)
                for key in evolving:
                    evolving[key] = round(float(evolving[key]) * ratio, 2)

                margin = round(val_mae * (1.0 + 0.12 * (horizon - 1)), 1)
                forecasts.append({
                    "day_offset": horizon,
                    "date": target_date.strftime("%Y-%m-%d"),
                    "day_label": target_date.strftime("%a, %b %d"),
                    "predicted_aqi": pred_aqi,
                    "lower_bound": int(max(5, round(pred_aqi - margin))),
                    "upper_bound": int(min(500, round(pred_aqi + margin))),
                    "category": classify_aqi(pred_aqi),
                })
                lag_window.append(float(pred_aqi))

            peak_day = max(forecasts, key=lambda item: item["predicted_aqi"])
            result = {
                "req_id": req_id,
                "ok": True,
                "data": {
                    "city": city,
                    "forecast": forecasts,
                    "predicted_peak": {
                        "aqi": peak_day["predicted_aqi"],
                        "date": peak_day["day_label"],
                        "category": peak_day["category"],
                    },
                    "model_diagnostics": diagnostics,
                },
            }
            print(json.dumps(result), flush=True)
        except Exception as exc:
            print(json.dumps({"req_id": req_id, "ok": False, "error": str(exc)}), flush=True)

if __name__ == "__main__":
    main()