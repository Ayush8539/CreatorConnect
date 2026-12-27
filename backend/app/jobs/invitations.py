from __future__ import annotations

import logging

from app.core.database import get_session_factory
from app.services.recruitment import expire_stale_invitations as expire_invitations_in_db

logger = logging.getLogger("creatorconnect.jobs")


def run_expire_stale_invitations() -> int:
    """Scheduled/cron entry point expiring overdue pending project invitations."""
    session = get_session_factory()()
    try:
        expired_count = expire_invitations_in_db(session)
        if expired_count > 0:
            logger.info("invitations_expired", extra={"expired_count": expired_count})
        return expired_count
    finally:
        session.close()
