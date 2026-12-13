-- Private learner uploads retain source metadata and the exact generated asset counts.
ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS file_name TEXT,
  ADD COLUMN IF NOT EXISTS content_type TEXT,
  ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT 'upload',
  ADD COLUMN IF NOT EXISTS status_message TEXT,
  ADD COLUMN IF NOT EXISTS generated_assets JSONB NOT NULL DEFAULT '{"lessons":0,"questions":0,"flashcards":0}'::jsonb;

ALTER TABLE public.flashcard_reviews
  ADD COLUMN IF NOT EXISTS request_id UUID,
  ADD COLUMN IF NOT EXISTS xp_awarded INTEGER NOT NULL DEFAULT 0;

-- Attempts and review scheduling are recorded through validated server RPCs only.
REVOKE INSERT, UPDATE, DELETE ON public.qbank_attempts FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.flashcard_reviews FROM anon, authenticated;
REVOKE UPDATE ON public.flashcards FROM anon, authenticated;

CREATE UNIQUE INDEX IF NOT EXISTS flashcard_reviews_user_request_idx
  ON public.flashcard_reviews (user_id, request_id)
  WHERE request_id IS NOT NULL;

ALTER TABLE public.qbank_questions
  ADD COLUMN IF NOT EXISTS exam TEXT,
  ADD COLUMN IF NOT EXISTS year INTEGER CHECK (year IS NULL OR year BETWEEN 1900 AND 2200),
  ADD COLUMN IF NOT EXISTS topic TEXT,
  ADD COLUMN IF NOT EXISTS source TEXT,
  ADD COLUMN IF NOT EXISTS import_type TEXT NOT NULL DEFAULT 'generated';

CREATE INDEX IF NOT EXISTS documents_user_created_idx
  ON public.documents (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS qbank_user_document_created_idx
  ON public.qbank_questions (user_id, document_id, created_at DESC);
CREATE INDEX IF NOT EXISTS qbank_import_filters_idx
  ON public.qbank_questions (user_id, exam, year, topic, source);

-- Admin-managed catalog metadata only. Do not seed third-party material here.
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

CREATE POLICY "Reviewed curated assets readable by server only"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'curated-assets' AND auth.role() = 'service_role');

CREATE POLICY "Curated assets managed by server only"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'curated-assets' AND auth.role() = 'service_role');

CREATE POLICY "Curated assets updates managed by server only"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'curated-assets' AND auth.role() = 'service_role')
  WITH CHECK (bucket_id = 'curated-assets' AND auth.role() = 'service_role');

CREATE POLICY "Curated assets deletes managed by server only"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'curated-assets' AND auth.role() = 'service_role');

-- Catalog access is checked in server routes using verified profile entitlements.
-- No client table grants or public policies are installed. The service-role key
-- is required for catalog reads and writes and must never reach the browser.

-- Remove the old four-argument function, which accepted a caller-supplied user ID
-- without the new server-only execution grant or optional document filter.
DROP FUNCTION IF EXISTS public.match_chunks(vector, FLOAT, INT, UUID);

-- Server-side vector search can optionally scope retrieval to one owned document.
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

-- Record private QBank answers in one transaction. Locking the owned question
-- serializes concurrent retries so an answer can award XP only once.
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

-- Record flashcard scheduling, review history and XP atomically. A request ID
-- makes retries safe when the database commits but the HTTP response is lost.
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
