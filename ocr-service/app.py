"""Listify receipt OCR service (Docker; deployed on Render's free plan).

POST /jobs   {"receipt_id", "image_url", "callback_url", "image_urls"?}   Authorization: Bearer <OCR_API_KEY>
             image_urls: a long receipt photographed in parts, top to bottom (image_url = the first).
             Queues a receipt and answers 202 at once. When it has been read, the result is
             POSTed to callback_url (same bearer key). Free hosting has very little CPU, so a
             receipt can take minutes — the web app treats this as background work.
POST /scan   {"image_url"}  Synchronous read, for local testing.
GET  /health wake-up / readiness probe (free instances sleep when idle)
"""
from __future__ import annotations

import io
import logging
import os
import queue
import secrets
import threading
import time
from urllib.parse import urlparse

import httpx
import numpy as np
from fastapi import Depends, FastAPI, Header, HTTPException
from PIL import Image, ImageOps
from pydantic import BaseModel
from rapidocr_onnxruntime import RapidOCR

from receipt_parser import UNREADABLE, ParsedReceipt, group_rows, parse_boxes, parse_parts

log = logging.getLogger("listify-ocr")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
# httpx logs full URLs at INFO, which would put signed photo links in the logs
logging.getLogger("httpx").setLevel(logging.WARNING)

API_KEY = os.environ.get("OCR_API_KEY", "")
# Only fetch images from these hosts (comma-separated): where receipt photos are stored, e.g.
# "<account>.r2.cloudflarestorage.com,abcd1234.supabase.co" (R2, plus Supabase for older photos)
ALLOWED_IMAGE_HOST = os.environ.get("ALLOWED_IMAGE_HOST", "")
# Only send results to the Listify web app, e.g. "listify.vercel.app"
ALLOWED_CALLBACK_HOST = os.environ.get("ALLOWED_CALLBACK_HOST", "")
# Local development only: local Supabase / Next dev server use plain http
ALLOW_HTTP = os.environ.get("ALLOW_HTTP") == "1"
# CPU threads for the OCR engine. Set to 1 on small shared CPUs (e.g. Render free, 0.1 CPU):
# the default (one per host core) thrashes when the container only gets a slice of one CPU.
THREADS = int(os.environ.get("OCR_THREADS", "-1"))
# Render sets this; used to keep the instance awake while receipts are being read
SELF_URL = os.environ.get("RENDER_EXTERNAL_URL", "")
KEEPALIVE_EVERY = 240  # s; Render free sleeps after 15 min without incoming requests

MAX_BYTES = 8 * 1024 * 1024
MAX_SIDE = 3200  # cap on the decoded photo
# Sizes (long side, px) to read the photo at. The text detector does best on receipts around
# 1280px; bigger often *loses* rows (tall thermal-printer digits merge). The first size whose
# items add up to the printed total wins; otherwise the closest attempt is kept.
SCAN_SIDES = (1280, 1024, 1600, 2048)
TOTAL_TOLERANCE = 0.10  # rounding adjustments (e.g. -0.01) are normal

app = FastAPI(title="Listify OCR")
REC_MODEL = os.path.join(os.path.dirname(os.path.abspath(__file__)), "models", "en_PP-OCRv3_rec_infer.onnx")
_engine_opts = dict(intra_op_num_threads=THREADS, inter_op_num_threads=THREADS)
# Loaded once per container. Falls back to the bundled Chinese/English model locally.
engine = (RapidOCR(rec_model_path=REC_MODEL, **_engine_opts) if os.path.exists(REC_MODEL)
          else RapidOCR(**_engine_opts))


def require_key(authorization: str = Header(default="")) -> None:
    if not API_KEY:
        raise HTTPException(500, "OCR_API_KEY is not configured")
    token = authorization.removeprefix("Bearer ").strip()
    if not secrets.compare_digest(token, API_KEY):
        raise HTTPException(401, "invalid api key")


def _check_url(url: str, allowed_host: str, what: str) -> None:
    u = urlparse(url)
    schemes = ("https", "http") if ALLOW_HTTP else ("https",)
    allowed = {h.strip().lower() for h in allowed_host.split(",") if h.strip()}
    if u.scheme not in schemes or (allowed and (u.hostname or "").lower() not in allowed):
        raise HTTPException(400, f"{what} host not allowed")


