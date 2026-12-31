-- AURALYPT v0.2.6: store imported playlists inside the current user's private library row.
-- The existing user_id primary key + RLS policy isolates every account's tracks and playlists.
ALTER TABLE public.auralypt_user_library
  ADD COLUMN IF NOT EXISTS playlists jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.auralypt_user_library ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read their own AURALYPT library" ON public.auralypt_user_library;
CREATE POLICY "Users can read their own AURALYPT library"
  ON public.auralypt_user_library FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own AURALYPT library" ON public.auralypt_user_library;
CREATE POLICY "Users can insert their own AURALYPT library"
  ON public.auralypt_user_library FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own AURALYPT library" ON public.auralypt_user_library;
CREATE POLICY "Users can update their own AURALYPT library"
  ON public.auralypt_user_library FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.auralypt_user_library TO authenticated;
REVOKE ALL ON TABLE public.auralypt_user_library FROM anon;
