"""Lightweight HMAC role-based authentication and authorization helpers."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from typing import Optional
from fastapi import Header, HTTPException
from sqlmodel import Session, select

from backend.app.core.config import settings
from backend.app.models.domain import User


def hash_password(raw: str) -> str:
    return hashlib.sha256(f"qb-salt:{raw}".encode("utf-8")).hexdigest()


def create_access_token(user: User, ttl_seconds: int = 86400) -> str:
    payload = {
        "sub": user.id,
        "email": user.email,
        "name": user.full_name,
        "role": user.role,
        "driver_id": user.linked_driver_id,
        "restaurant_id": user.linked_restaurant_id,
        "exp": int(time.time()) + ttl_seconds,
    }
    raw_b64 = base64.urlsafe_b64encode(json.dumps(payload).encode("utf-8")).decode("ascii")
    sig = hmac.new(
        settings.auth_secret_key.encode("utf-8"),
        raw_b64.encode("ascii"),
        hashlib.sha256,
    ).hexdigest()
    return f"{raw_b64}.{sig}"


def decode_access_token(token: str) -> dict:
    try:
        raw_b64, sig = token.split(".", 1)
        expected = hmac.new(
            settings.auth_secret_key.encode("utf-8"),
            raw_b64.encode("ascii"),
            hashlib.sha256,
        ).hexdigest()
        if not hmac.compare_digest(sig, expected):
            raise ValueError("Invalid token signature")
        payload = json.loads(base64.urlsafe_b64decode(raw_b64.encode("ascii")).decode("utf-8"))
        if payload.get("exp", 0) < time.time():
            raise ValueError("Token expired")
        return payload
    except Exception as exc:
        raise HTTPException(status_code=401, detail=f"Unauthorized: {exc}")


def authenticate_user(session: Session, email: str, password: str) -> User:
    user = session.exec(select(User).where(User.email == email.strip().lower())).first()
    if not user or user.password_hash != hash_password(password):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    return user


def require_role(authorization: Optional[str], allowed_roles: tuple[str, ...]) -> Optional[dict]:
    """Validate Bearer token role when Authorization header is provided."""
    if not authorization:
        return None
    if not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Invalid authorization scheme.")
    token = authorization.split(" ", 1)[1].strip()
    claims = decode_access_token(token)
    if claims.get("role") not in allowed_roles and claims.get("role") != "admin":
        raise HTTPException(status_code=403, detail=f"Role '{claims.get('role')}' cannot perform this action.")
    return claims
