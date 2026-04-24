"""
main.py — KeyDetect FastAPI backend.
Security: CORS, file-type validation, size limit, rate limiting, temp-file cleanup.
"""

import os
import re
import uuid
import shutil
import logging
import asyncio
from pathlib import Path
from contextlib import asynccontextmanager
from concurrent.futures import ThreadPoolExecutor

from fastapi import FastAPI, File, UploadFile, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded
from dotenv import load_dotenv
import yt_dlp

from analyzer import analyze_audio

_thread_pool = ThreadPoolExecutor(max_workers=2)

# ── Config ───────────────────────────────────────────────────────────────────
load_dotenv()

MAX_FILE_SIZE_MB = int(os.getenv("MAX_FILE_SIZE_MB", "50"))
MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024
ALLOWED_ORIGINS = os.getenv(
    "ALLOWED_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173"
).split(",")
TEMP_DIR = Path(os.getenv("TEMP_DIR", "./temp_uploads"))

ALLOWED_EXTENSIONS = {".mp3", ".wav", ".flac", ".aac", ".ogg", ".m4a", ".aiff", ".wma"}
ALLOWED_MIME_PREFIXES = {"audio/"}

logging.basicConfig(level=logging.INFO, format="%(levelname)s | %(message)s")
logger = logging.getLogger("keydetect")

# ── Lifespan ─────────────────────────────────────────────────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    TEMP_DIR.mkdir(parents=True, exist_ok=True)
    logger.info(f"Temp upload dir ready: {TEMP_DIR.resolve()}")
    yield
    # Cleanup any leftover temp files on shutdown
    for f in TEMP_DIR.iterdir():
        try:
            f.unlink()
        except Exception:
            pass
    logger.info("Temp dir cleaned up.")

# ── Rate limiter ─────────────────────────────────────────────────────────────
limiter = Limiter(key_func=get_remote_address, default_limits=["30/minute"])

# ── App ──────────────────────────────────────────────────────────────────────
app = FastAPI(
    title="KeyDetect API",
    description="Detect musical key, BPM, and other audio properties.",
    version="1.0.0",
    docs_url="/docs",
    redoc_url=None,
    lifespan=lifespan,
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

# ── YouTube helpers ──────────────────────────────────────────────────────────
_YT_PATTERNS = [
    r'https?://(www\.)?youtube\.com/watch\?',
    r'https?://youtu\.be/',
    r'https?://(www\.)?youtube\.com/shorts/',
    r'https?://music\.youtube\.com/',
]

class UrlRequest(BaseModel):
    url: str


def _discover_ffmpeg_windows() -> str | None:
    candidates: list[Path] = []

    local_app_data = os.getenv("LOCALAPPDATA")
    if local_app_data:
        winget_root = Path(local_app_data) / "Microsoft" / "WinGet" / "Packages"
        if winget_root.exists():
            candidates.extend(winget_root.glob("Gyan.FFmpeg_*/*/bin/ffmpeg.exe"))
            candidates.extend(winget_root.glob("*FFmpeg*/*/bin/ffmpeg.exe"))

    user_profile = os.getenv("USERPROFILE")
    if user_profile:
        candidates.append(Path(user_profile) / "scoop" / "shims" / "ffmpeg.exe")

    candidates.append(Path("C:/ProgramData/chocolatey/bin/ffmpeg.exe"))

    existing = [p for p in candidates if p.exists()]
    if not existing:
        return None

    # Prefer the most recently updated install when multiple candidates exist.
    existing.sort(key=lambda p: p.stat().st_mtime, reverse=True)
    return str(existing[0])


def _resolve_ffmpeg() -> str | None:
    ffmpeg_path = shutil.which("ffmpeg")
    if ffmpeg_path:
        return ffmpeg_path

    if os.name != "nt":
        return None

    discovered = _discover_ffmpeg_windows()
    if not discovered:
        return None

    ffmpeg_bin = str(Path(discovered).parent)
    os.environ["PATH"] = f"{ffmpeg_bin}{os.pathsep}{os.environ.get('PATH', '')}"
    logger.info("FFmpeg discovered and added to PATH: %s", discovered)
    return discovered


def _require_ffmpeg_for_url_analysis() -> None:
    if _resolve_ffmpeg() is None:
        raise HTTPException(
            status_code=503,
            detail=(
                "FFmpeg is required for YouTube URL analysis but was not found in PATH. "
                "Install FFmpeg, ensure the 'ffmpeg' command is available, and restart the backend."
            ),
        )

def _is_youtube_url(url: str) -> bool:
    return any(re.match(p, url) for p in _YT_PATTERNS)

def _download_yt_audio(url: str, out_template: str) -> dict:
    """Blocking yt-dlp call — run in thread executor."""
    ydl_opts = {
        'format': 'bestaudio[ext=m4a]/bestaudio[ext=mp3]/bestaudio',
        'outtmpl': out_template,
        'quiet': True,
        'no_warnings': True,
        'noplaylist': True,
        'socket_timeout': 30,
    }
    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(url, download=True)
        return {
            'title': info.get('title', 'YouTube Audio'),
            'ext':   info.get('ext', 'm4a'),
            'duration': info.get('duration', 0),
        }

# ── Helpers ──────────────────────────────────────────────────────────────────
def _validate_file(file: UploadFile) -> None:
    """Raise HTTPException for invalid file type."""
    suffix = Path(file.filename or "").suffix.lower()
    content_type = (file.content_type or "").lower()

    if suffix not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=415,
            detail=f"Unsupported file type '{suffix}'. Allowed: {', '.join(sorted(ALLOWED_EXTENSIONS))}",
        )
    if not any(content_type.startswith(p) for p in ALLOWED_MIME_PREFIXES):
        # Some clients send application/octet-stream for audio — only reject clearly wrong types
        if content_type and not content_type.startswith("application/octet-stream"):
            raise HTTPException(
                status_code=415,
                detail=f"Invalid content type: {content_type}",
            )


