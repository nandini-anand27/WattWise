"""SQLite setup: schema, indexes, and connection helper.

The database file lives in backend/data/ (override with WATTWISE_DB env var).
All tables are created automatically on startup; library/tariff/user-appliance
defaults are seeded on first run so the app is demo-ready out of the box.
"""
import os
import sqlite3
import datetime

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, "data")
UPLOAD_DIR = os.path.join(BASE_DIR, "uploads")
LOG_DIR = os.path.join(BASE_DIR, "logs")
for d in (DATA_DIR, UPLOAD_DIR, LOG_DIR):
    os.makedirs(d, exist_ok=True)

DB_PATH = os.environ.get("WATTWISE_DB", os.path.join(DATA_DIR, "wattwise.db"))

SCHEMA = """
CREATE TABLE IF NOT EXISTS auth_users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_auth_email ON auth_users(email);

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bills (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    utility TEXT,
    consumer_name TEXT,          -- captured for validation only; kept out of analytics
    billing_month TEXT,          -- 'YYYY-MM'
    period_start TEXT,
    period_end TEXT,
    units_kwh REAL NOT NULL,
    previous_reading REAL,
    current_reading REAL,
    amount_total REAL,
    energy_charges REAL,
    fixed_charges REAL,
    taxes REAL,
    sanctioned_load REAL,
    image_path TEXT,
    raw_json TEXT,
    is_sample INTEGER DEFAULT 0,
    created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_bills_month ON bills(billing_month);
CREATE INDEX IF NOT EXISTS idx_bills_sample ON bills(is_sample);

CREATE TABLE IF NOT EXISTS bill_slabs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bill_id INTEGER NOT NULL,
    from_units REAL,
    to_units REAL,
    units_charged REAL,
    rate REAL,
    amount REAL
);
CREATE INDEX IF NOT EXISTS idx_bill_slabs_bill ON bill_slabs(bill_id);

CREATE TABLE IF NOT EXISTS tariffs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    utility TEXT NOT NULL,
    from_units REAL NOT NULL,
    to_units REAL,               -- NULL = no upper bound (open-ended top slab)
    rate REAL NOT NULL,
    fixed_charge REAL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_tariffs_utility ON tariffs(utility);

CREATE TABLE IF NOT EXISTS appliances_library (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    category TEXT,
    icon TEXT,
    wattage REAL NOT NULL,
    typical_hours REAL,
    action TEXT,                 -- primary saving action for this appliance
    saving_fraction REAL         -- deterministic fraction of its kWh this action saves
);

CREATE TABLE IF NOT EXISTS saving_actions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    appliance TEXT NOT NULL,
    action TEXT NOT NULL,
    saving_fraction REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_actions_appliance ON saving_actions(appliance);

CREATE TABLE IF NOT EXISTS user_appliances (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    wattage REAL NOT NULL,
    hours_per_day REAL NOT NULL,
    quantity INTEGER DEFAULT 1,
    place_type TEXT DEFAULT 'home',
    is_custom INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS recommendations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bill_id INTEGER NOT NULL,
    action TEXT,
    kwh_saved REAL,
    rupees_saved REAL,
    co2_saved REAL,
    applied INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_rec_bill ON recommendations(bill_id);
"""


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db():
    conn = get_db()
    conn.executescript(SCHEMA)
    # single demo user
    if conn.execute("SELECT COUNT(*) c FROM users").fetchone()["c"] == 0:
        conn.execute("INSERT INTO users (name) VALUES (?)", ("demo",))
    from services import seed
    seed.seed_defaults(conn)
    conn.commit()
    conn.close()


def now_iso():
    return datetime.datetime.now().isoformat(timespec="seconds")
