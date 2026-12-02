# Listify receipt OCR

FastAPI + [RapidOCR](https://github.com/RapidAI/RapidOCR) (PaddleOCR models on ONNX Runtime).
Called by the Listify Next.js app; not meant for direct use. Hosted on Render's free plan
(see `../render.yaml`) — about 0.1 CPU, so a receipt takes ~1 minute and is processed in the
background.

## Endpoints

All but `/health` need `Authorization: Bearer $OCR_API_KEY`.

- `GET /health` – wake-up probe; also reports how many receipts are waiting
- `POST /jobs` – `{"receipt_id", "image_url", "callback_url"}`. Answers `202` immediately;
  receipts are read one at a time and the result is POSTed to `callback_url` (same bearer key).
  While busy, the service pings its own public URL so the free instance doesn't fall asleep.
- `POST /scan` – `{"image_url"}`, synchronous; handy for local testing.

## Environment

| Name | Example |
| --- | --- |
| `OCR_API_KEY` (secret) | long random string, same as `OCR_API_KEY` in Vercel |
| `OCR_THREADS` | `1` on small shared CPUs (Render free); default uses every core |
| `ALLOWED_IMAGE_HOST` | `abcd1234.supabase.co` — only download photos from here |
| `ALLOWED_CALLBACK_HOST` | `listify.vercel.app` — only send results here |
| `ALLOW_HTTP` | `1` for local development only |

## Local run

```bash
docker build -t listify-ocr .
docker run -p 7860:7860 -e OCR_API_KEY=dev listify-ocr
python test_parser.py   # parser unit tests, no OCR needed
```
