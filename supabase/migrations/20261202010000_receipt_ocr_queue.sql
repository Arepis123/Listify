-- Receipt reading now happens in the background on a slow free server (minutes, not seconds).
-- Remember when a receipt was handed to the OCR service, so the app can show progress and offer
-- "Scan again" if a job got lost (e.g. the free server restarted mid-way).
alter table public.receipts add column ocr_queued_at timestamptz;
