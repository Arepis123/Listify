"""Listify receipt OCR service (runs on Hugging Face Spaces, Docker SDK).

POST /scan   {"image_url": "<signed Supabase Storage URL>"}
             Authorization: Bearer <OCR_API_KEY>
GET  /health wake-up / readiness probe (free Spaces sleep when idle)
"""
from __future__ import annotations

import io
import os
import secrets
import time
from urllib.parse import urlparse

import httpx
import numpy as np
from fastapi import Depends, FastAPI, Header, HTTPException
from PIL import Image, ImageOps
from pydantic import BaseModel
from rapidocr_onnxruntime import RapidOCR

from receipt_parser import parse_boxes

API_KEY = os.environ.get("OCR_API_KEY", "")
# Only fetch images from your Supabase project, e.g. "abcd1234.supabase.co"
ALLOWED_IMAGE_HOST = os.environ.get("ALLOWED_IMAGE_HOST", "")
MAX_BYTES = 8 * 1024 * 1024
MAX_SIDE = 2560

app = FastAPI(title="Listify OCR")
REC_MODEL = os.path.join(os.path.dirname(os.path.abspath(__file__)), "models", "en_PP-OCRv3_rec_infer.onnx")
# Loaded once per container. Falls back to the bundled Chinese/English model locally.
engine = RapidOCR(rec_model_path=REC_MODEL) if os.path.exists(REC_MODEL) else RapidOCR()


def require_key(authorization: str = Header(default="")) -> None:
    if not API_KEY:
        raise HTTPException(500, "OCR_API_KEY is not configured")
    token = authorization.removeprefix("Bearer ").strip()
    if not secrets.compare_digest(token, API_KEY):
        raise HTTPException(401, "invalid api key")


class ScanRequest(BaseModel):
    image_url: str


@app.get("/health")
def health() -> dict:
    return {"ok": True}


def _load_image(data: bytes) -> np.ndarray:
    try:
        img = Image.open(io.BytesIO(data))
        img = ImageOps.exif_transpose(img).convert("RGB")
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(400, f"not a valid image: {exc}") from exc
    if max(img.size) > MAX_SIDE:
        img.thumbnail((MAX_SIDE, MAX_SIDE))
    # RapidOCR (OpenCV) expects BGR
    return np.asarray(img)[:, :, ::-1].copy()


@app.post("/scan", dependencies=[Depends(require_key)])
def scan(req: ScanRequest) -> dict:
    url = urlparse(req.image_url)
    if url.scheme != "https" or (ALLOWED_IMAGE_HOST and url.hostname != ALLOWED_IMAGE_HOST):
        raise HTTPException(400, "image_url host not allowed")

    t0 = time.time()
    with httpx.Client(timeout=20, follow_redirects=False) as client:
        resp = client.get(req.image_url)
    if resp.status_code != 200:
        raise HTTPException(400, f"could not download image ({resp.status_code})")
    if len(resp.content) > MAX_BYTES:
        raise HTTPException(413, "image too large")

    image = _load_image(resp.content)
    result, _elapse = engine(image)
    boxes = [(b[0], b[1], float(b[2])) for b in (result or [])]
    parsed = parse_boxes(boxes)

    out = parsed.to_dict()
    out["elapsed_ms"] = int((time.time() - t0) * 1000)
    return out
