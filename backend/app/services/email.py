from __future__ import annotations

import base64
import hashlib
import hmac
import html
import logging
import smtplib
import time
import uuid
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from email.message import EmailMessage as MimeEmailMessage

from app.core.config import Settings

logger = logging.getLogger("app.email")

# Dedicated bounded worker pool for non-blocking outbound email delivery.
_EMAIL_EXECUTOR = ThreadPoolExecutor(max_workers=2, thread_name_prefix="cc-email")


@dataclass(frozen=True)
class EmailPayload:
    """Structured outbound transactional email payload."""

    to_email: str
    subject: str
    text_body: str
    html_body: str
    action_url: str | None = None
    unsubscribe_url: str | None = None


def generate_unsubscribe_token(
    *,
    user_id: uuid.UUID,
    event_type: str,
    settings: Settings,
) -> str:
    """Create a tamper-evident HMAC-SHA256 unsubscribe token for one non-security event type."""
    raw = f"{user_id}:{event_type}".encode()
    encoded = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    sig = hmac.new(
        settings.jwt_secret_key.encode("utf-8"),
        encoded.encode("ascii"),
        hashlib.sha256,
    ).digest()
    sig_b64 = base64.urlsafe_b64encode(sig).decode("ascii").rstrip("=")
    return f"{encoded}.{sig_b64}"


def verify_unsubscribe_token(
    token: str,
    settings: Settings,
) -> tuple[uuid.UUID, str] | None:
    """Verify HMAC signature and decode (user_id, event_type), returning None if invalid."""
    parts = token.split(".", 1)
    if len(parts) != 2:
        return None
    encoded, provided_sig = parts
    expected_sig = hmac.new(
        settings.jwt_secret_key.encode("utf-8"),
        encoded.encode("ascii"),
        hashlib.sha256,
    ).digest()
    expected_b64 = base64.urlsafe_b64encode(expected_sig).decode("ascii").rstrip("=")
    if not hmac.compare_digest(provided_sig, expected_b64):
        return None

    padded = encoded + "=" * (-len(encoded) % 4)
    try:
        decoded = base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8")
        uid_str, event_type = decoded.split(":", 1)
        return uuid.UUID(uid_str), event_type
    except (ValueError, UnicodeDecodeError):
        return None


def render_branded_email(
    *,
    to_email: str,
    subject: str,
    headline: str,
    greeting_name: str,
    paragraphs: list[str],
    action_label: str | None = None,
    action_url: str | None = None,
    settings: Settings,
    unsubscribe_url: str | None = None,
    is_security: bool = False,
) -> EmailPayload:
    """Render a consistent CreatorConnect HTML email with plain-text fallback."""
    base = settings.frontend_public_url.rstrip("/")
    prefs_url = f"{base}/settings/notifications"

    safe_headline = html.escape(headline)
    safe_name = html.escape(greeting_name)
    html_paragraphs = "".join(
        f'<p style="margin:0 0 14px;color:#2c2f29;font-size:15px;line-height:1.55;">'
        f"{html.escape(p)}</p>"
        for p in paragraphs
    )

    cta_html = ""
    if action_label and action_url:
        safe_url = html.escape(action_url, quote=True)
        safe_label = html.escape(action_label)
        cta_html = (
            '<div style="margin:24px 0;">'
            f'<a href="{safe_url}" '
            'style="display:inline-block;background:#c8f04d;color:#11130e;'
            "font-weight:600;font-size:14px;text-decoration:none;"
            'padding:12px 22px;border-radius:999px;">'
            f"{safe_label}</a></div>"
        )

    footer_links = (
        f'<a href="{html.escape(prefs_url, quote=True)}" '
        'style="color:#4b553f;text-decoration:underline;">Notification preferences</a>'
    )
    if unsubscribe_url and not is_security:
        footer_links += (
            " &nbsp;·&nbsp; "
            f'<a href="{html.escape(unsubscribe_url, quote=True)}" '
            'style="color:#4b553f;text-decoration:underline;">Unsubscribe from this alert</a>'
        )
    if is_security:
        footer_note = "This is a mandatory account security email."
    else:
        footer_note = "You received this email based on your CreatorConnect preferences."

    html_body = (
        '<!doctype html><html><body style="margin:0;padding:24px;background:#fafaf7;'
        'font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;">'
        '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" '
        'style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e3e5dc;'
        'border-radius:16px;overflow:hidden;">'
        '<tr><td style="padding:20px 28px;border-bottom:1px solid #eceee7;">'
        '<span style="font-size:15px;font-weight:700;color:#11130e;letter-spacing:-0.02em;">'
        "● CreatorConnect</span></td></tr>"
        '<tr><td style="padding:28px;">'
        f'<h1 style="margin:0 0 16px;font-size:21px;line-height:1.3;color:#11130e;">'
        f"{safe_headline}</h1>"
        f'<p style="margin:0 0 14px;color:#2c2f29;font-size:15px;">Hi {safe_name},</p>'
        f"{html_paragraphs}{cta_html}</td></tr>"
        '<tr><td style="padding:18px 28px;background:#f4f5ef;border-top:1px solid #eceee7;'
        'font-size:12px;color:#5c6157;line-height:1.5;">'
        f"{footer_note}<br/>{footer_links}</td></tr></table></body></html>"
    )

    text_lines = [f"CreatorConnect — {headline}", "", f"Hi {greeting_name},", ""]
    for p in paragraphs:
        text_lines.append(p)
        text_lines.append("")
    if action_label and action_url:
        text_lines.append(f"{action_label}: {action_url}")
        text_lines.append("")
    text_lines.append(footer_note)
    text_lines.append(f"Manage preferences: {prefs_url}")
    if unsubscribe_url and not is_security:
        text_lines.append(f"Unsubscribe from this alert: {unsubscribe_url}")

    return EmailPayload(
        to_email=to_email,
        subject=subject,
        text_body="\n".join(text_lines),
        html_body=html_body,
        action_url=action_url,
        unsubscribe_url=unsubscribe_url if not is_security else None,
    )


