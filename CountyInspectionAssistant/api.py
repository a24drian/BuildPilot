from datetime import date, timedelta
from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from database import INSPECTION_TEMPLATES, get_connection, now_iso, row_to_dict, rows_to_dicts

router = APIRouter()


class CommunityCreate(BaseModel):
    name: str
    city: str = ""
    state: str = "SC"


class LotCreate(BaseModel):
    lot_number: str
    address: str = ""
    plan: str = ""
    notes: str = ""


class LotUpdate(BaseModel):
    lot_number: str | None = None
    address: str | None = None
    plan: str | None = None
    notes: str | None = None
    inspection_status: str | None = None


class FailPayload(BaseModel):
    comment: str = ""


class SchedulePayload(BaseModel):
    scheduled_date: str = ""
    comments: str = ""


class WalkPayload(BaseModel):
    walk_date: str = ""
    comments: str = ""


class WarrantyPayload(BaseModel):
    status: str = "pending"
    notes: str = ""


class AssistantPayload(BaseModel):
    question: str


def clamp_stage(stage_index: int) -> int:
    if stage_index < 0:
        return 0
    if stage_index >= len(INSPECTION_TEMPLATES):
        return len(INSPECTION_TEMPLATES) - 1
    return stage_index


def get_current_schedule(conn, lot_id: int, stage_index: int) -> dict[str, Any] | None:
    row = conn.execute(
        "SELECT * FROM inspection_schedules WHERE lot_id = ? AND stage_index = ?",
        (lot_id, stage_index),
    ).fetchone()
    return row_to_dict(row)


def get_related_records(conn, lot_id: int, stage_index: int) -> dict[str, Any]:
    inspection_schedule = get_current_schedule(conn, lot_id, stage_index)
    homeowner_walk = row_to_dict(conn.execute("SELECT * FROM homeowner_walks WHERE lot_id = ?", (lot_id,)).fetchone())
    quality_walk = row_to_dict(conn.execute("SELECT * FROM quality_walks WHERE lot_id = ?", (lot_id,)).fetchone())
    warranty = row_to_dict(conn.execute("SELECT * FROM warranties WHERE lot_id = ?", (lot_id,)).fetchone())
    return {
        "inspection_schedule": inspection_schedule or {"scheduled_date": "", "comments": ""},
        "homeowner_walk": homeowner_walk or {"walk_date": "", "comments": ""},
        "quality_walk": quality_walk or {"walk_date": "", "comments": ""},
        "warranty": warranty or {"status": "none", "notes": ""},
    }


def normalize_lot(row: dict[str, Any]) -> dict[str, Any]:
    stage_index = clamp_stage(int(row.get("current_stage") or 0))
    template = INSPECTION_TEMPLATES[stage_index]
    row["current_stage"] = stage_index
    row["current_inspection"] = template["name"]
    row["requirements"] = template["requirements"]
    row["next_steps"] = template["next_steps"]

    with get_connection() as conn:
        row.update(get_related_records(conn, int(row["id"]), stage_index))

    schedule = row.get("inspection_schedule") or {}
    row["inspection_scheduled_date"] = schedule.get("scheduled_date", "")
    row["inspection_comments"] = schedule.get("comments", "")
    return row


def get_lot_or_404(lot_id: int) -> dict[str, Any]:
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM lots WHERE id = ?", (lot_id,)).fetchone()
    lot = row_to_dict(row)
    if not lot:
        raise HTTPException(status_code=404, detail="Lot not found")
    return normalize_lot(lot)


@router.get("/inspection-templates")
def get_inspection_templates():
    return INSPECTION_TEMPLATES


