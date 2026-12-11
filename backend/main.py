"""WattWise backend entrypoint.

Run:  python -m uvicorn main:app --reload --port 8000   (from backend/)
Tables are created and seeded automatically on startup.
"""
import os
from pathlib import Path

# Load .env from the backend folder automatically so you only need to edit
# backend/.env — no need to set environment variables in the shell manually.
try:
    from dotenv import load_dotenv
    _env = Path(__file__).parent / ".env"
    if _env.exists():
        load_dotenv(_env)
except ImportError:
    pass  # python-dotenv not installed; fall back to real env vars

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from db import init_db, UPLOAD_DIR
from routers import bills, tariffs, appliances, misc
from routers.extras import router as extras_router
from routers.auth import router as auth_router

app = FastAPI(title="WattWise", version="1.0.0",
              description="Turn your electricity bill into rupee- and CO2-specific actions.")

FRONTEND_ORIGINS = os.environ.get("FRONTEND_ORIGINS", "")
_extra = [u.strip() for u in FRONTEND_ORIGINS.split(",") if u.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173", "http://127.0.0.1:5173",
        "http://localhost:4173", "http://127.0.0.1:4173",
        "http://localhost:8080", "http://127.0.0.1:8080",
        "http://localhost:8090", "http://127.0.0.1:8090",
    ] + _extra,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(bills.router)
app.include_router(tariffs.router)
app.include_router(appliances.router)
app.include_router(misc.router)
app.include_router(extras_router)

# Uploaded bill photos (never includes the API key; only images live here).
os.makedirs(UPLOAD_DIR, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")


@app.on_event("startup")
def _startup():
    init_db()


@app.get("/api/health")
def health():
    return {"ok": True}


@app.get("/api/health/models")
def health_models():
    """Returns which Groq vision models are currently live. Used by the UI status badge."""
    from services.groq_service import probe_vision_models
    return probe_vision_models()


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