# ── Routes ───────────────────────────────────────────────────────────────────
@app.get("/health", tags=["System"])
async def health_check():
    return {"status": "ok", "service": "KeyDetect API"}


@app.post("/analyze", tags=["Analysis"])
@limiter.limit("10/minute")
async def analyze_song(request: Request, file: UploadFile = File(...)):
    """
    Upload an audio file and receive full musical analysis.
    - Max size: 50 MB
    - Supported formats: MP3, WAV, FLAC, AAC, OGG, M4A, AIFF, WMA
    """
    _validate_file(file)

    # Read file into memory first to check size
    content = await file.read()
    if len(content) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"File too large. Maximum allowed size is {MAX_FILE_SIZE_MB} MB.",
        )

    # Save to temp file with unique name (prevents path traversal)
    suffix = Path(file.filename or "upload").suffix.lower()
    temp_path = TEMP_DIR / f"{uuid.uuid4().hex}{suffix}"

    try:
        temp_path.write_bytes(content)
        logger.info(f"Analyzing: {file.filename!r} ({len(content)/1024:.1f} KB)")

        result = analyze_audio(str(temp_path))
        logger.info(f"Done: key={result['key']} {result['scale']}, bpm={result['bpm']}")
        return JSONResponse(content={"success": True, "filename": file.filename, **result})

    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except Exception as exc:
        logger.exception("Unexpected error during analysis")
        raise HTTPException(status_code=500, detail="Analysis failed. Please try a different file.")
    finally:
        # Always delete the temp file
        if temp_path.exists():
            temp_path.unlink()


@app.post("/analyze-url", tags=["Analysis"])
@limiter.limit("5/minute")
async def analyze_from_url(request: Request, body: UrlRequest):
    """
    Provide a YouTube URL and receive full musical analysis of its audio.
    The audio is downloaded server-side — no file upload needed.
    """
    if not _is_youtube_url(body.url):
        raise HTTPException(status_code=400, detail="Only YouTube URLs are supported.")
    _require_ffmpeg_for_url_analysis()

    uid = uuid.uuid4().hex
    out_template = str(TEMP_DIR / f"{uid}.%(ext)s")
    temp_path: Path | None = None

    try:
        logger.info(f"Downloading YouTube audio: {body.url!r}")
        loop = asyncio.get_event_loop()
        info = await loop.run_in_executor(
            _thread_pool,
            lambda: _download_yt_audio(body.url, out_template),
        )

        temp_path = TEMP_DIR / f"{uid}.{info['ext']}"
        if not temp_path.exists():
            raise HTTPException(status_code=422, detail="Audio download produced no file.")

        logger.info(f"Analysing YouTube track: {info['title']!r}")
        result = analyze_audio(str(temp_path))
        logger.info(f"Done: key={result['key']} {result['scale']}, bpm={result['bpm']}")

        return JSONResponse(content={
            "success": True,
            "filename": info['title'],
            **result,
        })

    except HTTPException:
        raise
    except yt_dlp.utils.DownloadError as exc:
        detail = str(exc)
        if 'Sign in' in detail or 'age' in detail.lower():
            raise HTTPException(status_code=451, detail="This video is age-restricted or requires login.")
        if 'unavailable' in detail.lower() or 'private' in detail.lower():
            raise HTTPException(status_code=404, detail="Video not found or is private.")
        raise HTTPException(status_code=422, detail=f"Could not download audio: {detail[:200]}")
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except Exception as exc:
        logger.exception("Unexpected error during YouTube analysis")
        raise HTTPException(status_code=500, detail="Analysis failed. Please try a different video.")
    finally:
        if temp_path and temp_path.exists():
            temp_path.unlink()
