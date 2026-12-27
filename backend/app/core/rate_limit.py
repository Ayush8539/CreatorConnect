from __future__ import annotations

import math
import threading
from collections import deque
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from app.core.errors import AppError


@dataclass
class _FailureRecord:
    failures: deque[datetime]
    locked_until: datetime | None = None
    consecutive_lockouts: int = 0


class AuthRateLimiter:
    """Thread-safe sliding-window rate limiter and exponential lockout tracker.

    Structured behind explicit methods so Redis-backed storage can replace
    in-memory state in multi-instance deployments without changing callers.
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._windows: dict[str, deque[datetime]] = {}
        self._login_failures: dict[str, _FailureRecord] = {}

    def reset(self) -> None:
        """Clear all rate limit buckets and failure lockouts (primarily for tests)."""
        with self._lock:
            self._windows.clear()
            self._login_failures.clear()

    def check_sliding_window(
        self,
        *,
        bucket: str,
        key: str,
        limit: int,
        window_seconds: int,
        now: datetime | None = None,
    ) -> None:
        """Record an event in a sliding window and raise 429 if limit is exceeded."""
        current = now or datetime.now(UTC)
        cutoff = current - timedelta(seconds=window_seconds)
        composite_key = f"{bucket}:{key}"

        with self._lock:
            entries = self._windows.setdefault(composite_key, deque())
            while entries and entries[0] <= cutoff:
                entries.popleft()

            if len(entries) >= limit:
                oldest = entries[0]
                retry_after = max(
                    1,
                    math.ceil(
                        (oldest + timedelta(seconds=window_seconds) - current).total_seconds()
                    ),
                )
                raise AppError(
                    status_code=429,
                    code="rate_limited",
                    message=f"Too many requests. Please wait {retry_after} seconds and try again.",
                    headers={"Retry-After": str(retry_after)},
                )

            entries.append(current)

    def check_login_lockout(
        self,
        *,
        ip: str,
        email: str,
        now: datetime | None = None,
    ) -> None:
        """Reject login attempt with 429 Retry-After if IP or email is currently locked."""
        current = now or datetime.now(UTC)
        keys = (f"ip:{ip}", f"email:{email.strip().lower()}")

        with self._lock:
            max_retry = 0
            for key in keys:
                record = self._login_failures.get(key)
                if record and record.locked_until and record.locked_until > current:
                    remaining = math.ceil((record.locked_until - current).total_seconds())
                    max_retry = max(max_retry, remaining)

            if max_retry > 0:
                raise AppError(
                    status_code=429,
                    code="rate_limited",
                    message=(
                        f"Too many failed sign-in attempts. Please wait {max_retry} seconds "
                        f"before trying again."
                    ),
                    headers={"Retry-After": str(max_retry)},
                )

    def record_login_failure(
        self,
        *,
        ip: str,
        email: str,
        threshold: int = 5,
        window_seconds: int = 900,
        now: datetime | None = None,
    ) -> int | None:
        """Track failed login for both IP and email; trigger stepped backoff lockout."""
        current = now or datetime.now(UTC)
        cutoff = current - timedelta(seconds=window_seconds)
        keys = (f"ip:{ip}", f"email:{email.strip().lower()}")
        lock_durations = (60, 300, 900)
        locked_seconds: int | None = None

        with self._lock:
            for key in keys:
                record = self._login_failures.setdefault(key, _FailureRecord(failures=deque()))
                while record.failures and record.failures[0] <= cutoff:
                    record.failures.popleft()
                record.failures.append(current)

                if len(record.failures) >= threshold:
                    idx = min(record.consecutive_lockouts, len(lock_durations) - 1)
                    duration = lock_durations[idx]
                    record.consecutive_lockouts += 1
                    record.locked_until = current + timedelta(seconds=duration)
                    record.failures.clear()
                    locked_seconds = max(locked_seconds or 0, duration)

        return locked_seconds

    def clear_login_failures(self, *, ip: str, email: str) -> None:
        """Clear accumulated login failure counts after a valid login."""
        with self._lock:
            self._login_failures.pop(f"ip:{ip}", None)
            self._login_failures.pop(f"email:{email.strip().lower()}", None)


auth_rate_limiter = AuthRateLimiter()
