---
title: Listify OCR
emoji: 🧾
colorFrom: green
colorTo: gray
sdk: docker
app_port: 7860
pinned: false
---

# Listify receipt OCR

FastAPI + [RapidOCR](https://github.com/RapidAI/RapidOCR) (PaddleOCR models on ONNX Runtime).
Called by the Listify Next.js app; not meant for direct use.

## Endpoints

- `GET /health` – wake-up probe
- `POST /scan` – body `{"image_url": "https://<project>.supabase.co/storage/v1/object/sign/..."}`,
  header `Authorization: Bearer $OCR_API_KEY`. Returns store, date, total and item lines.

## Space secrets / variables

| Name | Example |
| --- | --- |
| `OCR_API_KEY` (secret) | long random string, same as `OCR_API_KEY` in Vercel |
| `ALLOWED_IMAGE_HOST` (variable) | `abcd1234.supabase.co` |

## Local run

```bash
docker build -t listify-ocr .
docker run -p 7860:7860 -e OCR_API_KEY=dev listify-ocr
python test_parser.py   # parser unit tests, no OCR needed
```
