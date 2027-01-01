# Changelog

## v0.3.3 — 2027-01-01
- Refined typography, layout rhythm, contrast and surface hierarchy across the app.
- Reduced decorative glow, gradients and motion for a more intentional product interface.
- Removed remote Google Fonts dependency in favour of native system fonts.

# Changelog

## v0.3.2 — 2027-01-01
- Added support for saving Spotify album links as well as playlists.
- The private shortcut list labels and opens albums and playlists separately.

# Changelog

## v0.3.1 — 2027-01-01
- Fixed OAuth redirect target to preserve the GitHub Pages project base path.

## v0.3.0 — 2026-12-31
- Added private, per-account Spotify playlist shortcuts.
- Added optional custom playlist labels, validation for Spotify playlist links, one-click external open, and remove controls.
- Spotify playback remains on Spotify and is not mixed into AURALYPT's YouTube player/queue.
- No Spotify API credentials are required for this shortcut feature.
- Updated the PWA cache/version to v0.3.0 for automatic hosted updates.

## v0.2.9 — 31 December 2026
- Fixed launch splash: logo is positioned at the exact viewport center, independent of caption layout.
- Added a manual in-app update check control.
- Added service-worker versioned cache refresh, network update checks on launch/return, and safe reload when a new controller takes over.
- Added `update.json` and GitHub Pages publishing notes so hosted PWA users receive future deployments without downloading ZIP files.

# AURALYPT — Release history

- Fixes Edge Function authentication for Supabase projects using asymmetric ECC/RSA JWT signing keys.
- Edge Function verifies the caller's user access token against the Supabase Auth `/auth/v1/user` endpoint before using the server-only YouTube API key.
- The function no longer relies on the legacy HS256-only JWT gateway toggle.
- Playlist import remains per-user; browser never receives `YOUTUBE_API_KEY`.


## 0.2.8 — Session privacy, launch screen, seek bar
- Changed Supabase auth persistence to the current browser/PWA session only; legacy persistent Supabase auth token is cleared on first run after update.
- Added full-screen branded AURALYPT launch screen. The workspace stays covered until the logo is clicked.
- Added mouse/touch drag seeking and keyboard controls to the playback progress bar.
- Bumped service-worker cache and PWA start URL for the updated build.
