from __future__ import annotations

import io
import re
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Final

from PIL import Image, ImageOps, UnidentifiedImageError

from app.core.config import Settings
from app.core.errors import AppError

MAX_IMAGE_BYTES: Final[int] = 2 * 1024 * 1024  # 2 MB
AVATAR_SIZE_PX: Final[int] = 400
PORTFOLIO_MAX_DIM_PX: Final[int] = 1600
COVER_MAX_WIDTH_PX: Final[int] = 1600
COVER_MAX_HEIGHT_PX: Final[int] = 900
ALLOWED_IMAGE_CONTENT_TYPES: Final[frozenset[str]] = frozenset(
    {"image/jpeg", "image/jpg", "image/png", "image/webp"}
)
ALLOWED_PIL_FORMATS: Final[frozenset[str]] = frozenset({"JPEG", "PNG", "WEBP"})
MEDIA_FOLDER_PATTERN: Final[frozenset[str]] = frozenset({"avatars", "portfolio", "covers"})
SAFE_MEDIA_FILENAME_RE: Final[re.Pattern[str]] = re.compile(r"^[a-f0-9]{32}\.webp$")


@dataclass(frozen=True)
class StoredImage:
    """Result returned after validating, sanitizing, and saving an uploaded image."""

    relative_url: str
    width: int
    height: int
    content_type: str = "image/webp"


def _strip_exif_and_decode(raw_bytes: bytes, content_type: str | None) -> Image.Image:
    if not raw_bytes:
        raise AppError(status_code=422, code="invalid_image", message="Uploaded file is empty.")
    if len(raw_bytes) > MAX_IMAGE_BYTES:
        raise AppError(
            status_code=422,
            code="file_too_large",
            message="Image must be 2 MB or smaller.",
        )

    normalized_ct = (content_type or "").split(";", 1)[0].strip().lower()
    if normalized_ct and normalized_ct not in ALLOWED_IMAGE_CONTENT_TYPES:
        raise AppError(
            status_code=422,
            code="unsupported_image_type",
            message="Only JPG, PNG, and WebP images are supported.",
        )

    try:
        probe = Image.open(io.BytesIO(raw_bytes))
        fmt = (probe.format or "").upper()
        probe.verify()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise AppError(
            status_code=422,
            code="invalid_image",
            message="Uploaded file is not a valid JPG, PNG, or WebP image.",
        ) from exc

    if fmt not in ALLOWED_PIL_FORMATS:
        raise AppError(
            status_code=422,
            code="unsupported_image_type",
            message="Only JPG, PNG, and WebP images are supported.",
        )

    # Re-open cleanly after verify() and re-draw pixel buffer without EXIF metadata.
    with Image.open(io.BytesIO(raw_bytes)) as src:
        transposed = ImageOps.exif_transpose(src)
        mode = "RGBA" if transposed.mode in {"RGBA", "LA", "P"} else "RGB"
        converted = transposed.convert(mode)
        clean = Image.new(mode, converted.size)
        clean.putdata(list(converted.getdata()))
        return clean


def _center_or_region_square_crop(
    image: Image.Image,
    *,
    crop_x: float | None = None,
    crop_y: float | None = None,
    crop_size: float | None = None,
) -> Image.Image:
    width, height = image.size
    if width == 0 or height == 0:
        raise AppError(status_code=422, code="invalid_image", message="Image dimensions invalid.")

    if crop_size is not None and 0.1 <= crop_size <= 1.0:
        min_dim = min(width, height)
        side = max(1, int(min_dim * crop_size))
        cx = 0.5 if crop_x is None else min(max(crop_x, 0.0), 1.0)
        cy = 0.5 if crop_y is None else min(max(crop_y, 0.0), 1.0)
        left = min(max(0, int(cx * (width - side))), max(0, width - side))
        top = min(max(0, int(cy * (height - side))), max(0, height - side))
        return image.crop((left, top, left + side, top + side))

    side = min(width, height)
    left = (width - side) // 2
    top = (height - side) // 2
    return image.crop((left, top, left + side, top + side))