@router.get("/communities")
def get_communities():
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT c.*, COUNT(l.id) AS lot_count
            FROM communities c
            LEFT JOIN lots l ON l.community_id = c.id
            GROUP BY c.id
            ORDER BY c.name
            """
        ).fetchall()
    return rows_to_dicts(rows)


@router.post("/communities")
def create_community(payload: CommunityCreate):
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Community name is required")

    with get_connection() as conn:
        try:
            cur = conn.execute(
                "INSERT INTO communities (name, city, state, created_at) VALUES (?, ?, ?, ?)",
                (name, payload.city.strip(), payload.state.strip(), now_iso()),
            )
            conn.commit()
        except Exception as exc:
            raise HTTPException(status_code=400, detail="Community already exists or could not be created") from exc
        row = conn.execute("SELECT * FROM communities WHERE id = ?", (cur.lastrowid,)).fetchone()
    return row_to_dict(row)


@router.get("/communities/{community_id}")
def get_community(community_id: int):
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM communities WHERE id = ?", (community_id,)).fetchone()
    community = row_to_dict(row)
    if not community:
        raise HTTPException(status_code=404, detail="Community not found")
    return community


@router.get("/communities/{community_id}/lots")
def get_community_lots(community_id: int):
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT * FROM lots WHERE community_id = ? ORDER BY lot_number",
            (community_id,),
        ).fetchall()
    return [normalize_lot(row) for row in rows_to_dicts(rows)]


@router.post("/communities/{community_id}/lots")
def create_lot(community_id: int, payload: LotCreate):
    lot_number = payload.lot_number.strip()
    if not lot_number:
        raise HTTPException(status_code=400, detail="Lot number is required")

    created_at = now_iso()
    with get_connection() as conn:
        community = conn.execute("SELECT id FROM communities WHERE id = ?", (community_id,)).fetchone()
        if not community:
            raise HTTPException(status_code=404, detail="Community not found")

        cur = conn.execute(
            """
            INSERT INTO lots (
                community_id, lot_number, address, plan, current_stage,
                inspection_status, notes, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                community_id,
                lot_number,
                payload.address.strip(),
                payload.plan.strip(),
                0,
                "ready",
                payload.notes.strip(),
                created_at,
                created_at,
            ),
        )
        conn.commit()
    return get_lot_or_404(int(cur.lastrowid))


@router.get("/lots/{lot_id}")
def get_lot(lot_id: int):
    lot = get_lot_or_404(lot_id)
    with get_connection() as conn:
        history_rows = conn.execute(
            "SELECT * FROM inspection_history WHERE lot_id = ? ORDER BY created_at DESC",
            (lot_id,),
        ).fetchall()
    lot["history"] = rows_to_dicts(history_rows)
    return lot


@router.put("/lots/{lot_id}")
def update_lot(lot_id: int, payload: LotUpdate):
    get_lot_or_404(lot_id)
    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        return get_lot_or_404(lot_id)

    allowed_fields = {"lot_number", "address", "plan", "notes", "inspection_status"}
    set_parts = []
    values = []
    for key, value in updates.items():
        if key in allowed_fields:
            set_parts.append(f"{key} = ?")
            values.append(value if value is not None else "")

    if not set_parts:
        return get_lot_or_404(lot_id)

    set_parts.append("updated_at = ?")
    values.append(now_iso())
    values.append(lot_id)

    with get_connection() as conn:
        conn.execute(f"UPDATE lots SET {', '.join(set_parts)} WHERE id = ?", values)
        conn.commit()
    return get_lot_or_404(lot_id)


@router.put("/lots/{lot_id}/inspection-schedule")
def update_inspection_schedule(lot_id: int, payload: SchedulePayload):
    lot = get_lot_or_404(lot_id)
    stage_index = int(lot["current_stage"])
    now = now_iso()
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO inspection_schedules (lot_id, stage_index, scheduled_date, comments, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(lot_id, stage_index) DO UPDATE SET
                scheduled_date = excluded.scheduled_date,
                comments = excluded.comments,
                updated_at = excluded.updated_at
            """,
            (lot_id, stage_index, payload.scheduled_date.strip(), payload.comments.strip(), now, now),
        )
        status = "scheduled" if payload.scheduled_date.strip() else "ready"
        conn.execute("UPDATE lots SET inspection_status = ?, updated_at = ? WHERE id = ?", (status, now, lot_id))
        conn.commit()
    return get_lot(lot_id)


@router.put("/lots/{lot_id}/homeowner-walk")
def update_homeowner_walk(lot_id: int, payload: WalkPayload):
    get_lot_or_404(lot_id)
    now = now_iso()
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO homeowner_walks (lot_id, walk_date, comments, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(lot_id) DO UPDATE SET
                walk_date = excluded.walk_date,
                comments = excluded.comments,
                updated_at = excluded.updated_at
            """,
            (lot_id, payload.walk_date.strip(), payload.comments.strip(), now, now),
        )
        conn.commit()
    return get_lot(lot_id)