MAX_PARTS = 4  # photos of one long receipt


class ScanRequest(BaseModel):
    image_url: str
    image_urls: list[str] = []


class JobRequest(BaseModel):
    receipt_id: str
    image_url: str
    callback_url: str
    # a long receipt in parts, top to bottom (older web apps send only image_url)
    image_urls: list[str] = []

    def urls(self) -> list[str]:
        return (self.image_urls or [self.image_url])[:MAX_PARTS]


# ---------------------------------------------------------------- reading

class OcrError(Exception):
    """A problem with the photo itself (reported back to the user)."""


def _load_image(data: bytes) -> Image.Image:
    try:
        img = Image.open(io.BytesIO(data))
        img = ImageOps.exif_transpose(img).convert("RGB")
    except Exception as exc:  # noqa: BLE001
        raise OcrError(f"not a valid image: {exc}") from exc
    if max(img.size) > MAX_SIDE:
        img.thumbnail((MAX_SIDE, MAX_SIDE))
    return img


def _read_at(img: Image.Image, side: int) -> ParsedReceipt:
    scaled = img.copy()
    if max(scaled.size) > side:
        scaled.thumbnail((side, side))
    # RapidOCR (OpenCV) expects BGR
    result, _elapse = engine(np.asarray(scaled)[:, :, ::-1].copy())
    return parse_boxes([(b[0], b[1], float(b[2])) for b in (result or [])])


def _gap(p: ParsedReceipt) -> float:
    """How far the item lines are from the printed total (inf when there is no total)."""
    if p.total is None:
        return float("inf")
    return abs(p.total - sum(l.line_total for l in p.lines))


def _unnamed(p: ParsedReceipt) -> list:
    return [l for l in p.lines if l.raw_name == UNREADABLE]


def read_receipt(img: Image.Image) -> tuple[ParsedReceipt, int]:
    """Read the photo at each size until the items add up to the printed total (and every
    line has a name); otherwise keep the closest reading. Names OCR missed at the chosen size
    are borrowed from another size that read the same line. Returns (parsed, side used)."""
    attempts: list[tuple[ParsedReceipt, int]] = []
    for side in SCAN_SIDES:
        if attempts and side > max(img.size):
            continue  # upscaling a small photo adds nothing
        parsed = _read_at(img, side)
        attempts.append((parsed, side))
        if parsed.lines and _gap(parsed) <= TOTAL_TOLERANCE and not _unnamed(parsed):
            break
    best, side = min(attempts, key=lambda a: (_gap(a[0]), len(_unnamed(a[0])), -len(a[0].lines)))
    for line in _unnamed(best):
        for other, _ in attempts:
            match = next((o for o in other.lines if o.raw_name != UNREADABLE
                          and abs(o.line_total - line.line_total) < 0.011
                          and abs(o.quantity - line.quantity) < 0.001), None)
            if match:
                line.raw_name = match.raw_name
                break
    return best, side


def _download(image_url: str) -> bytes:
    with httpx.Client(timeout=30, follow_redirects=False) as client:
        resp = client.get(image_url)
    if resp.status_code != 200:
        raise OcrError(f"could not download image ({resp.status_code})")
    if len(resp.content) > MAX_BYTES:
        raise OcrError("image too large")
    return resp.content


def _rows_at(img: Image.Image, side: int) -> list[str]:
    scaled = img.copy()
    scaled.thumbnail((side, side))
    result, _elapse = engine(np.asarray(scaled)[:, :, ::-1].copy())  # RapidOCR expects BGR
    return group_rows([(b[0], b[1], float(b[2])) for b in (result or [])])


def read_parts(imgs: list[Image.Image]) -> tuple[ParsedReceipt, int]:
    """A long receipt in several photos: each is read to lines, the lines are joined (overlap
    kept once) and read as one receipt; photos of two receipts are read apart and added up. Tries two sizes at most: on a free server every size
    costs one pass per photo."""
    best: tuple[ParsedReceipt, int] | None = None
    for side in SCAN_SIDES[:2]:
        parsed = parse_parts([_rows_at(img, side) for img in imgs])
        if best is None or (_gap(parsed), -len(parsed.lines)) < (_gap(best[0]), -len(best[0].lines)):
            best = (parsed, side)
        if parsed.lines and _gap(parsed) <= TOTAL_TOLERANCE:
            break
    return best  # type: ignore[return-value]


