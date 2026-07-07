import json
import sqlite3
import shutil
from datetime import datetime
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent
DB_FILE = BASE_DIR / "buildpilot.db"
OLD_LOTS_FILE = BASE_DIR / "lots.json"

INSPECTION_TEMPLATES = [
    {
        "name": "Plumbing Under / Sewer",
        "requirements": [
            "Lot scraped",
            "Box out complete",
            "Underground plumbing installed",
            "Sewer connected",
            "Water service installed or ready",
        ],
        "next_steps": [
            "Schedule slab inspection",
            "Confirm slab prep is complete",
            "Verify poly, wire mesh, and conduit locations",
        ],
    },
    {
        "name": "Slab Inspection",
        "requirements": [
            "Conduit in place",
            "Compaction complete",
            "Vapor barrier installed",
            "Rebar or wire mesh installed",
            "Slab area clean and ready",
        ],
        "next_steps": [
            "Schedule concrete pour",
            "Confirm anchor bolts and straps",
            "Prepare for framing start",
        ],
    },
    {
        "name": "Rough Inspection",
        "requirements": [
            "Framing complete",
            "Plumbing rough complete",
            "Electrical rough complete",
            "HVAC rough complete",
            "Roof dried in",
            "Fire caulk and draft stopping complete",
        ],
        "next_steps": [
            "Schedule insulation",
            "Confirm rough corrections are complete",
            "Prepare for insulation inspection or drywall start",
        ],
    },
    {
        "name": "Permanent Power",
        "requirements": [
            "Meter base ready",
            "Ground rods visible",
            "Panel covers installed",
            "Exterior boxes caulked",
            "Electrical trim items ready for inspection",
        ],
        "next_steps": [
            "Request meter release",
            "Confirm utility provider status",
            "Prepare house for final stages",
        ],
    },
    {
        "name": "Gas Tag",
        "requirements": [
            "Gas lines pressure tested",
            "All gas appliances connected or capped",
            "Gas regulator installed if required",
            "Gas piping protected where required",
        ],
        "next_steps": [
            "Request gas meter if needed",
            "Confirm appliances are ready for startup",
            "Prepare for CO final items",
        ],
    },
    {
        "name": "CO Final",
        "requirements": [
            "House complete",
            "Final electrical complete",
            "Final plumbing complete",
            "Final HVAC complete",
            "Duct blast certificate ready",
            "Address numbers installed",
            "Site cleaned and safe",
        ],
        "next_steps": [
            "Prepare for homeowner walk",
            "Complete quality walk items",
            "Confirm closing readiness",
        ],
    },
]


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def row_to_dict(row: sqlite3.Row | None) -> dict[str, Any] | None:
    if row is None:
        return None
    return {key: row[key] for key in row.keys()}


def rows_to_dicts(rows: list[sqlite3.Row]) -> list[dict[str, Any]]:
    return [row_to_dict(row) for row in rows if row is not None]


def now_iso() -> str:
    return datetime.now().isoformat(timespec="seconds")


