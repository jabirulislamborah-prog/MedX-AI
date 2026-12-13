-- =====================================================
-- MedDrill Database Schema
-- Run this in Supabase SQL Editor
-- =====================================================

-- Enable pgvector for embeddings
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- =====================================================
-- PROFILES
-- =====================================================
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  bio TEXT,
  medical_school TEXT,
  exam_target TEXT DEFAULT 'USMLE Step 1',
  avatar_url TEXT,
  avatar_config TEXT,                          -- JSON string for avatar customizer
  email TEXT,                                    -- denormalised copy from auth.users
  onboarding_complete BOOLEAN DEFAULT FALSE,     -- has user finished onboarding flow
  hearts INTEGER DEFAULT 5,                      -- Duolingo-style lives
  xp INTEGER DEFAULT 0,
  level INTEGER DEFAULT 1,
  streak_days INTEGER DEFAULT 0,
  last_active_date DATE,
  plan TEXT DEFAULT 'free', -- free | pro | annual
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own profile" ON profiles FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Users can update own profile" ON profiles FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- Prevent clients from changing plan/XP/level/hearts/streak via direct PostgREST updates.
REVOKE SELECT, INSERT, UPDATE, DELETE ON public.profiles FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.profiles FROM authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (full_name, bio, medical_school, exam_target, avatar_url, avatar_config, onboarding_complete, study_year, study_goal, exam_date, squad_id) ON public.profiles TO authenticated;

CREATE OR REPLACE VIEW public.leaderboard_profiles
WITH (security_barrier = true)
AS
SELECT id, full_name, xp, streak_days, level, weekly_xp, squad_id
FROM public.profiles;

REVOKE ALL ON public.leaderboard_profiles FROM anon;
GRANT SELECT ON public.leaderboard_profiles TO authenticated;