def send_email(payload: EmailPayload, settings: Settings) -> None:
    """Deliver email via SMTP (e.g. Mailpit locally) or structured console output."""
    provider = settings.email_provider

    if provider == "smtp":
        msg = MimeEmailMessage()
        msg["From"] = settings.email_from
        msg["To"] = payload.to_email
        msg["Subject"] = payload.subject
        msg.set_content(payload.text_body)
        msg.add_alternative(payload.html_body, subtype="html")
        if payload.unsubscribe_url:
            msg["List-Unsubscribe"] = f"<{payload.unsubscribe_url}>"

        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as client:
            if settings.smtp_user and settings.smtp_password:
                client.starttls()
                client.login(settings.smtp_user, settings.smtp_password)
            client.send_message(msg)
        logger.info(
            "Transactional email sent via SMTP",
            extra={
                "extra_fields": {
                    "to": payload.to_email,
                    "subject": payload.subject,
                    "smtp_host": settings.smtp_host,
                    "smtp_port": settings.smtp_port,
                }
            },
        )
        return

    if provider in {"resend", "sendgrid"} and not settings.email_api_key:
        logger.warning(
            "Email provider missing API key; falling back to console log",
            extra={"extra_fields": {"provider": provider, "to": payload.to_email}},
        )

    logger.info(
        "Transactional email rendered (console provider)",
        extra={
            "extra_fields": {
                "provider": provider,
                "to": payload.to_email,
                "subject": payload.subject,
                "action_url": payload.action_url,
                "has_unsubscribe": payload.unsubscribe_url is not None,
            }
        },
    )


def send_email_with_retry(
    payload: EmailPayload,
    settings: Settings,
    *,
    sender: Callable[[EmailPayload, Settings], None] = send_email,
    max_attempts: int = 3,
    base_backoff_seconds: float = 0.25,
    sleep_fn: Callable[[float], None] = time.sleep,
) -> bool:
    """Attempt email delivery with exponential backoff; logs and returns False on exhaustion."""
    for attempt in range(1, max_attempts + 1):
        try:
            sender(payload, settings)
            return True
        except Exception:
            if attempt >= max_attempts:
                logger.error(
                    "email_delivery_failed",
                    extra={
                        "extra_fields": {
                            "to": payload.to_email,
                            "subject": payload.subject,
                            "attempts": attempt,
                        }
                    },
                    exc_info=True,
                )
                return False
            delay = base_backoff_seconds * (2 ** (attempt - 1))
            logger.warning(
                "email_delivery_retry",
                extra={
                    "extra_fields": {
                        "to": payload.to_email,
                        "subject": payload.subject,
                        "attempt": attempt,
                        "backoff_seconds": delay,
                    }
                },
            )
            sleep_fn(delay)
    return False


