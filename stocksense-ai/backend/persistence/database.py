"""SQLite schema migration preserves legacy rows and JSON watchlist; no import-time writes."""

import json
import sqlite3
from contextlib import contextmanager

from runtime import settings
from services.symbols import canonical_symbol

from persistence.ledger import calculate_pnl


def get_db():
    conn = sqlite3.connect(
        settings.data_dir / "journal.db", timeout=5, isolation_level=None
    )
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout=5000")
    conn.execute("PRAGMA journal_mode=WAL")
    return conn


@contextmanager
def transaction():
    conn = get_db()
    try:
        conn.execute("BEGIN IMMEDIATE")
        yield conn
        conn.commit()
    except BaseException:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db():
    settings.data_dir.mkdir(parents=True, exist_ok=True)
    path = settings.data_dir / "journal.db"
    if path.exists():
        with get_db() as source:
            if source.execute("PRAGMA user_version").fetchone()[0] < 1:
                target = sqlite3.connect(settings.data_dir / "journal.pre-v1.backup.db")
                try:
                    source.backup(target)
                finally:
                    target.close()
    with transaction() as conn:
        version = conn.execute("PRAGMA user_version").fetchone()[0]
        if version > 1:
            raise ValueError("Unsupported newer journal schema")
        conn.execute("""CREATE TABLE IF NOT EXISTS trades (
            id INTEGER PRIMARY KEY AUTOINCREMENT, ticker TEXT NOT NULL,
            action TEXT NOT NULL CHECK(action IN ('BUY','SELL')), date TEXT NOT NULL,
            quantity TEXT NOT NULL, price_per_share TEXT NOT NULL, total_cost REAL NOT NULL,
            fees TEXT NOT NULL DEFAULT '0', notes TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)""")
        if "fees" not in [r[1] for r in conn.execute("PRAGMA table_info(trades)")]:
            conn.execute("ALTER TABLE trades ADD COLUMN fees TEXT NOT NULL DEFAULT '0'")
        conn.execute("CREATE TABLE IF NOT EXISTS watchlist (ticker TEXT PRIMARY KEY)")
        conn.execute("CREATE INDEX IF NOT EXISTS trades_order ON trades(date, id)")
        conn.execute("CREATE INDEX IF NOT EXISTS trades_ticker ON trades(ticker, date)")
        if version < 1:
            legacy = settings.data_dir / "watchlist.json"
            if legacy.exists():
                values = json.loads(legacy.read_text())
                if not isinstance(values, list):
                    raise ValueError("Invalid legacy watchlist; original preserved")
                for value in values:
                    conn.execute(
                        "INSERT OR IGNORE INTO watchlist VALUES (?)",
                        (canonical_symbol(value),),
                    )
            conn.execute("PRAGMA user_version=1")


def ledger_rows(conn):
    return [dict(r) for r in conn.execute("SELECT * FROM trades ORDER BY date,id")]


def validate_ledger(conn):
    calculate_pnl(ledger_rows(conn), {})
