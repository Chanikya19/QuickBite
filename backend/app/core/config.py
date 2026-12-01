"""Settings and providers.yaml loader for QuickBite ETA."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Any
from pydantic_settings import BaseSettings, SettingsConfigDict
import yaml

ROOT_DIR = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "QuickBite ETA API"
    app_version: str = "4.0.0"
    qb_env: str = "development"
    qb_cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    qb_database_url: str = f"sqlite:///{(ROOT_DIR / 'backend' / 'data' / 'quickbite_eta.db').as_posix()}"
    qb_user_agent: str = "QuickBiteETA-ResearchApp/4.0 (academic-demo)"

    # Optional provider overrides / keys (backend-only)
    openfreemap_style_url: str = "https://tiles.openfreemap.org/styles/liberty"
    nominatim_base_url: str = "https://nominatim.openstreetmap.org"
    photon_base_url: str = "https://photon.komoot.io"
    osrm_base_url: str = "http://127.0.0.1:5000"
    ors_api_key: str = ""
    tomtom_api_key: str = ""

    # Admin & Partner seeding
    qb_admin_email: str = "admin@quickbite.local"
    qb_admin_password: str = "quickbite-admin-demo"
    qb_partner_email: str = "partner@quickbite.local"
    qb_partner_password: str = "quickbite-partner-demo"
    qb_secret_key: str = "quickbite-dev-session-secret-change-me"

    ml_models_dir: Path = ROOT_DIR / "ml" / "models"
    ml_processed_dir: Path = ROOT_DIR / "ml" / "data" / "processed"
    ml_raw_dir: Path = ROOT_DIR / "ml" / "data" / "raw"
    providers_yaml_path: Path = ROOT_DIR / "providers.yaml"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.qb_cors_origins.split(",") if o.strip()]


settings = Settings()


@lru_cache(maxsize=1)
def load_providers_config() -> dict[str, Any]:
    if not settings.providers_yaml_path.exists():
        return {"providers": {}}
    with open(settings.providers_yaml_path, "r", encoding="utf-8") as f:
        return yaml.safe_load(f) or {"providers": {}}
