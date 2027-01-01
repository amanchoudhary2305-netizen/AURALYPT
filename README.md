# AURALYPT v0.3.3

Installable music workspace with Google sign-in, per-user Supabase cloud library, YouTube embedded playback, and server-side YouTube playlist import.

## Run locally
1. Stop any old local server with Ctrl+C.
2. Extract the folder `AURALYPT_v0.3.0`.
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


## v0.3.0 — Spotify playlist shortcuts
- Users can save their own Spotify playlist link and optional label to their private AURALYPT account.
- Saved Spotify shortcuts sync in the existing per-user Supabase `playlists` field and can be removed by that user.
- **Playback opens on Spotify itself.** Spotify tracks are not added to the AURALYPT YouTube player or queue; this avoids combining Spotify streams with another streaming service.
- No Spotify Client ID, Client Secret, API key, or separate Spotify OAuth setup is needed for this shortcut feature.
- Users paste a playlist URL from Spotify → Share → Copy link. The feature accepts standard `open.spotify.com/playlist/...` links.


## v0.3.1 — OAuth redirect fix
- OAuth redirect target now preserves the current app base path, including the GitHub Pages `/AURALYPT/` project path.
- Configure Supabase Auth Site URL and Redirect URLs with the production GitHub Pages URL before testing hosted sign-in.


## v0.3.2 — Spotify playlist and album links
- Spotify shortcuts now accept both `/playlist/{id}` and `/album/{id}` links.
- Each saved item is shown as a playlist or album and opens at its canonical Spotify URL.
- Spotify playback remains external to AURALYPT's YouTube player and queue.


## v0.3.3 — visual refinement
- Refined the visual system with a restrained green accent, more consistent spacing, clearer typography and calmer panel treatment.
- Removed the external display-font dependency; the app now uses native system font stacks for a faster and more consistent interface.
- Reduced decorative animation and glow while preserving the existing brand and app behaviour.
