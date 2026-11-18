-- One reading position per learner for the curated text library, so a refresh
-- or a return visit can resume where they stopped. Subject keys are the same
-- keys the reader serves; nothing here is client-readable or client-writable.
CREATE TABLE IF NOT EXISTS public.curated_reading (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  subject TEXT NOT NULL CHECK (length(subject) BETWEEN 1 AND 120),
  page INTEGER NOT NULL CHECK (page > 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.curated_reading ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.curated_reading FROM anon, authenticated;

-- Reads and writes go through server routes using the service role, which
-- bypasses RLS and keeps the position tied to the authenticated session rather
-- than to anything the browser sends.
