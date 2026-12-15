-- Real FMGE results, reported by the student after each session.
--
-- Each row also keeps what MedDrill predicted at the time of reporting
-- (pass chance, estimated score, answers behind it). Pairing the prediction
-- with the real result is the data no competitor has: it tells us which study
-- habits actually clear FMGE, and lets the planner be calibrated on outcomes.
--
-- Service-role only. The server route checks the session user and upserts.
CREATE TABLE IF NOT EXISTS public.fmge_outcomes (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session TEXT NOT NULL CHECK (char_length(session) BETWEEN 4 AND 20),
  outcome TEXT NOT NULL CHECK (outcome IN ('passed', 'not_passed', 'did_not_sit')),
  score INTEGER CHECK (score IS NULL OR (score >= 0 AND score <= 300)),
  predicted_score INTEGER CHECK (predicted_score IS NULL OR (predicted_score >= 0 AND predicted_score <= 300)),
  predicted_chance INTEGER CHECK (predicted_chance IS NULL OR (predicted_chance >= 0 AND predicted_chance <= 100)),
  answered INTEGER NOT NULL DEFAULT 0 CHECK (answered >= 0),
  plan_at_report TEXT,
  carryover_requested BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, session)
);

ALTER TABLE public.fmge_outcomes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fmge_outcomes FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.fmge_outcomes TO service_role;
