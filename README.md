# Listify

Shared grocery lists for a household. Plan at home, tick items in the aisle, then
photograph the receipt — items and prices are read automatically and saved.

```
web/          Next.js 16 + shadcn/ui app      → Vercel (free)
ocr-service/  Python FastAPI + RapidOCR       → Render (free, Docker)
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
6. You review, fix anything, and confirm. Prices land on the list, in Price history and in
   Spending (per month, by category and store).

**First time?** New accounts see a short tour (`/welcome`): four swipeable steps with example
data (nothing is saved), before setting up a household. It's remembered on the account
(`tour_seen` in the user's metadata) and can be replayed from the guide.

**Guide.** Settings → How Listify works: every feature step by step, by topic, with a search
(English and Malay words) and practice lists to try the gestures on, where nothing is saved. The
text is all in `web/src/lib/guide.ts`. Its test fails when the guide names a button or a page the
app doesn't have, so after renaming a button, run it and update the guide.

**What's new.** To tell everyone about an update, add an entry at the top of
`web/src/lib/whats-new.ts` with the day it goes live. A note then shows above the lists, once per
person, until they open or close it; new accounts don't get it (they see the tour). Phones with
"New features" on also get one notification, unless that person has seen the note already: it's
sent by `/api/keep-awake` when it next runs in the daytime (about 8 am or 4 pm in Malaysia).
Past updates stay under Settings → How Listify works → What's new.

**Personal space.** Besides shared households, each person can open a private space (the
switcher above "Shopping lists", or Settings → Switch or join). It's a household only they are in and
nobody can join, so its lists, receipts, spending and prices stay private.

**Monthly budget.** Spending → Set a monthly budget: one amount per household (a personal space
has its own), used every month until it's changed; earlier months keep the budget they had. The
page shows what's left, turning amber at 80% and red when over, and the chart marks the budget.
Spending that has no receipt (pasar malam, a lost receipt) can be added there too, so the month
adds up. While planning, a list shows roughly what it will cost, from the last price paid for each
item (at the list's store if there is one), next to what's left of the budget.

**Notes.** While planning, tap an item to rename it or give it a note ("the blue packet"). The note
shows under the item in the shop, and goes along when a list is duplicated or items are moved.

**Paste a list.** A list's ⋯ menu → Paste a list (or paste several lines into the Add field): a
WhatsApp message or a note becomes items, with amounts ("2 susu", "ayam 1kg"), notes in brackets,
and bullets, chat names and headings left out. You see what was found before it's added; items
already on the list aren't added twice.

**Export.** Settings → Export makes an Excel file of the household being shown, for a month, a year or
everything: spending, items bought with prices, and lists. It's made in the background (the
`exports` table is the queue, the file goes to a private storage bucket), so the page can be left:
whoever asked gets a notification, and can save the file from that page for 7 days. A job that was
cut off is taken up again when the page is open, or by `/api/keep-awake`, which also deletes old
files. It's a copy to keep or work with; it can't be loaded back in.

**Running low?** A list being planned suggests things the household buys again and again that will
have run out by the shopping day (or today), worked out from finished trips: at least two purchases,
and the amount counts. "Not needed" is kept per phone, until the item is bought again.
See `web/src/lib/running-low.ts`.

**Shopping day.** A list can have a day (New list, or the list's menu → Set shopping day). Lists with
one come first, soonest on top, and at about 8 am in Malaysia that day the household is reminded.
Picking today after 8 am sends nothing. **Month-end summary:** on the 1st, each household that
spent something is told what last month came to, against its budget (or the month before), and the
biggest category. It's also a note on the Lists page for the first week, until that person closes it
or opens that month on Spending (`month_seen` on the account). Both notifications are sent once, by `/api/keep-awake`; its 4 pm run sends what the morning one
couldn't (the summary: up to the 3rd).

**Notifications.** Settings → Notifications has five switches per device: **Household lists**
(someone creates a list, or adds / changes / removes items; batched into one message per list
after a pause, never for your own changes or for ticks), **Shopping day** (the morning reminder),
**Receipts** (ready to review, or couldn't be read), **Spending & budget** (80% used, and used up:
once each a month; whoever added the spending sees it in the app instead; and the month-end
summary) and **New features** (see What's new). Web Push: free, no extra service. On iPhone it only works in the Home Screen
app (iOS 16.4+), and only in production builds (the service worker isn't registered by `next dev`).

**Store aisle order.** Settings → Categories → "Order for" a store sets the category order for
that shop; lists planned for it are grouped that way. Other lists (and stores without their own
order) use the default order. Categories themselves are shared by all stores.

**Long receipt?** Take it in parts (up to 4), top to bottom, each overlapping the last by a few
lines. The reader reads each photo, joins the lines (the overlap is kept once) and reads them as
one receipt. Each part costs one more pass on the free server, so it takes a little longer.

**Two receipts for one trip?** (Paid in two goes, or at two counters.) Add another receipt: each is
its own row in `receipts`, read, checked against its own total and confirmed on its own. The trip's
prices are worked out from all its confirmed receipts (`update_trip_from_receipts`), so an item on
two receipts gets both amounts, and confirming, correcting or removing one leaves the others alone.
Two receipts sent as parts of one by mistake are told apart by their totals and added up.

**Sold by weight?** Loose produce, meat and fish are priced per kg. When the receipt prints the
weight (`0.385 KG X 5.99`) it's read automatically; when it only prints the total, type the
weight from the price sticker on the review screen (`0.385` or `385g`). Once an item has been
bought by weight, its line asks for the weight every time, and Price history compares it per kg.

**Same item, two names?** Prices → Merge items: pick "Susu formula" and "Susu aydan" and the name
to keep. There's no table of items (an item is its name), so merging renames the list items,
receipt lines and learned receipt texts, and `item_merges` remembers it: database triggers turn the
old name into the kept one whatever saves it (typing, a phone that was offline, a receipt).
Renamed rows keep their old name in `merged_from`, so Merged names → Separate puts them back.

**Security.** Row-level security limits every table to the household's members. Supabase limits
sign-in tries per IP address, and Turnstile keeps bots out (Setup, step 4). After 10 wrong invite
codes in an hour, an account has to wait (`join_household`, which counts them in `join_attempts`).
`web/next.config.ts` sends headers that stop other sites from showing Listify inside their page.

**No signal in the shop?** Ticks and newly added items are saved on the phone and synced when the
connection returns (if someone else added the same item meanwhile, it stays one item), and a service worker (`web/public/sw.js`, production builds only) keeps the last copy of each
list you've opened so the app still reopens offline.

Why the OCR is not on Vercel: Python OCR libraries exceed Vercel's 250 MB function limit.

## Setup

### 1. Supabase
1. Create a project at supabase.com.
2. SQL Editor → paste and run each file in `supabase/migrations/` in name order (oldest first), or `npx supabase link && npx supabase db push`.
3. Authentication → Sign In / Providers → Email: either keep "Confirm email" on (free tier
   sends only a few emails per hour) or turn it off for a family-only app. On the same page set
   the minimum password length to 8 (`MIN_PASSWORD` in `web/src/lib/password.ts`).
4. Project Settings → API: copy the Project URL and the publishable (or anon) key.

### 2. OCR service on Render (free)
Hugging Face Docker Spaces now need a paid plan, so the OCR runs on Render's free plan.
It only gets ~0.1 CPU, so a receipt takes about a minute: the app reads receipts in the
background and shows "Ready to review" when done.
1. Push this repo to GitHub.
2. render.com → New → **Blueprint** → pick the repo. It reads `render.yaml`.
3. When asked, set `OCR_API_KEY` to a long random string (`openssl rand -hex 32`); leave
   `ALLOWED_IMAGE_HOST` / `ALLOWED_CALLBACK_HOST` empty until you know them, then set them to
   `<project-ref>.supabase.co` and your Vercel domain.
4. Your service URL is `https://listify-ocr.onrender.com` (check `/health`).

