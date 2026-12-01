# Listify

Shared grocery lists for a household. Plan at home, tick items in the aisle, then
photograph the receipt — items and prices are read automatically and saved.

```
web/          Next.js 16 + daisyUI app        → Vercel (free)
ocr-service/  Python FastAPI + RapidOCR       → Hugging Face Spaces (free, Docker)
supabase/     Postgres schema, RLS, storage   → Supabase (free)
```

## How it fits together

1. Lists and ticks live in Supabase. Ticks sync live between phones (Supabase Realtime).
2. After shopping, the phone shrinks the receipt photo to ~200 KB and uploads it to a
   private Supabase Storage bucket.
3. `web/src/app/api/receipts/[id]/scan` sends a short-lived signed URL to the OCR service.
4. The OCR service rebuilds receipt lines from text boxes and parses name / qty / price / total
   (tuned for Malaysian receipts: RM, SST, rounding, English & Malay).
5. The web app auto-matches receipt lines to list items (abbreviations like `FULL CRM`,
   Malay ↔ English like `TELUR` → Eggs, and aliases it learns from past receipts).
6. You review, fix anything, and confirm. Prices land on the list and in Price history.

Why the OCR is not on Vercel: Python OCR libraries exceed Vercel's 250 MB function limit.

## Setup

### 1. Supabase
1. Create a project at supabase.com.
2. SQL Editor → paste and run `supabase/migrations/20261201000000_init.sql`.
3. Authentication → Sign In / Providers → Email: either keep "Confirm email" on (free tier
   sends only a few emails per hour) or turn it off for a family-only app.
4. Project Settings → API: copy the Project URL and the publishable (or anon) key.

### 2. OCR service on Hugging Face Spaces
1. Create a Space → SDK **Docker** → blank. Free CPU hardware is fine.
2. Space → Settings → Variables and secrets:
   - Secret `OCR_API_KEY` = output of `openssl rand -hex 32`
   - Variable `ALLOWED_IMAGE_HOST` = `<your-project-ref>.supabase.co`
3. Push the contents of `ocr-service/` to the Space repo:
   ```bash
   git clone https://huggingface.co/spaces/<you>/listify-ocr hf-space
   cp -r ocr-service/* hf-space/ && cd hf-space && git add . && git commit -m "OCR" && git push
   ```
4. Your service URL is `https://<you>-listify-ocr.hf.space` (check `/health`).

Free Spaces sleep after ~48 h idle; the app wakes it automatically and shows progress.

### 3. Web app on Vercel
1. Import the repo in Vercel and set **Root Directory** to `web`.
2. Environment variables (see `web/.env.example`):
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
   `OCR_SERVICE_URL`, `OCR_API_KEY`.
3. Deploy. On iPhone: open in Safari → Share → **Add to Home Screen** for a full-screen app.

### Local development
```bash
cd web && cp .env.example .env.local   # fill in values
npm install && npm run dev

cd ocr-service && docker build -t listify-ocr . && docker run -p 7860:7860 -e OCR_API_KEY=dev listify-ocr
# then OCR_SERVICE_URL=http://localhost:7860 — note the service only fetches https image URLs,
# which Supabase signed URLs are.
```

### Tests
```bash
cd ocr-service && python3 test_parser.py     # receipt parsing
cd web && npx tsx src/lib/matching.test.ts   # receipt ↔ list matching
```

## Free-tier notes
- **Storage**: 1 GB ≈ 4,000–5,000 compressed receipts. Settings → "Keep receipt photos" off
  deletes each photo after confirming (prices are kept).
- **Supabase pauses** projects after 7 days with no activity; normal weekly use keeps it awake,
  otherwise click "Restore" in the dashboard.
- **Vercel Hobby**: the scan route uses `maxDuration = 60`; the app wakes the OCR server first so
  the scan itself takes a few seconds.
