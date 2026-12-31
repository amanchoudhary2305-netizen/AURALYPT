# AURALYPT v0.2.9 deployment notes

- Serve the folder from a local HTTP server or static host; do not open `index.html` as a `file://` URL.
- For local testing use `run-local.bat` and `http://localhost:4173/`.
- Before public deployment, add the production domain to Supabase Auth Site URL / Redirect URLs and the Google OAuth client authorized origins/redirect configuration as applicable.
- Playlist import calls the authenticated Supabase Edge Function `import-youtube-playlist`. For this function only, the dashboard setting “Verify JWT with legacy secret” is OFF because the project uses ECC signing keys; the function itself verifies each incoming bearer token against Supabase Auth before using the server API key. Do not remove that in-function verification.
- Store the Google YouTube Data API key in Supabase Edge Function Secrets as `YOUTUBE_API_KEY`. It must never be put in `app.js`, `supabase-config.js`, localStorage or GitHub.
- For the server-side function, restrict the Google API key to YouTube Data API v3 and set application restriction to None (the request is server-to-server and has no browser referrer). The key is protected by being held only as a server-side secret.
- Browser Supabase config contains only the publishable key. Keep RLS enabled and never expose a Supabase `sb_secret_` / service-role key.
- Import supports public and unlisted YouTube playlist links. Private playlists require a separate YouTube OAuth authorization flow.


## Automatic end-user updates
Deploy the site to a stable HTTPS origin (GitHub Pages via the included workflow is prepared). Users install the PWA once from that URL. Future pushes to `main` deploy new static files; the versioned service worker checks and applies them automatically. See `AUTO_UPDATES.md`. A `file://` launch does not support service workers.
