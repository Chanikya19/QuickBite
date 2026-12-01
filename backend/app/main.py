"""FastAPI entrypoint for QuickBite ETA."""

from __future__ import annotations

from contextlib import asynccontextmanager
import os
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
os.environ.setdefault("TF_ENABLE_ONEDNN_OPTS", "0")

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.app.api.routes_v4 import router
from backend.app.core.config import settings
from backend.app.database_v4 import init_db_and_seed
from backend.app.schemas.errors import register_exception_handlers
from backend.app.services.eta_service import get_eta_predictor


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db_and_seed()
    get_eta_predictor()
    yield


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="QuickBite ETA: location-first restaurant discovery, honest menus, real route/traffic/weather, and Quantile DNN ETA.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Accept", "Authorization"],
)

register_exception_handlers(app)
app.include_router(router)


@app.get("/health", tags=["system"])
def health() -> dict[str, str]:
    return {"status": "ok", "service": settings.app_name, "version": settings.app_version}
