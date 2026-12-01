# QuickBite System Architecture

## High-Level Data Flow

```
Customer / Driver / Partner Browser (React 18 + Vite + MapLibre GL JS + Recharts)
   │
   ├── Customer Storefront (/, /restaurants, /restaurants/:id, /checkout, /track/:id, /orders/:id/report)
   ├── Driver & Kitchen Ops (/driver, /restaurant-ops)
   └── ML & Operations Intelligence (/intelligence/*)
          │
          ▼ HTTP / JSON + WebSockets (Vite proxy /api & /ws -> FastAPI :8000)
FastAPI Backend (backend/app/main.py)
   ├── Location & Discovery Service (restaurant_discovery_service.py) ──► Overpass API + Nominatim
   ├── Routing & Traffic Service (routing_service.py, traffic_service.py) ──► TomTom (optional) / OSRM Fallback
   ├── Weather Service (weather_service.py) ──► Open-Meteo Non-Commercial API
   ├── Order, Dispatch & WebSocket Engine (order_service.py, ws_manager.py)
   ├── Dynamic Simulation Engine (simulation_service.py)
   ├── Quantile DNN Inference (ml_service.py, quickbite-dnn-v2.0.0) ──► Keras Model + SHAP
   ├── Auth & Security Helpers (auth_service.py) ──► HMAC Bearer Tokens & Roles
   └── SQLite Persistence (SQLModel: User, Restaurant, RestaurantLocation, MenuCategory, MenuItem,
                           Driver, DeliveryLocation, CartItem, Order, OrderItem, DriverAssignment,
                           ETARequest, ModelVersion, Prediction, TrackingEvent, EtaHistory,
                           DeliveryReport, RouteCache, TrafficSnapshot, WeatherSnapshot, ProviderRequestLog)
```

## Key API Endpoints

- `GET /api/restaurants/nearby`: Strict radius-filtered partner discovery + live OpenStreetMap Overpass venues.
- `POST /api/partners/seed-nearby`: Registers a Verified Partner kitchen around given coordinates.
- `POST /api/auth/login` & `GET /api/auth/me`: Role-based authentication (`customer`, `driver`, `restaurant`, `admin`).
- `GET /api/admin/export-data`: Exports JSON snapshot of orders, predictions, and model versions (admin role).
- `POST /api/drivers/orders/{id}/action`: Courier lifecycle transitions including `reject` reassignment.
- `WS /api/ws/orders/{id}`: Real-time ETA, courier coordinate, and stage push updates.
