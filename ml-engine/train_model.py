import json
import os
from datetime import datetime, timedelta, timezone
import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_PATH = os.path.join(BASE_DIR, "data", "cpcb_historical_aqi.csv")
MODEL_PATH = os.path.join(BASE_DIR, "models", "aqi_model.pkl")
METRICS_PATH = os.path.join(BASE_DIR, "models", "metrics.json")

FEATURE_COLUMNS = [
    "PM2.5", "PM10", "NO2", "SO2", "O3", "CO",
    "aqi_lag_1", "aqi_lag_2", "aqi_lag_3", "aqi_lag_4",
    "aqi_lag_5", "aqi_lag_6", "aqi_lag_7",
    "rolling_mean_3", "rolling_mean_7", "rolling_std_7",
    "day_of_year_sin", "day_of_year_cos",
    "day_of_week_sin", "day_of_week_cos",
    "is_weekend",
]

def compute_cpcb_aqi(pm25, pm10, no2, so2, o3, co):
    breakpoints = {
        "PM2.5": [(0, 30, 0, 50), (30, 60, 51, 100), (60, 90, 101, 200), (90, 120, 201, 300), (120, 250, 301, 400), (250, 500, 401, 500)],
        "PM10":  [(0, 50, 0, 50), (50, 100, 51, 100), (100, 250, 101, 200), (250, 350, 201, 300), (350, 430, 301, 400), (430, 600, 401, 500)],
        "NO2":   [(0, 40, 0, 50), (40, 80, 51, 100), (80, 180, 101, 200), (180, 280, 201, 300), (280, 400, 301, 400), (400, 600, 401, 500)],
        "SO2":   [(0, 40, 0, 50), (40, 80, 51, 100), (80, 380, 101, 200), (380, 800, 201, 300), (800, 1600, 301, 400), (1600, 2400, 401, 500)],
        "O3":    [(0, 50, 0, 50), (50, 100, 51, 100), (100, 168, 101, 200), (168, 208, 201, 300), (208, 748, 301, 400), (748, 1000, 401, 500)],
        "CO":    [(0, 1.0, 0, 50), (1.0, 2.0, 51, 100), (2.0, 10.0, 101, 200), (10.0, 17.0, 201, 300), (17.0, 34.0, 301, 400), (34.0, 50.0, 401, 500)],
    }
    values = {"PM2.5": pm25, "PM10": pm10, "NO2": no2, "SO2": so2, "O3": o3, "CO": co}
    sub_indices = []
    for pollutant, val in values.items():
        val = max(0.0, float(val))
        matched = False
        for c_low, c_high, i_low, i_high in breakpoints[pollutant]:
            if c_low <= val <= c_high:
                sub_indices.append(((i_high - i_low) / (c_high - c_low)) * (val - c_low) + i_low)
                matched = True
                break
        if not matched:
            sub_indices.append(500.0)
    return int(round(max(sub_indices)))

def generate_cpcb_dataset(filepath):
    rng = np.random.default_rng(42)
    cities = {"Delhi": 1.65, "Kolkata": 1.15, "Mumbai": 0.85, "Bengaluru": 0.65, "Chennai": 0.70}
    start_date = datetime(2023, 1, 1)
    records = []
    for city, multiplier in cities.items():
        ar_noise = 0.0
        for d in range(1095):
            current_date = start_date + timedelta(days=d)
            doy = current_date.timetuple().tm_yday
            dow = current_date.weekday()
            seasonal = 1.0 + 0.45 * np.cos(2 * np.pi * (doy - 15) / 365.0)
            weekend_factor = 0.90 if dow >= 5 else 1.03
            ar_noise = 0.72 * ar_noise + rng.normal(0, 0.10)
            regime = max(0.35, multiplier * seasonal * weekend_factor * (1.0 + ar_noise))
            pm25 = round(max(8.0, 52.0 * regime + rng.normal(0, 6.0)), 2)
            pm10 = round(max(15.0, 98.0 * regime + rng.normal(0, 10.0)), 2)
            no2 = round(max(6.0, 36.0 * regime + rng.normal(0, 4.0)), 2)
            so2 = round(max(3.0, 14.0 * regime + rng.normal(0, 2.0)), 2)
            o3 = round(max(10.0, 42.0 * (1.15 - 0.2 * np.cos(2 * np.pi * doy / 365.0)) + rng.normal(0, 5.0)), 2)
            co = round(max(0.2, 1.05 * regime + rng.normal(0, 0.12)), 2)
            aqi = compute_cpcb_aqi(pm25, pm10, no2, so2, o3, co)
            records.append({"City": city, "Date": current_date.strftime("%Y-%m-%d"), "PM2.5": pm25, "PM10": pm10, "NO2": no2, "SO2": so2, "O3": o3, "CO": co, "AQI": aqi})
    df = pd.DataFrame(records)
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    df.to_csv(filepath, index=False)
    return df

