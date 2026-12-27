from __future__ import annotations

import logging
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from typing import Any

from fastapi import BackgroundTasks
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from app.core.database import get_session_factory
from app.models.engagement import InteractionEvent

logger = logging.getLogger("creatorconnect.jobs")

# Lightweight bounded worker pool for non-critical async tasks off the HTTP path.
_JOB_EXECUTOR = ThreadPoolExecutor(max_workers=2, thread_name_prefix="cc-job")


def _persist_interaction_event(
    *,
    user_id: uuid.UUID | None,
    event_type: str,
    target_type: str | None,
    target_id: uuid.UUID | None,
    metadata: dict[str, Any] | None,
    dedup_key: str | None = None,
    dedup_date: str | None = None,
    db_override: DbSession | None = None,
) -> None:
    """Safely write an InteractionEvent; never raises back into HTTP handlers."""
    session: DbSession | None = db_override
    owns_session = session is None
    try:
        if session is None:
            session = get_session_factory()()

        if dedup_key and dedup_date:
            existing = session.scalars(
                select(InteractionEvent).where(
                    InteractionEvent.event_type == event_type,
                    InteractionEvent.target_id == target_id,
                )
            ).all()
            for ev in existing:
                meta = ev.metadata_json or {}
                if meta.get("viewer_key") == dedup_key and meta.get("view_date") == dedup_date:
                    return

        payload = dict(metadata or {})
        if dedup_key and dedup_date:
            payload.setdefault("viewer_key", dedup_key)
            payload.setdefault("view_date", dedup_date)

        session.add(
            InteractionEvent(
                id=uuid.uuid4(),
                user_id=user_id,
                event_type=event_type,
                target_type=target_type,
                target_id=target_id,
                metadata_json=payload,
            )
        )
        session.commit()
    except Exception:
        logger.warning(
            "background_interaction_log_failed",
            extra={"event_type": event_type, "target_type": target_type},
            exc_info=True,
        )
    finally:
        if owns_session and session is not None:
            session.close()


def enqueue_interaction_event(
    *,
    user_id: uuid.UUID | None,
    event_type: str,
    target_type: str | None = None,
    target_id: uuid.UUID | None = None,
    metadata: dict[str, Any] | None = None,
    dedup_key: str | None = None,
    dedup_date: str | None = None,
    background_tasks: BackgroundTasks | None = None,
    db: DbSession | None = None,
) -> None:
    """Schedule silent interaction logging off the request critical path.

    Uses FastAPI BackgroundTasks when available (and runs on an isolated session
    in production or reuses test in-memory sessions when injected via overrides).
    """
    is_real_sqlalchemy_session = (
        db is not None and type(db) is DbSession and hasattr(db, "get_bind")
    )
    db_override = None if is_real_sqlalchemy_session else db
    today_iso = datetime.now(UTC).date().isoformat() if dedup_key and not dedup_date else dedup_date

    if background_tasks is not None:
        background_tasks.add_task(
            _persist_interaction_event,
            user_id=user_id,
            event_type=event_type,
            target_type=target_type,
            target_id=target_id,
            metadata=metadata,
            dedup_key=dedup_key,
            dedup_date=today_iso,
            db_override=db_override,
        )
        return

    if db_override is not None:
        _persist_interaction_event(
            user_id=user_id,
            event_type=event_type,
            target_type=target_type,
            target_id=target_id,
            metadata=metadata,
            dedup_key=dedup_key,
            dedup_date=today_iso,
            db_override=db_override,
        )
        return

    _JOB_EXECUTOR.submit(
        _persist_interaction_event,
        user_id=user_id,
        event_type=event_type,
        target_type=target_type,
        target_id=target_id,
        metadata=metadata,
        dedup_key=dedup_key,
        dedup_date=today_iso,
        db_override=None,
    )
