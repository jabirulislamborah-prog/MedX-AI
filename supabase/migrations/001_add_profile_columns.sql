-- =====================================================
-- Migration 001: Add missing profile columns
-- Run in Supabase SQL Editor: https://supabase.com/dashboard
-- Project: voxnalrkcdtjdythvuwj
-- =====================================================

-- avatar_config: JSON string for the profile avatar customizer
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS avatar_config TEXT;

-- onboarding_complete: tracks whether user finished onboarding flow
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS onboarding_complete BOOLEAN DEFAULT FALSE;

-- hearts: Duolingo-style lives system (resets daily)
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS hearts INTEGER DEFAULT 5;

-- email: denormalised copy of user email for profile page display
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS email TEXT;

-- Backfill email from auth.users for existing rows
UPDATE profiles p
SET email = u.email
FROM auth.users u
WHERE p.id = u.id AND p.email IS NULL;

-- Verify
SELECT column_name, data_type, column_default
FROM information_schema.columns
WHERE table_name = 'profiles'
  AND column_name IN ('avatar_config', 'onboarding_complete', 'hearts', 'email')
ORDER BY column_name;