Free Render services sleep after 15 min without requests; the app wakes it (about a minute)
before handing over a receipt, and the service keeps itself awake while it's reading.

### 3. Web app on Vercel
1. Import the repo in Vercel and set **Root Directory** to `web`.
2. Environment variables (see `web/.env.example`):
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
   `SUPABASE_SECRET_KEY` (server-only; lets the OCR result be saved),
   `OCR_SERVICE_URL`, `OCR_API_KEY`, `OCR_CALLBACK_ORIGIN` (your production URL),
   `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` (server-only) for notifications —
   generate a pair with `npx web-push generate-vapid-keys`.
3. Deploy. On iPhone: open in Safari → Share → **Add to Home Screen** for a full-screen app.

### 4. Bot check on the login page (free, recommended)
Cloudflare Turnstile on sign-in, sign-up and password reset. Most people never see it; when
Cloudflare isn't sure, there's a box to tick. Supabase enforces it, so do this **in this order**:
turned on in Supabase first, nobody can sign in.
1. Cloudflare dashboard → Turnstile → **Add widget**: your app's hostname (`YOUR-APP.vercel.app`),
   mode **Managed**. It gives a site key and a secret key.
2. Vercel → Environment Variables: `NEXT_PUBLIC_TURNSTILE_SITE_KEY` = the site key. Redeploy (it's
   built into the page) and check that you can still sign in.
3. Supabase → Authentication → Bot and Abuse Protection → **Enable CAPTCHA protection**: Turnstile,
   with the secret key. Sign in again in a private window.

People who are signed in stay signed in. If sign-in ever breaks because of it, turn step 3 off:
that's enough, without a deploy. Without the site key (local development) nothing is loaded.