def process(image_urls: list[str]) -> dict:
    t0 = time.time()
    if len(image_urls) == 1:
        parsed, side = read_receipt(_load_image(_download(image_urls[0])))
    else:
        parsed, side = read_parts([_load_image(_download(u)) for u in image_urls])
    out = parsed.to_dict()
    out["scan_side"] = side
    out["elapsed_ms"] = int((time.time() - t0) * 1000)
    return out


# ---------------------------------------------------------------- background jobs

jobs: "queue.Queue[JobRequest]" = queue.Queue()
busy = threading.Event()  # set while a receipt is being read


def _send_result(job: JobRequest, body: dict) -> None:
    for attempt in range(5):
        try:
            with httpx.Client(timeout=60, follow_redirects=False) as client:
                r = client.post(job.callback_url, json=body, headers={"authorization": f"Bearer {API_KEY}"})
            if r.status_code < 500:
                log.info("receipt %s: result delivered (%s)", job.receipt_id, r.status_code)
                return
            log.warning("receipt %s: callback %s, retrying", job.receipt_id, r.status_code)
        except httpx.HTTPError as exc:
            log.warning("receipt %s: callback failed (%s), retrying", job.receipt_id, exc)
        time.sleep(10 * (attempt + 1))
    log.error("receipt %s: could not deliver result", job.receipt_id)


def _worker() -> None:
    while True:
        job = jobs.get()
        busy.set()
        log.info("receipt %s: reading (%d more waiting)", job.receipt_id, jobs.qsize())
        try:
            body = {"receipt_id": job.receipt_id, "ok": True, "result": process(job.urls())}
        except OcrError as exc:
            body = {"receipt_id": job.receipt_id, "ok": False, "error": str(exc)}
        except Exception as exc:  # noqa: BLE001 — never let one bad photo stop the queue
            log.exception("receipt %s: failed", job.receipt_id)
            body = {"receipt_id": job.receipt_id, "ok": False, "error": f"OCR failed: {exc}"}
        _send_result(job, body)
        busy.clear()
        jobs.task_done()


def _keepalive() -> None:
    """Free instances sleep after 15 min with no incoming request — even mid-job. While there
    is work, call our own public URL every few minutes so that never happens."""
    while True:
        time.sleep(KEEPALIVE_EVERY)
        if SELF_URL and (busy.is_set() or not jobs.empty()):
            try:
                httpx.get(f"{SELF_URL}/health", timeout=30)
            except httpx.HTTPError:
                pass


threading.Thread(target=_worker, daemon=True, name="ocr-worker").start()
threading.Thread(target=_keepalive, daemon=True, name="keepalive").start()


# ---------------------------------------------------------------- routes

@app.get("/health")
def health() -> dict:
    return {"ok": True, "waiting": jobs.qsize(), "busy": busy.is_set()}


@app.post("/jobs", status_code=202, dependencies=[Depends(require_key)])
def enqueue(job: JobRequest) -> dict:
    for u in [job.image_url, *job.urls()]:
        _check_url(u, ALLOWED_IMAGE_HOST, "image_url")
    _check_url(job.callback_url, ALLOWED_CALLBACK_HOST, "callback_url")
    ahead = jobs.qsize() + (1 if busy.is_set() else 0)
    jobs.put(job)
    log.info("receipt %s: queued (%d ahead)", job.receipt_id, ahead)
    return {"queued": True, "ahead": ahead}


@app.post("/scan", dependencies=[Depends(require_key)])
def scan(req: ScanRequest) -> dict:
    urls = (req.image_urls or [req.image_url])[:MAX_PARTS]
    for u in urls:
        _check_url(u, ALLOWED_IMAGE_HOST, "image_url")
    try:
        return process(urls)
    except OcrError as exc:
        raise HTTPException(400, str(exc)) from exc
