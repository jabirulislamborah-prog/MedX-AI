-- Unified study-attempt memory for the Drilly coach.
--
-- qbank_attempts only fits the learner's own uploaded questions (UUID ids,
-- first attempt only). The bundled QBank, the curated PYQ banks, lesson
-- questions and the exam simulator had no durable record at all, so the coach
-- could not remember a single weak spot from them. This table is one row per
-- graded attempt across every source the app serves.
--
-- Writes go through record_study_attempt only: the table is service-role only,
-- so a client can neither forge an attempt nor read another learner's history.
-- Reads are user-scoped in the server route (eq('user_id', session user)).
CREATE TABLE IF NOT EXISTS public.study_attempts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('general', 'curated', 'materials', 'lesson', 'simulate')),
  subject TEXT,
  topic TEXT,
  exam TEXT,
  question_key TEXT NOT NULL CHECK (char_length(question_key) BETWEEN 1 AND 160),
  is_correct BOOLEAN NOT NULL,
  -- Past-question banks and questions flagged high_yield in the learner's own
  -- library weigh a little more when the coach picks what to study first.
  high_yield BOOLEAN NOT NULL DEFAULT FALSE,
  time_taken_ms INTEGER NOT NULL DEFAULT 0 CHECK (time_taken_ms >= 0 AND time_taken_ms <= 600000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.study_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.study_attempts FROM PUBLIC, anon, authenticated;

CREATE INDEX IF NOT EXISTS study_attempts_user_created_idx
  ON public.study_attempts (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS study_attempts_user_topic_idx
  ON public.study_attempts (user_id, subject, topic);

-- Record one graded attempt. The answer is graded by the server route before
-- this call, so is_correct is never a client-supplied value.
CREATE OR REPLACE FUNCTION public.record_study_attempt(
  p_user_id UUID,
  p_source TEXT,
  p_subject TEXT,
  p_topic TEXT,
  p_exam TEXT,
  p_question_key TEXT,
  p_is_correct BOOLEAN,
  p_high_yield BOOLEAN,
  p_time_taken_ms INTEGER
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_id UUID;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Not authorized to record study attempts';
  END IF;
  IF p_user_id IS NULL
     OR p_source IS NULL
     OR p_source NOT IN ('general', 'curated', 'materials', 'lesson', 'simulate')
     OR p_question_key IS NULL
     OR length(p_question_key) < 1
     OR length(p_question_key) > 160
     OR p_is_correct IS NULL
     OR p_time_taken_ms IS NULL
     OR p_time_taken_ms < 0
     OR p_time_taken_ms > 600000 THEN
    RAISE EXCEPTION 'Invalid study attempt';
  END IF;

  INSERT INTO public.study_attempts (
    user_id, source, subject, topic, exam, question_key, is_correct, high_yield, time_taken_ms
  )
  VALUES (
    p_user_id,
    p_source,
    left(nullif(trim(p_subject), ''), 120),
    left(nullif(trim(p_topic), ''), 120),
    left(nullif(trim(p_exam), ''), 40),
    trim(p_question_key),
    p_is_correct,
    COALESCE(p_high_yield, FALSE),
    p_time_taken_ms
  )
  RETURNING id INTO new_id;

  RETURN new_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_study_attempt(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_study_attempt(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN, INTEGER)
  TO service_role;