-- =====================================================
-- DOCUMENTS
-- =====================================================
CREATE TABLE IF NOT EXISTS documents (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  subject TEXT,
  file_path TEXT,
  file_size BIGINT,
  total_chunks INTEGER DEFAULT 0,
  status TEXT DEFAULT 'processing', -- processing | ready | error
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS file_name TEXT,
  ADD COLUMN IF NOT EXISTS content_type TEXT,
  ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT 'upload',
  ADD COLUMN IF NOT EXISTS status_message TEXT,
  ADD COLUMN IF NOT EXISTS generated_assets JSONB NOT NULL DEFAULT '{"lessons":0,"questions":0,"flashcards":0}'::jsonb;

ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users own their documents" ON documents FOR ALL USING (auth.uid() = user_id);

-- =====================================================
-- LESSONS
-- =====================================================
CREATE TABLE IF NOT EXISTS lessons (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  document_id UUID REFERENCES documents(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  subject TEXT,
  lesson_order INTEGER DEFAULT 0,
  total_questions INTEGER DEFAULT 0,
  xp_reward INTEGER DEFAULT 50,
  is_completed BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE lessons ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users own their lessons" ON lessons FOR ALL USING (auth.uid() = user_id);

-- =====================================================
-- LESSON QUESTIONS
-- =====================================================
CREATE TABLE IF NOT EXISTS lesson_questions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  question_type TEXT NOT NULL,
  question_text TEXT NOT NULL,
  options JSONB,
  correct_answer TEXT NOT NULL,
  explanation TEXT,
  difficulty INTEGER DEFAULT 1,
  question_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE lesson_questions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users view lesson questions" ON lesson_questions FOR SELECT USING (
  EXISTS (SELECT 1 FROM lessons WHERE lessons.id = lesson_id AND lessons.user_id = auth.uid())
);

-- =====================================================
-- LESSON PROGRESS
-- =====================================================
CREATE TABLE IF NOT EXISTS lesson_progress (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  question_id UUID REFERENCES lesson_questions(id) ON DELETE CASCADE,
  answer_submitted TEXT,
  is_correct BOOLEAN,
  xp_earned INTEGER DEFAULT 0,
  completed_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, lesson_id, question_id)
);

ALTER TABLE lesson_progress ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users own their lesson progress" ON lesson_progress FOR ALL USING (auth.uid() = user_id);

-- =====================================================
-- FLASHCARDS
-- =====================================================
CREATE TABLE IF NOT EXISTS flashcards (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  document_id UUID REFERENCES documents(id) ON DELETE CASCADE,
  front_text TEXT NOT NULL,
  back_text TEXT NOT NULL,
  card_type TEXT DEFAULT 'basic',
  next_review_at TIMESTAMPTZ,
  review_count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE flashcards ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users own their flashcards" ON flashcards FOR ALL USING (auth.uid() = user_id);

-- =====================================================
-- QBANK QUESTIONS
-- =====================================================
CREATE TABLE IF NOT EXISTS qbank_questions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  document_id UUID REFERENCES documents(id) ON DELETE CASCADE,
  subject TEXT,
  question_stem TEXT NOT NULL,
  lead_in TEXT DEFAULT 'Choose the best answer.',
  options JSONB NOT NULL,
  correct_option_id TEXT NOT NULL,
  explanation_brief TEXT,
  explanation_detailed TEXT,
  difficulty TEXT DEFAULT 'medium',
  high_yield BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE qbank_questions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users own their qbank questions" ON qbank_questions FOR ALL USING (auth.uid() = user_id);

-- =====================================================
-- DOCUMENT CHUNKS (for RAG)
-- =====================================================
CREATE TABLE IF NOT EXISTS document_chunks (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  embedding VECTOR(768),
  metadata JSONB DEFAULT '{}',
  chunk_index INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE document_chunks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users own their chunks" ON document_chunks FOR ALL USING (auth.uid() = user_id);

-- Match document chunks using vector similarity (user scoped).
CREATE OR REPLACE FUNCTION public.match_chunks(
  query_embedding VECTOR(768),
  match_threshold FLOAT DEFAULT 0.5,
  match_count INTEGER DEFAULT 10,
  filter_user_id UUID DEFAULT NULL,
  filter_document_id UUID DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  document_id UUID,
  user_id UUID,
  content TEXT,
  similarity FLOAT
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT dc.id, dc.document_id, dc.user_id, dc.content,
         1 - (dc.embedding <=> query_embedding) AS similarity
  FROM public.document_chunks dc
  WHERE dc.user_id = filter_user_id
    AND (filter_document_id IS NULL OR dc.document_id = filter_document_id)
    AND 1 - (dc.embedding <=> query_embedding) > match_threshold
  ORDER BY dc.embedding <=> query_embedding
  LIMIT LEAST(GREATEST(match_count, 1), 50);
$$;
REVOKE EXECUTE ON FUNCTION public.match_chunks(VECTOR(768), FLOAT, INTEGER, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.match_chunks(VECTOR(768), FLOAT, INTEGER, UUID, UUID) TO service_role;

-- Index for vector similarity
CREATE INDEX IF NOT EXISTS document_chunks_embedding_idx ON document_chunks USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

-- =====================================================
-- CHAT CONVERSATIONS
-- =====================================================
CREATE TABLE IF NOT EXISTS chat_conversations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  context_document_id UUID REFERENCES documents(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE chat_conversations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users own their conversations" ON chat_conversations FOR ALL USING (auth.uid() = user_id);

-- =====================================================
-- CHAT MESSAGES
-- =====================================================
CREATE TABLE IF NOT EXISTS chat_messages (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  conversation_id UUID NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user','assistant')),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users own their messages" ON chat_messages FOR SELECT USING (
  EXISTS (SELECT 1 FROM chat_conversations WHERE chat_conversations.id = conversation_id AND chat_conversations.user_id = auth.uid())
);
CREATE POLICY "Users insert own messages" ON chat_messages FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM chat_conversations WHERE chat_conversations.id = conversation_id AND chat_conversations.user_id = auth.uid())
);

-- =====================================================
-- BATTLES
-- =====================================================
CREATE TABLE IF NOT EXISTS battles (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  invite_code TEXT UNIQUE NOT NULL,
  creator_id UUID NOT NULL REFERENCES auth.users(id),
  opponent_id UUID REFERENCES auth.users(id),
  mode TEXT DEFAULT 'quick', -- quick (10q) | standard (30q)
  status TEXT DEFAULT 'waiting', -- waiting | active | completed
  winner_id UUID REFERENCES auth.users(id),
  creator_score INTEGER DEFAULT 0,
  opponent_score INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

ALTER TABLE battles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Battle participants can view" ON battles FOR SELECT USING (auth.uid() = creator_id OR auth.uid() = opponent_id);

-- =====================================================
-- DAILY STREAKS
-- =====================================================
CREATE TABLE IF NOT EXISTS daily_activity (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  activity_date DATE NOT NULL DEFAULT CURRENT_DATE,
  xp_earned INTEGER DEFAULT 0,
  questions_answered INTEGER DEFAULT 0,
  UNIQUE(user_id, activity_date)
);

ALTER TABLE daily_activity ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users own their activity" ON daily_activity FOR ALL USING (auth.uid() = user_id);

-- =====================================================
-- STORAGE BUCKET
-- =====================================================
INSERT INTO storage.buckets (id, name, public) VALUES ('documents', 'documents', false) ON CONFLICT DO NOTHING;
CREATE POLICY "Users upload own docs" ON storage.objects FOR INSERT WITH CHECK (bucket_id='documents' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users view own docs" ON storage.objects FOR SELECT USING (bucket_id='documents' AND auth.uid()::text = (storage.foldername(name))[1]);

-- =====================================================
-- UTILITY FUNCTIONS
-- =====================================================

-- Increment XP and auto-level
CREATE OR REPLACE FUNCTION public.increment_xp(uid UUID, amount INTEGER)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
  IF NOT FOUND THEN RAISE EXCEPTION 'Profile not found'; END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.increment_xp(UUID, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_xp(UUID, INTEGER) TO service_role;

CREATE OR REPLACE FUNCTION public.complete_lesson(uid UUID, target_lesson_id UUID)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  reward INTEGER;
  question_total INTEGER;
  answered_total INTEGER;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Not authorized to complete lessons';
  END IF;
  SELECT xp_reward, total_questions INTO reward, question_total
  FROM public.lessons WHERE id = target_lesson_id AND user_id = uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lesson not found'; END IF;
  IF question_total < 1 OR reward < 1 OR reward > 500 THEN
    RAISE EXCEPTION 'Lesson is not eligible for completion';
  END IF;
  SELECT COUNT(DISTINCT question_id) INTO answered_total
  FROM public.lesson_progress
  WHERE lesson_id = target_lesson_id AND user_id = uid AND question_id IS NOT NULL;
  IF answered_total < question_total THEN RAISE EXCEPTION 'Complete all lesson questions first'; END IF;
  UPDATE public.lessons SET is_completed = TRUE
  WHERE id = target_lesson_id AND user_id = uid AND is_completed = FALSE;
  IF NOT FOUND THEN RETURN FALSE; END IF;
  UPDATE public.profiles
  SET xp = COALESCE(xp, 0) + reward,
      weekly_xp = COALESCE(weekly_xp, 0) + reward,
      level = FLOOR((COALESCE(xp, 0) + reward)::NUMERIC / 1000)::INTEGER + 1,
      updated_at = NOW()
  WHERE id = uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Profile not found'; END IF;
  RETURN TRUE;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.complete_lesson(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_lesson(UUID, UUID) TO service_role;

-- Monthly AI usage counters; server-side quotas are reserved through SECURITY DEFINER functions.
-- Failed AI processing attempts consume a reservation to bound provider spend.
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

-- Backfill this month's existing document counts. The max() upsert keeps reruns safe.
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

-- Atomic tutor reservation. Uploads use reserve_ai_document_usage under the same user lock.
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

-- Reserve a CSV upload alone, or an AI upload and processing slot as one transaction.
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
    DO UPDATE SET usage_count = public.ai_usage.usage_count + 1, updated_at = NOW()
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
    DO UPDATE SET usage_count = public.ai_usage.usage_count + 1, updated_at = NOW()
    WHERE public.ai_usage.usage_count < p_ai_monthly_limit
    RETURNING usage_count INTO ai_usage_count;

    IF ai_usage_count IS NULL THEN
      IF p_upload_monthly_limit IS NOT NULL THEN
        UPDATE public.ai_usage SET usage_count = usage_count - 1, updated_at = NOW()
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