def database_is_compatible() -> bool:
    if not DB_FILE.exists():
        return True
    try:
        with get_connection() as conn:
            tables = {row["name"] for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
            return "communities" in tables and "lots" in tables and "inspection_history" in tables
    except Exception:
        return False


def backup_incompatible_database() -> None:
    if database_is_compatible():
        return
    backup_path = BASE_DIR / "buildpilot_legacy_backup.db"
    counter = 1
    while backup_path.exists():
        backup_path = BASE_DIR / f"buildpilot_legacy_backup_{counter}.db"
        counter += 1
    shutil.move(str(DB_FILE), str(backup_path))


def ensure_column(conn: sqlite3.Connection, table: str, column: str, definition: str) -> None:
    columns = {row["name"] for row in conn.execute(f"PRAGMA table_info({table})").fetchall()}
    if column not in columns:
        conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")


def init_db() -> None:
    backup_incompatible_database()
    with get_connection() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS communities (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                city TEXT DEFAULT '',
                state TEXT DEFAULT '',
                created_at TEXT NOT NULL
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS lots (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                community_id INTEGER NOT NULL,
                lot_number TEXT NOT NULL,
                address TEXT DEFAULT '',
                plan TEXT DEFAULT '',
                current_stage INTEGER NOT NULL DEFAULT 0,
                inspection_status TEXT NOT NULL DEFAULT 'ready',
                notes TEXT DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (community_id) REFERENCES communities(id) ON DELETE CASCADE
            )
            """
        )

        # Compatibility columns from older BuildPilot builds. The new UI keeps these workflows separate,
        # but these columns remain so old databases do not crash.
        ensure_column(conn, "lots", "inspection_date", "TEXT DEFAULT ''")
        ensure_column(conn, "lots", "homeowner_walk_date", "TEXT DEFAULT ''")
        ensure_column(conn, "lots", "quality_walk_date", "TEXT DEFAULT ''")
        ensure_column(conn, "lots", "warranty_status", "TEXT NOT NULL DEFAULT 'none'")
        ensure_column(conn, "lots", "warranty_notes", "TEXT DEFAULT ''")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS inspection_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                lot_id INTEGER NOT NULL,
                stage_index INTEGER NOT NULL,
                inspection_name TEXT NOT NULL,
                result TEXT NOT NULL,
                comment TEXT DEFAULT '',
                created_at TEXT NOT NULL,
                FOREIGN KEY (lot_id) REFERENCES lots(id) ON DELETE CASCADE
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS inspection_schedules (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                lot_id INTEGER NOT NULL,
                stage_index INTEGER NOT NULL,
                scheduled_date TEXT DEFAULT '',
                comments TEXT DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                UNIQUE(lot_id, stage_index),
                FOREIGN KEY (lot_id) REFERENCES lots(id) ON DELETE CASCADE
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS homeowner_walks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                lot_id INTEGER NOT NULL UNIQUE,
                walk_date TEXT DEFAULT '',
                comments TEXT DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (lot_id) REFERENCES lots(id) ON DELETE CASCADE
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS quality_walks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                lot_id INTEGER NOT NULL UNIQUE,
                walk_date TEXT DEFAULT '',
                comments TEXT DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (lot_id) REFERENCES lots(id) ON DELETE CASCADE
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS warranties (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                lot_id INTEGER NOT NULL UNIQUE,
                status TEXT NOT NULL DEFAULT 'none',
                notes TEXT DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (lot_id) REFERENCES lots(id) ON DELETE CASCADE
            )
            """
        )

        ensure_default_community(conn)
        migrate_old_lots_if_needed(conn)
        migrate_old_separate_workflows(conn)
        conn.commit()


def ensure_default_community(conn: sqlite3.Connection) -> int:
    row = conn.execute("SELECT id FROM communities ORDER BY id LIMIT 1").fetchone()
    if row:
        return int(row["id"])

    created_at = now_iso()
    cur = conn.execute(
        "INSERT INTO communities (name, city, state, created_at) VALUES (?, ?, ?, ?)",
        ("Default Community", "", "SC", created_at),
    )
    return int(cur.lastrowid)


def migrate_old_lots_if_needed(conn: sqlite3.Connection) -> None:
    existing_lots = conn.execute("SELECT COUNT(*) AS count FROM lots").fetchone()["count"]
    if existing_lots or not OLD_LOTS_FILE.exists():
        return

    try:
        old_data = json.loads(OLD_LOTS_FILE.read_text())
    except Exception:
        old_data = {}

    community_id = ensure_default_community(conn)
    created_at = now_iso()

    if isinstance(old_data, dict):
        for lot_name, value in old_data.items():
            current_stage = 0
            if isinstance(value, dict):
                current_stage = int(value.get("current_stage", 0) or 0)
            conn.execute(
                """
                INSERT INTO lots (
                    community_id, lot_number, current_stage, inspection_status,
                    created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (community_id, str(lot_name), current_stage, "ready", created_at, created_at),
            )
    elif isinstance(old_data, list):
        for value in old_data:
            if not isinstance(value, dict):
                continue
            lot_number = str(value.get("name") or value.get("lot_number") or "Unnamed Lot")
            current_stage = int(value.get("current_stage", 0) or 0)
            conn.execute(
                """
                INSERT INTO lots (
                    community_id, lot_number, current_stage, inspection_status,
                    created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (community_id, lot_number, current_stage, "ready", created_at, created_at),
            )


def migrate_old_separate_workflows(conn: sqlite3.Connection) -> None:
    now = now_iso()
    lots = conn.execute("SELECT * FROM lots").fetchall()
    for lot in lots:
        lot_id = int(lot["id"])
        stage_index = int(lot["current_stage"] or 0)

        if lot["inspection_date"]:
            exists = conn.execute(
                "SELECT id FROM inspection_schedules WHERE lot_id = ? AND stage_index = ?",
                (lot_id, stage_index),
            ).fetchone()
            if not exists:
                conn.execute(
                    """
                    INSERT INTO inspection_schedules (lot_id, stage_index, scheduled_date, comments, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (lot_id, stage_index, lot["inspection_date"], "", now, now),
                )

        if lot["homeowner_walk_date"]:
            conn.execute(
                """
                INSERT OR IGNORE INTO homeowner_walks (lot_id, walk_date, comments, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (lot_id, lot["homeowner_walk_date"], "", now, now),
            )

        if lot["quality_walk_date"]:
            conn.execute(
                """
                INSERT OR IGNORE INTO quality_walks (lot_id, walk_date, comments, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (lot_id, lot["quality_walk_date"], "", now, now),
            )

        if lot["warranty_status"] == "pending" or lot["warranty_notes"]:
            conn.execute(
                """
                INSERT OR IGNORE INTO warranties (lot_id, status, notes, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (lot_id, lot["warranty_status"] or "pending", lot["warranty_notes"] or "", now, now),
            )