def _save_clean_webp(image: Image.Image, *, folder: str, settings: Settings) -> StoredImage:
    root = Path(settings.media_storage_dir).resolve()
    target_dir = root / folder
    target_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid.uuid4().hex}.webp"
    dest = target_dir / filename

    out = io.BytesIO()
    image.save(out, format="WEBP", quality=88, method=4)
    dest.write_bytes(out.getvalue())

    api_prefix = settings.api_v1_prefix.rstrip("/")
    return StoredImage(
        relative_url=f"{api_prefix}/media/{folder}/{filename}",
        width=image.width,
        height=image.height,
    )


def process_and_store_avatar(
    raw_bytes: bytes,
    *,
    content_type: str | None,
    settings: Settings,
    crop_x: float | None = None,
    crop_y: float | None = None,
    crop_size: float | None = None,
) -> StoredImage:
    """Validate avatar image, crop square, resize to 400x400, strip EXIF, and persist."""
    clean = _strip_exif_and_decode(raw_bytes, content_type)
    squared = _center_or_region_square_crop(
        clean, crop_x=crop_x, crop_y=crop_y, crop_size=crop_size
    )
    resized = squared.resize((AVATAR_SIZE_PX, AVATAR_SIZE_PX), Image.Resampling.LANCZOS)
    return _save_clean_webp(resized, folder="avatars", settings=settings)


def process_and_store_portfolio_image(
    raw_bytes: bytes,
    *,
    content_type: str | None,
    settings: Settings,
) -> StoredImage:
    """Validate portfolio image, resize within bounds, strip EXIF, and persist."""
    clean = _strip_exif_and_decode(raw_bytes, content_type)
    if clean.width > PORTFOLIO_MAX_DIM_PX or clean.height > PORTFOLIO_MAX_DIM_PX:
        clean.thumbnail((PORTFOLIO_MAX_DIM_PX, PORTFOLIO_MAX_DIM_PX), Image.Resampling.LANCZOS)
    return _save_clean_webp(clean, folder="portfolio", settings=settings)


def process_and_store_cover_image(
    raw_bytes: bytes,
    *,
    content_type: str | None,
    settings: Settings,
) -> StoredImage:
    """Validate project cover image, resize within widescreen bounds, strip EXIF, persist."""
    clean = _strip_exif_and_decode(raw_bytes, content_type)
    if clean.width > COVER_MAX_WIDTH_PX or clean.height > COVER_MAX_HEIGHT_PX:
        clean.thumbnail((COVER_MAX_WIDTH_PX, COVER_MAX_HEIGHT_PX), Image.Resampling.LANCZOS)
    return _save_clean_webp(clean, folder="covers", settings=settings)


def resolve_media_file(
    folder: str,
    filename: str,
    settings: Settings,
) -> tuple[Path, str]:
    """Safely resolve a stored media file under ``media_storage_dir``."""
    if folder not in MEDIA_FOLDER_PATTERN or not SAFE_MEDIA_FILENAME_RE.match(filename):
        raise AppError(status_code=404, code="not_found", message="Media asset not found.")

    root = Path(settings.media_storage_dir).resolve()
    candidate = (root / folder / filename).resolve()
    if root not in candidate.parents or not candidate.is_file():
        raise AppError(status_code=404, code="not_found", message="Media asset not found.")
    return candidate, "image/webp"


def delete_media_by_url(url: str | None, settings: Settings) -> None:
    """Best-effort cleanup of a locally stored media URL when replaced or removed."""
    if not url:
        return
    api_prefix = f"{settings.api_v1_prefix.rstrip('/')}/media/"
    if not url.startswith(api_prefix):
        return
    tail = url[len(api_prefix) :]
    parts = tail.split("/", 1)
    if len(parts) != 2:
        return
    folder, filename = parts
    if folder not in MEDIA_FOLDER_PATTERN or not SAFE_MEDIA_FILENAME_RE.match(filename):
        return
    root = Path(settings.media_storage_dir).resolve()
    candidate = (root / folder / filename).resolve()
    if root in candidate.parents and candidate.is_file():
        candidate.unlink(missing_ok=True)
