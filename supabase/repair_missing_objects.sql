-- ============================================================
-- MedDrill schema catch-up (idempotent)
-- Restores objects that are present in supabase/schema.sql and the
-- numbered migrations but missing from the running database.
-- Safe to run more than once: every statement is guarded.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ------------------------------------------------------------
-- 1. Profile columns + grants (migrations 004/005)
-- ------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS exam_target TEXT,
  ADD COLUMN IF NOT EXISTS study_year TEXT,
  ADD COLUMN IF NOT EXISTS study_goal TEXT,
  ADD COLUMN IF NOT EXISTS exam_date DATE,
  ADD COLUMN IF NOT EXISTS onboarding_complete BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS last_activity_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS streak_frozen BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS weekly_xp INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS squad_id UUID;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_profiles_squad_id') THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT fk_profiles_squad_id
      FOREIGN KEY (squad_id) REFERENCES public.squads(id) ON DELETE SET NULL;
  END IF;
END $$;

REVOKE SELECT, INSERT, UPDATE, DELETE ON public.profiles FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.profiles FROM authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (
  full_name, bio, medical_school, exam_target, avatar_url, avatar_config,
  onboarding_complete, study_year, study_goal, exam_date, squad_id
) ON public.profiles TO authenticated;

-- ------------------------------------------------------------
-- 2. Leaderboard view (schema.sql / 005)
-- ------------------------------------------------------------
CREATE OR REPLACE VIEW public.leaderboard_profiles
WITH (security_barrier = true)
AS
SELECT id, full_name, xp, streak_days, level, weekly_xp, squad_id
FROM public.profiles;

REVOKE ALL ON public.leaderboard_profiles FROM anon;
GRANT SELECT ON public.leaderboard_profiles TO authenticated;

