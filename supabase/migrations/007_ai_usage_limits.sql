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

-- Preserve this month's existing document usage when introducing the counters.
-- Re-running this migration never lowers a reservation or counts documents twice.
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

-- Reserve a CSV upload alone, or reserve an AI upload and AI-processing slot
-- together. On any quota denial the transaction leaves counters unchanged.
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