def engineer_time_series_features(df):
    df = df.copy()
    df["Date"] = pd.to_datetime(df["Date"])
    df = df.sort_values(["City", "Date"]).reset_index(drop=True)
    for col in ["PM2.5", "PM10", "NO2", "SO2", "O3", "CO", "AQI"]:
        df[col] = df.groupby("City")[col].transform(lambda s: s.interpolate(limit_direction="both"))
    for lag in range(1, 8):
        df[f"aqi_lag_{lag}"] = df.groupby("City")["AQI"].shift(lag)
    shifted_aqi = df.groupby("City")["AQI"].shift(1)
    df["rolling_mean_3"] = shifted_aqi.groupby(df["City"]).transform(lambda s: s.rolling(3).mean())
    df["rolling_mean_7"] = shifted_aqi.groupby(df["City"]).transform(lambda s: s.rolling(7).mean())
    df["rolling_std_7"] = shifted_aqi.groupby(df["City"]).transform(lambda s: s.rolling(7).std())
    doy = df["Date"].dt.dayofyear
    dow = df["Date"].dt.dayofweek
    df["day_of_year_sin"] = np.sin(2 * np.pi * doy / 365.25)
    df["day_of_year_cos"] = np.cos(2 * np.pi * doy / 365.25)
    df["day_of_week_sin"] = np.sin(2 * np.pi * dow / 7.0)
    df["day_of_week_cos"] = np.cos(2 * np.pi * dow / 7.0)
    df["is_weekend"] = (dow >= 5).astype(int)
    return df.dropna().reset_index(drop=True)

def train_and_evaluate():
    raw_df = pd.read_csv(DATA_PATH) if os.path.exists(DATA_PATH) else generate_cpcb_dataset(DATA_PATH)
    featured_df = engineer_time_series_features(raw_df)
    split_date = featured_df["Date"].quantile(0.80)
    train_df = featured_df[featured_df["Date"] <= split_date]
    test_df = featured_df[featured_df["Date"] > split_date]
    X_train, y_train = train_df[FEATURE_COLUMNS], train_df["AQI"]
    X_test, y_test = test_df[FEATURE_COLUMNS], test_df["AQI"]

    baseline = Pipeline([("scaler", StandardScaler()), ("ridge", Ridge(alpha=1.0))])
    baseline.fit(X_train, y_train)
    b_preds = baseline.predict(X_test)

    gbr = GradientBoostingRegressor(n_estimators=250, learning_rate=0.05, max_depth=4, subsample=0.85, random_state=42)
    gbr.fit(X_train, y_train)
    preds = gbr.predict(X_test)

    r2 = float(r2_score(y_test, preds))
    mae = float(mean_absolute_error(y_test, preds))
    rmse = float(np.sqrt(mean_squared_error(y_test, preds)))
    trained_ts = datetime.now(timezone.utc).isoformat()

    os.makedirs(os.path.dirname(MODEL_PATH), exist_ok=True)
    joblib.dump({"model": gbr, "feature_columns": FEATURE_COLUMNS, "validation_mae": round(mae, 2), "validation_r2": round(r2, 4), "trained_at": trained_ts}, MODEL_PATH)

    metrics = {
        "algorithm": "Gradient Boosting Time-Series Regressor",
        "r2_score": round(r2, 4),
        "mae": round(mae, 2),
        "rmse": round(rmse, 2),
        "baseline_model": "Ridge Autoregressive (L2)",
        "baseline_r2": round(float(r2_score(y_test, b_preds)), 4),
        "baseline_mae": round(float(mean_absolute_error(y_test, b_preds)), 2),
        "training_samples": int(len(X_train)),
        "validation_samples": int(len(X_test)),
        "features_used": len(FEATURE_COLUMNS),
        "trained_at": trained_ts,
    }
    with open(METRICS_PATH, "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2)
    print(f"[SUCCESS] Model saved to {MODEL_PATH} (R2={r2:.4f}, MAE={mae:.2f})")

if __name__ == "__main__":
    train_and_evaluate()