@router.put("/lots/{lot_id}/quality-walk")
def update_quality_walk(lot_id: int, payload: WalkPayload):
    get_lot_or_404(lot_id)
    now = now_iso()
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO quality_walks (lot_id, walk_date, comments, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(lot_id) DO UPDATE SET
                walk_date = excluded.walk_date,
                comments = excluded.comments,
                updated_at = excluded.updated_at
            """,
            (lot_id, payload.walk_date.strip(), payload.comments.strip(), now, now),
        )
        conn.commit()
    return get_lot(lot_id)


@router.put("/lots/{lot_id}/warranty")
def update_warranty(lot_id: int, payload: WarrantyPayload):
    get_lot_or_404(lot_id)
    now = now_iso()
    status = payload.status.strip() or "none"
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO warranties (lot_id, status, notes, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(lot_id) DO UPDATE SET
                status = excluded.status,
                notes = excluded.notes,
                updated_at = excluded.updated_at
            """,
            (lot_id, status, payload.notes.strip(), now, now),
        )
        conn.commit()
    return get_lot(lot_id)


@router.post("/lots/{lot_id}/pass")
def pass_lot(lot_id: int):
    lot = get_lot_or_404(lot_id)
    stage_index = int(lot["current_stage"])
    template = INSPECTION_TEMPLATES[stage_index]
    next_steps = template["next_steps"]
    next_stage = min(stage_index + 1, len(INSPECTION_TEMPLATES) - 1)

    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO inspection_history (
                lot_id, stage_index, inspection_name, result, comment, created_at
            ) VALUES (?, ?, ?, ?, ?, ?)
            """,
            (lot_id, stage_index, template["name"], "pass", "", now_iso()),
        )
        conn.execute(
            """
            UPDATE lots
            SET current_stage = ?, inspection_status = 'ready', updated_at = ?
            WHERE id = ?
            """,
            (next_stage, now_iso(), lot_id),
        )
        conn.commit()

    return {
        "message": "Inspection passed",
        "passed_inspection": template["name"],
        "next_steps": next_steps,
        "lot": get_lot_or_404(lot_id),
    }


@router.post("/lots/{lot_id}/fail")
def fail_lot(lot_id: int, payload: FailPayload):
    lot = get_lot_or_404(lot_id)
    stage_index = int(lot["current_stage"])
    template = INSPECTION_TEMPLATES[stage_index]

    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO inspection_history (
                lot_id, stage_index, inspection_name, result, comment, created_at
            ) VALUES (?, ?, ?, ?, ?, ?)
            """,
            (lot_id, stage_index, template["name"], "fail", payload.comment.strip(), now_iso()),
        )
        conn.execute("UPDATE lots SET inspection_status = 'ready', updated_at = ? WHERE id = ?", (now_iso(), lot_id))
        conn.commit()

    return {
        "message": "Inspection failed",
        "inspection": template["name"],
        "comment": payload.comment.strip(),
        "lot": get_lot_or_404(lot_id),
    }


def dashboard_lot(conn, lot_id: int) -> dict[str, Any] | None:
    row = conn.execute("SELECT * FROM lots WHERE id = ?", (lot_id,)).fetchone()
    if not row:
        return None
    return normalize_lot(row_to_dict(row))


