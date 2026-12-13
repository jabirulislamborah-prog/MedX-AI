-- Keep profile details private and expose only leaderboard-safe fields.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS study_year TEXT,
  ADD COLUMN IF NOT EXISTS study_goal TEXT,
  ADD COLUMN IF NOT EXISTS exam_date DATE,
  ADD COLUMN IF NOT EXISTS last_activity_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS streak_frozen BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS weekly_xp INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS squad_id UUID;

DROP POLICY IF EXISTS "Public profiles viewable for leaderboard" ON public.profiles;
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;

REVOKE SELECT, INSERT, UPDATE, DELETE ON public.profiles FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.profiles FROM authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (
  full_name, bio, medical_school, exam_target, avatar_url, avatar_config,
  onboarding_complete, study_year, study_goal, exam_date, squad_id
) ON public.profiles TO authenticated;

CREATE OR REPLACE VIEW public.leaderboard_profiles
WITH (security_barrier = true)
AS
SELECT id, full_name, xp, streak_days, level, weekly_xp, squad_id
FROM public.profiles;

REVOKE ALL ON public.leaderboard_profiles FROM anon;
GRANT SELECT ON public.leaderboard_profiles TO authenticated;

-- Lesson results and completion are written only after server-side answer checks.
REVOKE INSERT, UPDATE, DELETE ON public.lesson_progress FROM anon, authenticated;
REVOKE UPDATE ON public.lessons FROM anon, authenticated;

-- XP changes are server-only; authenticated users cannot award XP through RPC.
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

-- Award lesson XP once, only after all lesson questions have recorded progress.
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

-- Verify and record a lesson answer atomically; repeated requests cannot award XP twice.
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
