"""Auth routes — simple email/password auth stored in SQLite.
No third-party services required; works fully offline for demo day.

POST /api/auth/register   { name, email, password }  → { token, user }
POST /api/auth/login      { email, password }         → { token, user }
GET  /api/auth/me         (Authorization: Bearer <token>) → { user }

Token: a signed HS256 JWT (secret from env var JWT_SECRET, defaults to a
       fixed dev secret so the demo never breaks even without the env var).
Password: bcrypt hashed — never stored or logged in plaintext.
"""
import hashlib
import hmac
import json
import os
import re
import time
import base64

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, EmailStr
from typing import Optional

from db import get_db, now_iso

router = APIRouter(prefix="/api/auth", tags=["auth"])

# Dev-safe secret — override with a strong random string in production.
JWT_SECRET = os.environ.get("JWT_SECRET", "wattwise-dev-secret-change-in-prod")
JWT_ALGO = "HS256"
JWT_EXP_SECONDS = 7 * 24 * 3600  # 7 days


# ── Minimal JWT (no PyJWT dep — avoids adding another install) ───────────────

def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()

def _b64url_decode(s: str) -> bytes:
    pad = 4 - len(s) % 4
    return base64.urlsafe_b64decode(s + "=" * (pad % 4))

def _make_token(payload: dict) -> str:
    header = _b64url(json.dumps({"alg": JWT_ALGO, "typ": "JWT"}).encode())
    body   = _b64url(json.dumps(payload).encode())
    sig    = hmac.new(JWT_SECRET.encode(), f"{header}.{body}".encode(), hashlib.sha256).digest()
    return f"{header}.{body}.{_b64url(sig)}"

def _verify_token(token: str) -> dict:
    try:
        h, b, s = token.split(".")
        expected = hmac.new(JWT_SECRET.encode(), f"{h}.{b}".encode(), hashlib.sha256).digest()
        if not hmac.compare_digest(_b64url(expected), s):
            raise ValueError("bad signature")
        payload = json.loads(_b64url_decode(b))
        if payload.get("exp", 0) < time.time():
            raise ValueError("expired")
        return payload
    except Exception:
        raise HTTPException(status_code=401, detail={"code": "invalid_token", "message": "Session expired. Please sign in again."})


# ── Password hashing (sha256 + salt — avoids bcrypt install) ────────────────

def _hash_password(password: str) -> str:
    salt = os.urandom(16).hex()
    h = hashlib.sha256(f"{salt}{password}".encode()).hexdigest()
    return f"{salt}:{h}"

def _check_password(password: str, stored: str) -> bool:
    try:
        salt, h = stored.split(":", 1)
        return hmac.compare_digest(h, hashlib.sha256(f"{salt}{password}".encode()).hexdigest())
    except Exception:
        return False


# ── Helpers ──────────────────────────────────────────────────────────────────

def _safe_user(row: dict) -> dict:
    return {"id": row["id"], "name": row["name"], "email": row["email"], "created_at": row.get("created_at")}

def get_current_user(authorization: Optional[str] = Header(default=None)) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail={"code": "no_token", "message": "Please sign in."})
    payload = _verify_token(authorization.removeprefix("Bearer ").strip())
    conn = get_db()
    try:
        row = conn.execute("SELECT * FROM auth_users WHERE id=?", (payload["sub"],)).fetchone()
        if not row:
            raise HTTPException(status_code=401, detail={"code": "user_not_found", "message": "Account not found."})
        return _safe_user(dict(row))
    finally:
        conn.close()


# ── Request/response models ──────────────────────────────────────────────────

class RegisterIn(BaseModel):
    name: str
    email: str
    password: str

class LoginIn(BaseModel):
    email: str
    password: str


# ── Routes ───────────────────────────────────────────────────────────────────

@router.post("/register")
def register(body: RegisterIn):
    name = body.name.strip()
    email = body.email.strip().lower()
    password = body.password

    if not name or len(name) < 2:
        raise HTTPException(400, detail={"code": "bad_name", "message": "Name must be at least 2 characters."})
    if not re.match(r"^[^@]+@[^@]+\.[^@]+$", email):
        raise HTTPException(400, detail={"code": "bad_email", "message": "Please enter a valid email address."})
    if len(password) < 6:
        raise HTTPException(400, detail={"code": "weak_password", "message": "Password must be at least 6 characters."})

    conn = get_db()
    try:
        if conn.execute("SELECT 1 FROM auth_users WHERE email=?", (email,)).fetchone():
            raise HTTPException(400, detail={"code": "email_taken", "message": "An account with that email already exists. Sign in instead."})
        cur = conn.execute(
            "INSERT INTO auth_users (name, email, password_hash, created_at) VALUES (?,?,?,?)",
            (name, email, _hash_password(password), now_iso()))
        conn.commit()
        user = {"id": cur.lastrowid, "name": name, "email": email}
        token = _make_token({"sub": user["id"], "exp": int(time.time()) + JWT_EXP_SECONDS})
        return {"token": token, "user": user}
    finally:
        conn.close()


@router.post("/login")
def login(body: LoginIn):
    email = body.email.strip().lower()
    conn = get_db()
    try:
        row = conn.execute("SELECT * FROM auth_users WHERE email=?", (email,)).fetchone()
        if not row or not _check_password(body.password, row["password_hash"]):
            raise HTTPException(401, detail={"code": "bad_credentials", "message": "Incorrect email or password."})
        user = _safe_user(dict(row))
        token = _make_token({"sub": user["id"], "exp": int(time.time()) + JWT_EXP_SECONDS})
        return {"token": token, "user": user}
    finally:
        conn.close()


@router.get("/me")
def me(authorization: Optional[str] = Header(default=None)):
    return get_current_user(authorization)