@router.get("/communities/{community_id}/dashboard")
def get_community_dashboard(community_id: int):
    today = date.today().isoformat()
    week_end = (date.today() + timedelta(days=6)).isoformat()

    with get_connection() as conn:
        lots = [normalize_lot(row) for row in rows_to_dicts(conn.execute(
            "SELECT * FROM lots WHERE community_id = ? ORDER BY lot_number", (community_id,)
        ).fetchall())]

        scheduled_rows = conn.execute(
            """
            SELECT s.*, l.community_id
            FROM inspection_schedules s
            JOIN lots l ON l.id = s.lot_id
            WHERE l.community_id = ? AND s.scheduled_date = ?
            ORDER BY l.lot_number
            """,
            (community_id, today),
        ).fetchall()

        homeowner_rows = conn.execute(
            """
            SELECT h.*, l.community_id
            FROM homeowner_walks h
            JOIN lots l ON l.id = h.lot_id
            WHERE l.community_id = ? AND h.walk_date >= ? AND h.walk_date <= ?
            ORDER BY h.walk_date, l.lot_number
            """,
            (community_id, today, week_end),
        ).fetchall()

        quality_rows = conn.execute(
            """
            SELECT q.*, l.community_id
            FROM quality_walks q
            JOIN lots l ON l.id = q.lot_id
            WHERE l.community_id = ? AND q.walk_date >= ?
            ORDER BY q.walk_date, l.lot_number
            """,
            (community_id, today),
        ).fetchall()

        warranty_rows = conn.execute(
            """
            SELECT w.*, l.community_id
            FROM warranties w
            JOIN lots l ON l.id = w.lot_id
            WHERE l.community_id = ? AND w.status = 'pending'
            ORDER BY l.lot_number
            """,
            (community_id,),
        ).fetchall()

    def is_unscheduled_current_stage(lot: dict[str, Any]) -> bool:
        schedule = lot.get("inspection_schedule") or {}
        return lot.get("inspection_status") == "ready" and not schedule.get("scheduled_date")

    ready_for_inspection = [lot for lot in lots if is_unscheduled_current_stage(lot)]
    scheduled_today = [dashboard_lot(get_connection(), int(row["lot_id"])) for row in scheduled_rows]
    homeowner_walks = [dashboard_lot(get_connection(), int(row["lot_id"])) for row in homeowner_rows]
    quality_walks = [dashboard_lot(get_connection(), int(row["lot_id"])) for row in quality_rows]
    warranty = [dashboard_lot(get_connection(), int(row["lot_id"])) for row in warranty_rows]

    return {
        "ready_for_inspection": [lot for lot in ready_for_inspection if lot],
        "scheduled_today": [lot for lot in scheduled_today if lot],
        "homeowner_walks": [lot for lot in homeowner_walks if lot],
        "quality_walks": [lot for lot in quality_walks if lot],
        "warranty": [lot for lot in warranty if lot],
    }


@router.post("/assistant")
def assistant_placeholder(payload: AssistantPayload):
    question = payload.question.strip()
    if not question:
        return {"answer": "Ask me about a community, lot, inspection, walk, or warranty item."}

    with get_connection() as conn:
        community_count = conn.execute("SELECT COUNT(*) AS count FROM communities").fetchone()["count"]
        lot_count = conn.execute("SELECT COUNT(*) AS count FROM lots").fetchone()["count"]
        ready_count = conn.execute("SELECT COUNT(*) AS count FROM lots WHERE inspection_status = 'ready'").fetchone()["count"]
        warranty_count = conn.execute("SELECT COUNT(*) AS count FROM warranties WHERE status = 'pending'").fetchone()["count"]

    return {
        "answer": (
            "BuildPilot AI is connected to your app structure. "
            f"Right now you have {community_count} communities, {lot_count} lots, "
            f"{ready_count} lots ready for inspection, and {warranty_count} pending warranty items. "
            "The full agent layer can be added next."
        )
    }
