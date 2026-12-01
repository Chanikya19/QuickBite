# QuickBite ETA — Geospatial Food Discovery & Deep-Learning Delivery Time Estimation

**QuickBite ETA** is a location-first food business discovery, honest menu provenance, route/traffic/weather intelligence, and deep-learning ETA (`P10`, `P50`, `P90`) estimation platform built with FastAPI, SQLModel + SQLite + Alembic, Keras 3 / TensorFlow, MapLibre GL JS, and React 18 + TypeScript.

---

## Core Design Principles

1. **No hardcoded cities**: Coordinates are the single source of truth via browser GPS, submit-only Nominatim geocoding, or clicking anywhere on the map.
2. **Inclusive nearby discovery**: Overpass queries include all food places (`restaurant`, `cafe`, `bakery`, `fast_food`, `ice_cream`, `food_court`) regardless of delivery support.
3. **Strict provenance & honesty**: Every place, menu item, rating, route, traffic ratio, and weather reading shows its provenance (`osm`, `partner`, `admin`, `sample`, `derived`) and verification state. Missing menus show `"Menu information unavailable"` unless you opt into an unverified `"Sample menu, not verified by restaurant"` (`Price not available`). Opening hours use `opening_hours` and never guess when missing.
4. **Mode A vs Mode B separation**: Unverified OSM venues run hypothetical **Mode B** ETA estimates (`"Estimated journey time, hypothetical delivery scenario"`); demo partner venues run **Mode A** simulated delivery workflows (`"Model-based re-estimate (not live GPS)"`).
5. **Runtime Keras DNN inference**: Every prediction comes directly from the trained quantile DNN (`quickbite-eta-dnn-v4.0`) with SHAP feature attributions (`Research model trained on synthetic data; not validated against real deliveries.`).

---

## Run Commands

> All core features work on a standard laptop CPU with **zero required API keys**. Optional keys unlock OpenRouteService routing/geocoding failover and TomTom live traffic flow.

### 1. Setup (install dependencies, migrate SQLite, generate synthetic data, train & evaluate)
```bash
make setup
```
Or on Windows PowerShell:
```powershell
python -m pip install -r backend/requirements.txt
cd frontend; npm install; cd ..
python -m alembic upgrade head
python -m ml.run_pipeline
```

### 2. Run API (`:8000`) and Frontend (`:5173`)
```bash
make dev
# Windows PowerShell equivalent:
python scripts/dev.py
```
- **App**: [http://127.0.0.1:5173/](http://127.0.0.1:5173/)
- **Research Replay & ML Dashboard**: [http://127.0.0.1:5173/research/replay](http://127.0.0.1:5173/research/replay) · [/research/ml](http://127.0.0.1:5173/research/ml)
- **Data Sources & Quotas**: [http://127.0.0.1:5173/sources](http://127.0.0.1:5173/sources)
- **Admin Portal**: [http://127.0.0.1:5173/admin](http://127.0.0.1:5173/admin) (Demo admin: `admin@quickbite.local` / `quickbite-admin-demo`)
- **FastAPI Docs & Health**: [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs) · [http://127.0.0.1:8000/health](http://127.0.0.1:8000/health)

### 3. Tests (Offline Recorded Fixtures) & Live Provider Smoke Test
```bash
make test         # backend pytest + frontend Vitest
make e2e          # full-stack Playwright E2E + responsive Visual QA screenshots
make smoke-live   # live Nominatim, Overpass, OSRM, Open-Meteo test across 3 global locations
```
Or directly on Windows PowerShell:
```powershell
python -m pytest backend/tests -v -p no:cacheprovider
cd frontend; npm test; npm run build; cd ..
python scripts/run_e2e.py
python scripts/smoke_live.py
```

### 4. Optional Free API Keys & Local OSRM Routing
Copy `.env.example` to `.env` if you want to enable optional providers (all configured and quota-tracked in [`providers.yaml`](providers.yaml)):
- `ORS_API_KEY`: OpenRouteService free directions (`2,000/day`) and geocoding fallback (`1,000/day`).
- `TOMTOM_API_KEY`: TomTom Traffic Flow Segment (`2,500/day`); without it, ETA shows `"Live traffic unavailable"` and `"Modelled, not live"`.
- **Self-hosted OSRM** via Docker Compose:
  ```bash
  make routing-setup REGION=england   # or custom Geofabrik extract URL
  docker compose up -d osrm
  ```

---

## Model & Benchmark Results (`Synthetic data`)

From `ml/models/model_metadata.json` (`24,400` raw rows → `23,954` cleaned; split `19,163` train / `2,395` val / `2,396` test; `55,863` trainable parameters; EarlyStopping restored Epoch `15` with `best_val_loss = 1.42203`; `80.47%` P10–P90 empirical coverage, `9.41 min` mean width):

| Model | MAE (min) | RMSE (min) | R² | MAPE (%) |
|---|---:|---:|---:|---:|
| **ETA-DNN (P50)** | **2.9030** | **3.7931** | **0.8594** | **10.49%** |
| HistGradientBoosting | 3.0472 | 3.9328 | 0.8488 | 11.10% |
| Random Forest | 3.1990 | 4.1217 | 0.8340 | 11.61% |
| Linear Regression | 3.3817 | 4.4792 | 0.8039 | 12.18% |

---

## Visual Verification (`docs/screenshots_v4/`)

- ![Location Picker](docs/screenshots_v4/home_1440_light.png)
- ![Nearby Discovery](docs/screenshots_v4/nearby_1440_light.png)
- ![Hypothetical Mode B ETA & SHAP](docs/screenshots_v4/eta_hypothetical_1440_light.png)
- ![Research Replay & DNN Graph](docs/screenshots_v4/replay_1440_light.png)
- ![ML Research Dashboard](docs/screenshots_v4/ml_dashboard_1440_light.png)