-- ------------------------------------------------------------
-- 3. Server-only XP + lesson RPCs (005)
-- ------------------------------------------------------------
REVOKE INSERT, UPDATE, DELETE ON public.lesson_progress FROM anon, authenticated;
REVOKE UPDATE ON public.lessons FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.increment_xp(uid UUID, amount INTEGER)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Not authorized to change XP';
  END IF;

  IF uid IS NULL OR amount IS NULL OR amount < 1 OR amount > 500 THEN
    RAISE EXCEPTION 'Invalid XP award';
  END IF;

  UPDATE public.profiles
  SET xp = COALESCE(xp, 0) + amount,
      weekly_xp = COALESCE(weekly_xp, 0) + amount,
      level = FLOOR((COALESCE(xp, 0) + amount)::NUMERIC / 1000)::INTEGER + 1,
      updated_at = NOW()
  WHERE id = uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found';
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.increment_xp(UUID, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_xp(UUID, INTEGER) TO service_role;

CREATE OR REPLACE FUNCTION public.complete_lesson(uid UUID, target_lesson_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  reward INTEGER;
  question_total INTEGER;
  answered_total INTEGER;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Not authorized to complete lessons';
  END IF;

  SELECT xp_reward, total_questions
  INTO reward, question_total
  FROM public.lessons
  WHERE id = target_lesson_id AND user_id = uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lesson not found';
  END IF;
  IF question_total < 1 OR reward < 1 OR reward > 500 THEN
    RAISE EXCEPTION 'Lesson is not eligible for completion';
  END IF;

  SELECT COUNT(DISTINCT question_id)
  INTO answered_total
  FROM public.lesson_progress
  WHERE lesson_id = target_lesson_id AND user_id = uid AND question_id IS NOT NULL;

  IF answered_total < question_total THEN
    RAISE EXCEPTION 'Complete all lesson questions first';
  END IF;

  UPDATE public.lessons
  SET is_completed = TRUE
  WHERE id = target_lesson_id AND user_id = uid AND is_completed = FALSE;

  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  UPDATE public.profiles
  SET xp = COALESCE(xp, 0) + reward,
      weekly_xp = COALESCE(weekly_xp, 0) + reward,
      level = FLOOR((COALESCE(xp, 0) + reward)::NUMERIC / 1000)::INTEGER + 1,
      updated_at = NOW()
  WHERE id = uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found';
  END IF;

  RETURN TRUE;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.complete_lesson(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_lesson(UUID, UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.record_lesson_answer(
  uid UUID,
  target_question_id UUID,
  selected_answer TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lesson_id UUID;
  question_type TEXT;
  question_options JSONB;
  expected_answer TEXT;
  reward INTEGER;
  question_total INTEGER;
  lesson_already_completed BOOLEAN;
  was_correct BOOLEAN;
  prior_result BOOLEAN;
  prior_answer TEXT;
  total_answered INTEGER;
  xp_awarded INTEGER := 0;
  lesson_just_completed BOOLEAN := FALSE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Not authorized to record lesson answers';
  END IF;
  IF uid IS NULL OR target_question_id IS NULL OR selected_answer IS NULL OR length(trim(selected_answer)) = 0 OR length(selected_answer) > 1000 THEN
    RAISE EXCEPTION 'Invalid lesson answer';
  END IF;

  SELECT q.lesson_id, q.question_type, q.options, q.correct_answer,
         l.xp_reward, l.total_questions, l.is_completed
  INTO v_lesson_id, question_type, question_options, expected_answer,
       reward, question_total, lesson_already_completed
  FROM public.lesson_questions q
  JOIN public.lessons l ON l.id = q.lesson_id
  WHERE q.id = target_question_id AND l.user_id = uid
  FOR UPDATE OF l;

  IF NOT FOUND THEN RAISE EXCEPTION 'Question not found'; END IF;

  SELECT lp.is_correct, lp.selected_answer INTO prior_result, prior_answer
  FROM public.lesson_progress lp
  WHERE lp.user_id = uid AND lp.lesson_id = v_lesson_id AND lp.question_id = target_question_id
  ORDER BY lp.created_at ASC
  LIMIT 1;
  IF FOUND THEN
    RETURN jsonb_build_object(
      'is_correct', prior_result,
      'selected_answer', prior_answer,
      'xp_awarded', 0,
      'lesson_completed', lesson_already_completed,
      'already_recorded', TRUE
    );
  END IF;
  IF lesson_already_completed THEN RAISE EXCEPTION 'Lesson is already complete'; END IF;

  IF question_type = 'mcq' THEN
    was_correct := COALESCE(
      (jsonb_typeof(question_options) = 'array' AND EXISTS (
        SELECT 1 FROM jsonb_array_elements(COALESCE(question_options, '[]'::jsonb)) AS option_row
        WHERE option_row->>'id' = selected_answer
          AND COALESCE(option_row->>'is_correct', option_row->>'correct') = 'true'
      )),
      lower(trim(expected_answer)) = lower(trim(selected_answer)),
      FALSE
    );
  ELSE
    was_correct := lower(trim(COALESCE(expected_answer, ''))) = lower(trim(selected_answer));
  END IF;

  INSERT INTO public.lesson_progress (user_id, lesson_id, question_id, is_correct, selected_answer)
  VALUES (uid, v_lesson_id, target_question_id, was_correct, selected_answer);

  IF was_correct THEN
    xp_awarded := 10;
    UPDATE public.profiles
    SET xp = COALESCE(xp, 0) + 10,
        weekly_xp = COALESCE(weekly_xp, 0) + 10,
        level = FLOOR((COALESCE(xp, 0) + 10)::NUMERIC / 1000)::INTEGER + 1,
        updated_at = NOW()
    WHERE id = uid;
    IF NOT FOUND THEN RAISE EXCEPTION 'Profile not found'; END IF;
  END IF;

  SELECT COUNT(DISTINCT question_id) INTO total_answered
  FROM public.lesson_progress
  WHERE user_id = uid AND lesson_progress.lesson_id = v_lesson_id AND question_id IS NOT NULL;

  IF question_total > 0 AND total_answered >= question_total THEN
    UPDATE public.lessons SET is_completed = TRUE
    WHERE id = v_lesson_id AND user_id = uid AND is_completed = FALSE;
    IF FOUND THEN
      lesson_just_completed := TRUE;
      xp_awarded := xp_awarded + reward;
      UPDATE public.profiles
      SET xp = COALESCE(xp, 0) + reward,
          weekly_xp = COALESCE(weekly_xp, 0) + reward,
          level = FLOOR((COALESCE(xp, 0) + reward)::NUMERIC / 1000)::INTEGER + 1,
          updated_at = NOW()
      WHERE id = uid;
      IF NOT FOUND THEN RAISE EXCEPTION 'Profile not found'; END IF;
    END IF;
  END IF;

  INSERT INTO public.daily_activity (user_id, activity_date, xp_earned, questions_answered)
  VALUES (uid, CURRENT_DATE, xp_awarded, 1)
  ON CONFLICT (user_id, activity_date) DO UPDATE
  SET xp_earned = public.daily_activity.xp_earned + EXCLUDED.xp_earned,
      questions_answered = public.daily_activity.questions_answered + 1;

  RETURN jsonb_build_object(
    'is_correct', was_correct,
    'xp_awarded', xp_awarded,
    'lesson_completed', lesson_just_completed,
    'already_recorded', FALSE
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_lesson_answer(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_lesson_answer(UUID, UUID, TEXT) TO service_role;

-- ------------------------------------------------------------
-- 4. Private study library columns, indexes, catalog (006)
-- ------------------------------------------------------------
ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS file_name TEXT,
  ADD COLUMN IF NOT EXISTS content_type TEXT,
  ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT 'upload',
  ADD COLUMN IF NOT EXISTS status_message TEXT,
  ADD COLUMN IF NOT EXISTS generated_assets JSONB NOT NULL DEFAULT '{"lessons":0,"questions":0,"flashcards":0}'::jsonb;

ALTER TABLE public.flashcard_reviews
  ADD COLUMN IF NOT EXISTS request_id UUID,
  ADD COLUMN IF NOT EXISTS xp_awarded INTEGER NOT NULL DEFAULT 0;

REVOKE INSERT, UPDATE, DELETE ON public.qbank_attempts FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.flashcard_reviews FROM anon, authenticated;
REVOKE UPDATE ON public.flashcards FROM anon, authenticated;

CREATE UNIQUE INDEX IF NOT EXISTS flashcard_reviews_user_request_idx
  ON public.flashcard_reviews (user_id, request_id)
  WHERE request_id IS NOT NULL;

ALTER TABLE public.qbank_questions
  ADD COLUMN IF NOT EXISTS exam TEXT,
  ADD COLUMN IF NOT EXISTS year INTEGER,
  ADD COLUMN IF NOT EXISTS topic TEXT,
  ADD COLUMN IF NOT EXISTS source TEXT,
  ADD COLUMN IF NOT EXISTS import_type TEXT NOT NULL DEFAULT 'generated';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'qbank_questions_year_check'
  ) THEN
    ALTER TABLE public.qbank_questions
      ADD CONSTRAINT qbank_questions_year_check
      CHECK (year IS NULL OR year BETWEEN 1900 AND 2200);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS documents_user_created_idx
  ON public.documents (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS qbank_user_document_created_idx
  ON public.qbank_questions (user_id, document_id, created_at DESC);
CREATE INDEX IF NOT EXISTS qbank_import_filters_idx
  ON public.qbank_questions (user_id, exam, year, topic, source);

CREATE TABLE IF NOT EXISTS public.curated_assets (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  title TEXT NOT NULL,
  description TEXT,
  asset_type TEXT NOT NULL CHECK (asset_type IN ('notes','high_yield_questions','pyq','paper','flashcards')),
  exam TEXT,
  subject TEXT,
  year INTEGER CHECK (year IS NULL OR year BETWEEN 1900 AND 2200),
  topic TEXT,
  labels TEXT[] NOT NULL DEFAULT '{}',
  storage_path TEXT,
  content_type TEXT,
  rights_basis TEXT NOT NULL CHECK (rights_basis IN ('owned','licensed')),
  rights_reference TEXT NOT NULL,
  medical_review_status TEXT NOT NULL DEFAULT 'pending' CHECK (medical_review_status IN ('pending','approved','rejected')),
  publication_status TEXT NOT NULL DEFAULT 'draft' CHECK (publication_status IN ('draft','published','archived')),
  reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (publication_status <> 'published' OR (medical_review_status = 'approved' AND rights_reference <> ''))
);

CREATE INDEX IF NOT EXISTS curated_assets_published_filter_idx
  ON public.curated_assets (exam, subject, year, asset_type, publication_status);
ALTER TABLE public.curated_assets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.curated_assets FROM anon, authenticated;

INSERT INTO storage.buckets (id, name, public)
VALUES ('curated-assets', 'curated-assets', FALSE)
ON CONFLICT (id) DO UPDATE SET public = FALSE;

DROP POLICY IF EXISTS "Reviewed curated assets readable by server only" ON storage.objects;
CREATE POLICY "Reviewed curated assets readable by server only"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'curated-assets' AND auth.role() = 'service_role');

DROP POLICY IF EXISTS "Curated assets managed by server only" ON storage.objects;
CREATE POLICY "Curated assets managed by server only"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'curated-assets' AND auth.role() = 'service_role');

DROP POLICY IF EXISTS "Curated assets updates managed by server only" ON storage.objects;
CREATE POLICY "Curated assets updates managed by server only"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'curated-assets' AND auth.role() = 'service_role')
  WITH CHECK (bucket_id = 'curated-assets' AND auth.role() = 'service_role');

DROP POLICY IF EXISTS "Curated assets deletes managed by server only" ON storage.objects;
CREATE POLICY "Curated assets deletes managed by server only"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'curated-assets' AND auth.role() = 'service_role');

-- ------------------------------------------------------------
-- 5. Vector search + answer recording RPCs (006)
-- ------------------------------------------------------------
DROP FUNCTION IF EXISTS public.match_chunks(vector, FLOAT, INT, UUID);

CREATE OR REPLACE FUNCTION public.match_chunks(
  query_embedding vector(768),
  match_threshold FLOAT,
  match_count INT,
  filter_user_id UUID,
  filter_document_id UUID DEFAULT NULL
)
RETURNS TABLE (id UUID, content TEXT, metadata JSONB, similarity FLOAT)
LANGUAGE SQL STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT dc.id, dc.content, dc.metadata, 1 - (dc.embedding <=> query_embedding) AS similarity
  FROM public.document_chunks dc
  WHERE dc.user_id = filter_user_id
    AND (filter_document_id IS NULL OR dc.document_id = filter_document_id)
    AND 1 - (dc.embedding <=> query_embedding) > match_threshold
  ORDER BY dc.embedding <=> query_embedding
  LIMIT LEAST(GREATEST(match_count, 1), 20);
$$;

REVOKE EXECUTE ON FUNCTION public.match_chunks(vector, FLOAT, INT, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.match_chunks(vector, FLOAT, INT, UUID, UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.record_qbank_answer(
  uid UUID,
  target_question_id UUID,
  answer_option_id TEXT,
  answer_time_taken_ms INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_question public.qbank_questions%ROWTYPE;
  prior_attempt public.qbank_attempts%ROWTYPE;
  answer_correct BOOLEAN;
  xp_awarded INTEGER;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Not authorized to record QBank answers';
  END IF;
  IF uid IS NULL OR target_question_id IS NULL
     OR answer_option_id IS NULL OR length(trim(answer_option_id)) = 0
     OR length(answer_option_id) > 100
     OR answer_time_taken_ms IS NULL OR answer_time_taken_ms < 0 OR answer_time_taken_ms > 600000 THEN
    RAISE EXCEPTION 'Invalid QBank answer';
  END IF;

  SELECT * INTO target_question
  FROM public.qbank_questions
  WHERE id = target_question_id AND user_id = uid
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Question not found'; END IF;
  IF jsonb_typeof(target_question.options) <> 'array'
     OR NOT EXISTS (
       SELECT 1
       FROM jsonb_array_elements(target_question.options) AS option_rows(option_value)
       WHERE option_value->>'id' = trim(answer_option_id)
     ) THEN
    RAISE EXCEPTION 'Invalid answer option';
  END IF;

  SELECT * INTO prior_attempt
  FROM public.qbank_attempts
  WHERE user_id = uid AND question_id = target_question_id
  ORDER BY created_at ASC
  LIMIT 1;
  IF FOUND THEN
    RETURN jsonb_build_object(
      'already_answered', TRUE,
      'is_correct', prior_attempt.is_correct,
      'selected_option_id', prior_attempt.selected_option_id,
      'correct_option_id', target_question.correct_option_id,
      'explanation_brief', target_question.explanation_brief,
      'xp_awarded', 0
    );
  END IF;

  answer_correct := target_question.correct_option_id = trim(answer_option_id);
  xp_awarded := CASE WHEN answer_correct THEN 5 ELSE 1 END;

  INSERT INTO public.qbank_attempts (user_id, question_id, selected_option_id, is_correct, time_taken_ms)
  VALUES (uid, target_question_id, trim(answer_option_id), answer_correct, answer_time_taken_ms);

  PERFORM public.increment_xp(uid, xp_awarded);
  INSERT INTO public.daily_activity (user_id, activity_date, xp_earned, questions_answered)
  VALUES (uid, CURRENT_DATE, xp_awarded, 1)
  ON CONFLICT (user_id, activity_date) DO UPDATE
  SET xp_earned = public.daily_activity.xp_earned + EXCLUDED.xp_earned,
      questions_answered = public.daily_activity.questions_answered + 1;

  RETURN jsonb_build_object(
    'already_answered', FALSE,
    'is_correct', answer_correct,
    'selected_option_id', trim(answer_option_id),
    'correct_option_id', target_question.correct_option_id,
    'explanation_brief', target_question.explanation_brief,
    'xp_awarded', xp_awarded
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_qbank_answer(UUID, UUID, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_qbank_answer(UUID, UUID, TEXT, INTEGER) TO service_role;

CREATE OR REPLACE FUNCTION public.record_flashcard_review(
  uid UUID,
  target_card_id UUID,
  target_request_id UUID,
  target_rating INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_card public.flashcards%ROWTYPE;
  prior_review public.flashcard_reviews%ROWTYPE;
  next_ease DOUBLE PRECISION;
  next_interval DOUBLE PRECISION;
  next_repetitions INTEGER;
  jitter DOUBLE PRECISION;
  next_review TIMESTAMPTZ;
  awarded INTEGER;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Not authorized to record flashcard reviews';
  END IF;
  IF uid IS NULL OR target_card_id IS NULL OR target_request_id IS NULL
     OR target_rating IS NULL OR target_rating < 1 OR target_rating > 4 THEN
    RAISE EXCEPTION 'Invalid flashcard review';
  END IF;

  SELECT * INTO target_card
  FROM public.flashcards
  WHERE id = target_card_id AND user_id = uid
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Card not found'; END IF;

  SELECT * INTO prior_review
  FROM public.flashcard_reviews
  WHERE user_id = uid AND request_id = target_request_id;
  IF FOUND THEN
    IF prior_review.flashcard_id <> target_card_id OR prior_review.rating <> target_rating THEN
      RAISE EXCEPTION 'Review request does not match the saved review';
    END IF;
    RETURN jsonb_build_object(
      'already_recorded', TRUE,
      'xp_awarded', 0,
      'next_review_at', target_card.next_review_at
    );
  END IF;

  next_ease := COALESCE(target_card.ease_factor, 2.5);
  next_interval := COALESCE(target_card.interval_days, 0);
  next_repetitions := COALESCE(target_card.repetitions, 0);

  IF target_rating = 1 THEN
    next_repetitions := 0;
    next_interval := 0.007;
    next_ease := GREATEST(1.3, next_ease - 0.2);
  ELSIF target_rating = 2 THEN
    next_repetitions := GREATEST(0, next_repetitions - 1);
    next_interval := GREATEST(0.014, next_interval * 0.6);
    next_ease := GREATEST(1.3, next_ease - 0.15);
  ELSIF target_rating = 3 THEN
    next_interval := CASE
      WHEN next_repetitions = 0 THEN 1
      WHEN next_repetitions = 1 THEN 4
      ELSE round(next_interval * next_ease)
    END;
    next_repetitions := next_repetitions + 1;
  ELSE
    next_interval := CASE
      WHEN next_repetitions = 0 THEN 4
      ELSE round(next_interval * next_ease * 1.3)
    END;
    next_ease := LEAST(3.0, next_ease + 0.15);
    next_repetitions := next_repetitions + 1;
  END IF;

  jitter := 1 + (random() - 0.5) * 0.2;
  next_interval := GREATEST(0.007, next_interval * jitter);
  next_review := NOW() + next_interval * INTERVAL '1 day';
  awarded := CASE WHEN target_rating >= 3 THEN 2 ELSE 0 END;

  UPDATE public.flashcards
  SET ease_factor = next_ease,
      interval_days = next_interval,
      repetitions = next_repetitions,
      next_review_at = next_review,
      last_reviewed_at = NOW()
  WHERE id = target_card_id AND user_id = uid;

  INSERT INTO public.flashcard_reviews (flashcard_id, user_id, rating, request_id, xp_awarded)
  VALUES (target_card_id, uid, target_rating, target_request_id, awarded);

  IF awarded > 0 THEN
    PERFORM public.increment_xp(uid, awarded);
  END IF;

  RETURN jsonb_build_object(
    'already_recorded', FALSE,
    'xp_awarded', awarded,
    'next_review_at', next_review
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_flashcard_review(UUID, UUID, UUID, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_flashcard_review(UUID, UUID, UUID, INTEGER) TO service_role;

-- ------------------------------------------------------------
-- 6. AI usage counters + reservation RPCs (007)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_usage (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  usage_type TEXT NOT NULL CHECK (usage_type IN ('upload', 'ai_document', 'tutor_message')),
  usage_month DATE NOT NULL,
  usage_count INTEGER NOT NULL DEFAULT 0 CHECK (usage_count >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, usage_type, usage_month)
);

ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_usage FROM PUBLIC, anon, authenticated, service_role;

WITH bounds AS (
  SELECT date_trunc('month', NOW() AT TIME ZONE 'UTC')::DATE AS usage_month
), usage_seed AS (
  SELECT d.user_id, 'upload'::TEXT AS usage_type, bounds.usage_month, COUNT(*)::INTEGER AS usage_count
  FROM public.documents AS d
  CROSS JOIN bounds
  WHERE d.created_at >= (bounds.usage_month::TIMESTAMP AT TIME ZONE 'UTC')
    AND d.created_at < ((bounds.usage_month + INTERVAL '1 month') AT TIME ZONE 'UTC')
  GROUP BY d.user_id, bounds.usage_month
  UNION ALL
  SELECT d.user_id, 'ai_document'::TEXT AS usage_type, bounds.usage_month, COUNT(*)::INTEGER AS usage_count
  FROM public.documents AS d
  CROSS JOIN bounds
  WHERE d.source_type = 'upload'
    AND d.created_at >= (bounds.usage_month::TIMESTAMP AT TIME ZONE 'UTC')
    AND d.created_at < ((bounds.usage_month + INTERVAL '1 month') AT TIME ZONE 'UTC')
  GROUP BY d.user_id, bounds.usage_month
)
INSERT INTO public.ai_usage (user_id, usage_type, usage_month, usage_count)
SELECT user_id, usage_type, usage_month, usage_count
FROM usage_seed
ON CONFLICT (user_id, usage_type, usage_month)
DO UPDATE SET
  usage_count = GREATEST(public.ai_usage.usage_count, EXCLUDED.usage_count),
  updated_at = NOW();

CREATE OR REPLACE FUNCTION public.reserve_ai_usage(
  p_user_id UUID,
  p_usage_type TEXT,
  p_monthly_limit INTEGER
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_usage_count INTEGER;
  current_month DATE := date_trunc('month', NOW() AT TIME ZONE 'UTC')::DATE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Not authorized to reserve AI usage';
  END IF;
  IF p_user_id IS NULL
     OR p_usage_type IS DISTINCT FROM 'tutor_message'
     OR p_monthly_limit IS NULL
     OR p_monthly_limit < 1
     OR p_monthly_limit > 10000 THEN
    RAISE EXCEPTION 'Invalid AI usage reservation';
  END IF;

  PERFORM 1 FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Profile not found'; END IF;

  INSERT INTO public.ai_usage (user_id, usage_type, usage_month, usage_count)
  VALUES (p_user_id, p_usage_type, current_month, 1)
  ON CONFLICT (user_id, usage_type, usage_month)
  DO UPDATE SET
    usage_count = public.ai_usage.usage_count + 1,
    updated_at = NOW()
  WHERE public.ai_usage.usage_count < p_monthly_limit
  RETURNING usage_count INTO new_usage_count;

  RETURN new_usage_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.reserve_ai_usage(UUID, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_ai_usage(UUID, TEXT, INTEGER) TO service_role;

CREATE OR REPLACE FUNCTION public.reserve_ai_document_usage(
  p_user_id UUID,
  p_ai_monthly_limit INTEGER,
  p_upload_monthly_limit INTEGER,
  p_usage_type TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_month DATE := date_trunc('month', NOW() AT TIME ZONE 'UTC')::DATE;
  ai_usage_count INTEGER;
  upload_usage_count INTEGER;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Not authorized to reserve AI usage';
  END IF;
  IF p_user_id IS NULL
     OR p_usage_type IS NULL
     OR p_usage_type NOT IN ('upload', 'ai_document')
     OR (p_upload_monthly_limit IS NOT NULL AND (
       p_upload_monthly_limit < 1 OR p_upload_monthly_limit > 10000
     ))
     OR (p_usage_type = 'upload' AND (
       p_upload_monthly_limit IS NULL OR p_ai_monthly_limit IS NOT NULL
     ))
     OR (p_usage_type = 'ai_document' AND (
       p_ai_monthly_limit IS NULL OR p_ai_monthly_limit < 1 OR p_ai_monthly_limit > 10000
     )) THEN
    RAISE EXCEPTION 'Invalid AI document usage reservation';
  END IF;

  PERFORM 1 FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Profile not found'; END IF;

  IF p_upload_monthly_limit IS NOT NULL THEN
    INSERT INTO public.ai_usage (user_id, usage_type, usage_month, usage_count)
    VALUES (p_user_id, 'upload', current_month, 1)
    ON CONFLICT (user_id, usage_type, usage_month)
    DO UPDATE SET
      usage_count = public.ai_usage.usage_count + 1,
      updated_at = NOW()
    WHERE public.ai_usage.usage_count < p_upload_monthly_limit
    RETURNING usage_count INTO upload_usage_count;

    IF upload_usage_count IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'usage_type', 'upload', 'limit', p_upload_monthly_limit);
    END IF;
  END IF;

  IF p_usage_type = 'ai_document' THEN
    INSERT INTO public.ai_usage (user_id, usage_type, usage_month, usage_count)
    VALUES (p_user_id, 'ai_document', current_month, 1)
    ON CONFLICT (user_id, usage_type, usage_month)
    DO UPDATE SET
      usage_count = public.ai_usage.usage_count + 1,
      updated_at = NOW()
    WHERE public.ai_usage.usage_count < p_ai_monthly_limit
    RETURNING usage_count INTO ai_usage_count;

    IF ai_usage_count IS NULL THEN
      IF p_upload_monthly_limit IS NOT NULL THEN
        UPDATE public.ai_usage
        SET usage_count = usage_count - 1,
            updated_at = NOW()
        WHERE user_id = p_user_id AND usage_type = 'upload' AND usage_month = current_month;
      END IF;
      RETURN jsonb_build_object('ok', false, 'usage_type', 'ai_document', 'limit', p_ai_monthly_limit);
    END IF;

    RETURN jsonb_build_object('ok', true, 'used', ai_usage_count);
  END IF;

  RETURN jsonb_build_object('ok', true, 'used', upload_usage_count);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.reserve_ai_document_usage(UUID, INTEGER, INTEGER, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_ai_document_usage(UUID, INTEGER, INTEGER, TEXT) TO service_role;

-- ------------------------------------------------------------
-- 7. Curated reading progress (008)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.curated_reading (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  subject TEXT NOT NULL CHECK (length(subject) BETWEEN 1 AND 120),
  page INTEGER NOT NULL CHECK (page > 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.curated_reading ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.curated_reading FROM anon, authenticated;

NOTIFY pgrst, 'reload schema';
