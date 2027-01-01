# AURALYPT automatic updates (v0.3.0)

## How users receive updates

AURALYPT now uses a versioned service-worker cache. When the hosted HTTPS site is updated, installed PWA users check the service-worker script on launch, when returning to the app, and every 30 minutes while open. A new version is cached, activated, and the page reloads to the new build. The small ↻ control in the app footer also lets a user check manually.

## One-time publishing setup

1. Create a GitHub repository for AURALYPT.
2. Upload the **contents** of this project folder to the repository root (so `index.html` and `.github/workflows/pages.yml` are at the root).
3. Set the repository default branch to `main`.
4. In GitHub, open **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**.
5. Push to `main`; the included workflow deploys the app to a stable GitHub Pages HTTPS URL.
6. Configure that production URL in Supabase Auth Site URL and allowed Redirect URLs, and in the Google OAuth client's authorized JavaScript origins.
7. Ask users to install AURALYPT once from the hosted HTTPS URL using Chrome's Install app option.

## Publishing future releases

For every future app update, update the version suffixes in `index.html`, `service-worker.js`, and `manifest.webmanifest`, update `CACHE_NAME` and `APP_VERSION` in `app.js`, update `update.json`, and push the new files to `main`. GitHub Actions deploys automatically. Users already using the installed hosted PWA do not download another ZIP; the service worker obtains the new files.

## Important limitation

A browser opened from `file://` cannot register a service worker. A local copy served by `run-local.bat` can test the updater, but it only sees files in that same local folder. To deliver updates to other users without ZIP downloads, use the stable hosted HTTPS PWA URL above. The ZIP is only a convenient initial developer/test package, not the long-term update channel.


## v0.3.0 Spotify playlist shortcuts
Spotify playlist shortcuts are saved in each signed-in user's private library and open externally on Spotify. This feature does not use Spotify API credentials and does not route Spotify audio through AURALYPT's YouTube player or queue.


## v0.3.2
Spotify shortcut validation now accepts both Spotify playlist and album URLs. Saved album shortcuts open on Spotify directly.


## v0.3.3
Visual refinement release. Refresh the hosted app or use Check for Updates. No database migration or new API credential is required.
