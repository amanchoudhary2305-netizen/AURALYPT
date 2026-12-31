# AURALYPT v0.2.8 — Administrator setup

Complete these steps once for the AURALYPT project.

## 1. Database
The existing v0.2.6 SQL migration adds `playlists` JSONB to `public.auralypt_user_library` and enables per-user RLS. If already run successfully, do not rerun it; no database change is required for v0.2.8.

## 2. YouTube API key
Keep the key named `YOUTUBE_API_KEY` in Supabase → Edge Functions → Secrets. It must be restricted to YouTube Data API v3. Do not add it to browser files, localStorage, GitHub, or chat.

## 3. Deploy function
Deploy `supabase/functions/import-youtube-playlist/index.ts` with function name exactly `import-youtube-playlist`.

## 4. Important JWT setting for this project
This project's JWT Keys page shows current signing key `ECC (P-256)` and previous `HS256 (Shared Secret)`. The dashboard option **Verify JWT with legacy secret** only checks legacy HS256 tokens. This function now verifies the actual user's bearer token by calling the project's Supabase Auth `/auth/v1/user` endpoint.

After deploying this v0.2.8 function:
1. Open the function → Settings.
2. Turn **Verify JWT with legacy secret** OFF.
3. Save changes.

This is safe only with this v0.2.8 code deployed, because the handler performs its own real Auth verification. Do not use the old v0.2.6 function with this setting OFF: v0.2.6 only checked whether the Authorization header started with `Bearer ` and did not validate the token.

The included `supabase/config.toml` sets `verify_jwt = false` for CLI deployments so it matches this custom verification approach.

## 5. Test
1. Launch AURALYPT v0.2.8 and sign in with Google.
2. Open Import playlist and paste a public or unlisted YouTube / YouTube Music playlist URL.
3. Click Import to my library.
4. Confirm the playlist and tracks appear in the current account.
5. Sign out and sign in with another account; its library should remain separate through the `user_id` RLS policy.

Private YouTube playlists need a separate YouTube OAuth authorization flow and are not supported by this API-key importer. Each import is capped at 500 items to protect shared YouTube API quota.
