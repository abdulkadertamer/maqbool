-- Coach Agent: the server keeps the interview state, so it works without Flowise memory.
ALTER TABLE interview_sessions ADD COLUMN IF NOT EXISTS questions JSONB DEFAULT '[]'::jsonb;
ALTER TABLE interview_sessions ADD COLUMN IF NOT EXISTS status    TEXT  DEFAULT 'in_progress';  -- in_progress | done
ALTER TABLE interview_sessions ADD COLUMN IF NOT EXISTS verdict   TEXT;
ALTER TABLE interview_sessions ADD COLUMN IF NOT EXISTS language  TEXT  DEFAULT 'en';