### Local development (no cloud accounts needed)
```bash
npx supabase start            # local Supabase in Docker on ports 553xx; applies migrations
                              # Studio: http://127.0.0.1:55323

cd ocr-service && docker build -t listify-ocr .
docker run -d --name listify-ocr-dev -p 7860:7860 \
  -e OCR_API_KEY=<same as web/.env.local> -e ALLOW_HTTP=1 \
  -e ALLOWED_IMAGE_HOST=host.docker.internal -e ALLOWED_CALLBACK_HOST=host.docker.internal \
  listify-ocr
# after changing ocr-service: build again, `docker rm -f listify-ocr-dev`, then the same docker run
# (the running container keeps the old code). With R2 set up, ALLOWED_IMAGE_HOST also needs its host:
# host.docker.internal,<R2_ACCOUNT_ID>.r2.cloudflarestorage.com
# to feel Render's free plan locally, add: --cpus=0.1 --memory=512m -e OCR_THREADS=1

cd web && npm install && npx next dev -p 3001 -H 0.0.0.0
```
`web/.env.local` for local use:
```
NEXT_PUBLIC_SUPABASE_URL=http://<mac-lan-ip>:55321     # or 127.0.0.1 for Mac-only
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<from `npx supabase status`>
OCR_SERVICE_URL=http://localhost:7860
OCR_API_KEY=<random>
OCR_IMAGE_ORIGIN=http://host.docker.internal:55321     # OCR container -> local storage
DEV_LAN_HOSTS=<mac-lan-ip>                             # lets your iPhone load the dev server
SUPABASE_SECRET_KEY=<from `npx supabase status`>       # server-only
OCR_CALLBACK_ORIGIN=http://host.docker.internal:3001   # OCR container -> Next dev server
R2_ACCOUNT_ID=<Cloudflare account id>                  # receipt photos (optional; else Supabase)
R2_ACCESS_KEY_ID=<R2 API token: Access Key ID>          # server-only
R2_SECRET_ACCESS_KEY=<R2 API token: Secret Access Key>  # server-only
R2_BUCKET=listify-receipts-dev
NEXT_PUBLIC_VAPID_PUBLIC_KEY=<npx web-push generate-vapid-keys>
VAPID_PRIVATE_KEY=<from the same command>              # server-only
```
On iPhone (same Wi-Fi): open `http://<mac-lan-ip>:3001`.

Stop everything: `npx supabase stop` · `docker stop listify-ocr-dev` · Ctrl+C the dev server.

### Tests
```bash
cd ocr-service && python3 test_parser.py     # receipt parsing
cd web && npx tsx src/lib/matching.test.ts   # receipt ↔ list matching
cd web && npx tsx src/lib/categories.test.ts # item → aisle guesses
cd web && npx tsx src/lib/receipt-lines.test.ts # duplicate scans merged
cd web && npx tsx src/lib/trip-receipts.test.ts # a trip with several receipts
cd web && npx tsx src/lib/spending.test.ts   # monthly / category totals
cd web && npx tsx src/lib/budget.test.ts     # which budget applies, 80% / 100%
cd web && npx tsx src/lib/shop-day.test.ts   # shopping day: labels, when a reminder is due
cd web && npx tsx src/lib/running-low.test.ts # what will have run out, from past trips
cd web && npx tsx src/lib/month-note.test.ts # last month's summary: words, when it's shown
cd web && npx tsx src/lib/estimate.test.ts   # what a list will cost
cd web && npx tsx src/lib/entry.test.ts      # typed and pasted items, amounts, notes
cd web && npx tsx src/lib/offline-adds.test.ts # items added without signal
cd web && npx tsx src/lib/xlsx.test.ts       # the exported spreadsheet
cd web && npx tsx src/lib/export-period.test.ts # which months an export covers
cd web && npx tsx src/lib/prices.test.ts     # per-kg prices, weights from stickers
cd web && npx tsx src/lib/push-message.test.ts # notification text
cd web && npx tsx src/lib/list-name.test.ts  # default list names
cd web && npx tsx src/lib/item-names.test.ts # Apple = Apples, merged names, Add-field suggestions
cd web && npx tsx src/lib/store-names.test.ts # store names from receipts
cd web && npx tsx src/lib/store-layouts.test.ts # category order per store
cd web && npx tsx src/lib/guide.test.ts      # the guide matches the app
cd web && npx tsx src/lib/whats-new.test.ts  # announcements: order, links, shown once
cd web && npx tsx src/lib/turnstile.test.ts  # bot check: waiting, expired, blocked
```

## Free-tier notes
- **Storage**: receipt photos go to Cloudflare R2 when `R2_*` is set (10 GB free, no download
  fees, ≈ 40,000 compressed receipts; older photos stay readable in Supabase Storage); without it,
  Supabase Storage: 1 GB ≈ 4,000–5,000 compressed receipts. Settings → "Keep receipt photos" off
  deletes each photo after confirming (prices are kept).
- **Supabase pauses** projects after 7 days with little activity ("a few user requests to the
  database each day" is typically enough). `web/vercel.json` has Vercel call `/api/keep-awake`
  three times a day to make those requests (and to send reminders, see Shopping day), on the production deployment only (Vercel → Settings →
  Cron Jobs shows them). If it does get paused, click "Restore" in the dashboard. Optional: set
  `CRON_SECRET` in Vercel to a long random string, so only Vercel can call it.
- **Vercel Hobby**: the scan route uses `maxDuration = 60`; the app wakes the OCR server first so
  the scan itself takes a few seconds.