def enqueue_email_delivery(payload: EmailPayload, settings: Settings) -> None:
    """Schedule email delivery off the request path so failures never block HTTP responses."""
    if settings.environment == "test":
        send_email_with_retry(payload, settings)
        return
    _EMAIL_EXECUTOR.submit(send_email_with_retry, payload, settings)


def send_verification_email(
    *,
    to_email: str,
    full_name: str,
    token: str,
    settings: Settings,
) -> None:
    """Send account email verification link (24h expiry)."""
    base = settings.frontend_public_url.rstrip("/")
    verify_url = f"{base}/verify-email?token={token}"
    payload = render_branded_email(
        to_email=to_email,
        subject="Verify your CreatorConnect email address",
        headline="Confirm your email address",
        greeting_name=full_name,
        paragraphs=[
            "Confirm your email address to apply to projects and publish listings.",
            "This link expires in 24 hours.",
        ],
        action_label="Verify my email address",
        action_url=verify_url,
        settings=settings,
        is_security=True,
    )
    enqueue_email_delivery(payload, settings)


def send_email_change_verification(
    *,
    new_email: str,
    full_name: str,
    token: str,
    settings: Settings,
) -> None:
    """Send email verification link to confirm a pending email change."""
    base = settings.frontend_public_url.rstrip("/")
    verify_url = f"{base}/verify-email?token={token}"
    payload = render_branded_email(
        to_email=new_email,
        subject="Confirm your new CreatorConnect email address",
        headline="Confirm your email change",
        greeting_name=full_name,
        paragraphs=[
            f"Confirm switching your CreatorConnect login email to {new_email}.",
            "If you did not request this change, you can ignore this message.",
        ],
        action_label="Confirm new email address",
        action_url=verify_url,
        settings=settings,
        is_security=True,
    )
    enqueue_email_delivery(payload, settings)


def send_password_reset_email(
    *,
    to_email: str,
    full_name: str,
    token: str,
    settings: Settings,
) -> None:
    """Send single-use password reset link (1h expiry)."""
    base = settings.frontend_public_url.rstrip("/")
    reset_url = f"{base}/reset-password?token={token}"
    payload = render_branded_email(
        to_email=to_email,
        subject="Reset your CreatorConnect password",
        headline="Reset your password",
        greeting_name=full_name,
        paragraphs=[
            "Use the single-use button below within 1 hour to choose a new password.",
            "If you did not request a password reset, you can safely ignore this message.",
        ],
        action_label="Reset password",
        action_url=reset_url,
        settings=settings,
        is_security=True,
    )
    enqueue_email_delivery(payload, settings)


def send_security_alert_email(
    *,
    to_email: str,
    full_name: str,
    event_summary: str,
    settings: Settings,
) -> None:
    """Send mandatory security notification after password changes, resets, or new logins."""
    base = settings.frontend_public_url.rstrip("/")
    payload = render_branded_email(
        to_email=to_email,
        subject="CreatorConnect security alert",
        headline="Security activity on your account",
        greeting_name=full_name,
        paragraphs=[
            event_summary,
            "If this was not you, reset your password immediately and review active sessions.",
        ],
        action_label="Review security settings",
        action_url=f"{base}/settings/security",
        settings=settings,
        is_security=True,
    )
    enqueue_email_delivery(payload, settings)


def send_project_invitation_email(
    *,
    to_email: str,
    invitee_name: str,
    inviter_name: str,
    project_title: str,
    role_title: str,
    message: str | None,
    settings: Settings,
    unsubscribe_url: str | None = None,
) -> None:
    """Send direct collaborator invitation email linking to the invitations inbox."""
    base = settings.frontend_public_url.rstrip("/")
    invite_url = f"{base}/invitations"
    paragraphs = [
        f'{inviter_name} invited you to join "{project_title}" as {role_title}.',
    ]
    if message:
        paragraphs.append(f"Personal note: {message}")
    paragraphs.append("Review and respond within 14 days before this invitation expires.")
    payload = render_branded_email(
        to_email=to_email,
        subject=f'{inviter_name} invited you to join "{project_title}"',
        headline=f'You are invited to "{project_title}"',
        greeting_name=invitee_name,
        paragraphs=paragraphs,
        action_label="View invitation",
        action_url=invite_url,
        settings=settings,
        unsubscribe_url=unsubscribe_url,
    )
    enqueue_email_delivery(payload, settings)
