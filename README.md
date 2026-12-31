# AURALYPT v0.2.9

Installable music workspace with Google sign-in, per-user Supabase cloud library, YouTube embedded playback, and server-side YouTube playlist import.

## Run locally
1. Stop any old local server with Ctrl+C.
2. Extract the folder `AURALYPT_v0.2.8`.
3. Double-click `run-local.bat` (Python 3 required).
4. Open `http://localhost:4173/?auralypt=029`.
5. Hard-refresh with Ctrl+Shift+R if an old page remains cached.

## Administrator action
The database migration and `YOUTUBE_API_KEY` secret have already been set up for the v0.2.6 deployment. Deploy the updated function in `supabase/functions/import-youtube-playlist/index.ts`, then switch **Verify JWT with legacy secret** OFF in that function's Settings. The new function verifies the bearer user token directly against Supabase Auth `/auth/v1/user`; it does not trust a merely present Authorization header.

Never put `YOUTUBE_API_KEY`, Google OAuth Client Secret, Supabase `sb_secret_` or service-role credentials in browser files or GitHub.

## User privacy
Each signed-in user's playlists, tracks, favourites and queue are saved in that user's `auralypt_user_library` row. Existing RLS policies scope access to `auth.uid() = user_id`. Users paste only their own public or unlisted YouTube playlist link and never enter an API key.

Private YouTube playlists need separate YouTube OAuth authorization. Imported content is playlist/video metadata and IDs; AURALYPT uses the official YouTube embedded player and does not download audio.


## v0.2.8 account and player behaviour
- Google sign-in is stored in sessionStorage instead of persistent localStorage. Closing the app/browser session and opening a fresh session starts signed out and prompts the user to log in again. Browsers do not provide a dependable PWA-uninstall callback; session-only sign-in ensures a reinstall/fresh launch does not reuse a persistent login.
- AURALYPT opens to a branded logo launch screen. Click the logo to enter the music workspace.
- The playback progress bar supports click, mouse drag, touch drag, and keyboard seeking (arrow keys, Home, End).


## Automatic updates
- AURALYPT checks for updates through its service worker when served from localhost or an HTTPS host.
- The installed PWA automatically receives future hosted deployments; users do not need another ZIP.
- See [AUTO_UPDATES.md](AUTO_UPDATES.md) for the one-time GitHub Pages setup and future publishing workflow.
- Do not open `index.html` directly using `file://`; use `run-local.bat` for testing or the hosted HTTPS URL for installation.
