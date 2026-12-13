-- Voice (talking mascot) sessions. One row per hands-free revision session
-- with Drilly. Transcripts reuse chat_conversations/chat_messages; only
-- transcripts are stored, never audio. Server routes use the service role,
-- so this table is not client-readable or client-writable.
CREATE TABLE IF NOT EXISTS public.voice_sessions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  mode TEXT NOT NULL DEFAULT 'weak_spots'
    CHECK (mode IN ('weak_spots', 'due_cards', 'free_talk')),
  topics JSONB NOT NULL DEFAULT '[]'::jsonb,
  turn_count INTEGER NOT NULL DEFAULT 0 CHECK (turn_count >= 0),
  summary TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ
);

ALTER TABLE public.voice_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.voice_sessions FROM anon, authenticated;

CREATE INDEX IF NOT EXISTS voice_sessions_user_started_idx
  ON public.voice_sessions (user_id, started_at DESC);
