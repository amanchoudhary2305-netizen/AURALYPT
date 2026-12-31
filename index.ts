// AURALYPT v0.2.7 — private, authenticated, server-side YouTube playlist importer.
// YOUTUBE_API_KEY stays in Supabase Edge Function Secrets and is never sent to the browser.
// This function verifies the caller's Supabase user session with the Auth server.

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
  });
}

/** Verify the Supabase access token against Supabase Auth itself.
 * Do not rely on merely checking that an Authorization header starts with Bearer.
 * The apikey is the project's public publishable/anon key, not a secret key.
 */
async function authenticateSupabaseUser(req: Request): Promise<{ id: string } | null> {
  const authorization = req.headers.get("Authorization") || "";
  if (!/^Bearer\s+\S+$/i.test(authorization)) return null;

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const projectApiKey = req.headers.get("apikey")
    || Deno.env.get("SUPABASE_ANON_KEY")
    || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");

  if (!supabaseUrl || !projectApiKey) {
    throw new Error("Supabase Auth verification is not configured. Check the project's default SUPABASE_URL and API key settings.");
  }

  const authUrl = `${supabaseUrl.replace(/\/$/, "")}/auth/v1/user`;
  const response = await fetch(authUrl, {
    method: "GET",
    headers: {
      "apikey": projectApiKey,
      "Authorization": authorization,
      "Accept": "application/json",
    },
  });

  if (!response.ok) return null;
  const user = await response.json().catch(() => null);
  if (!user || typeof user.id !== "string" || !user.id) return null;
  return { id: user.id };
}

function getPlaylistId(value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("Paste a valid YouTube playlist URL.");
  }

  const allowedHosts = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"]);
  if (!["http:", "https:"].includes(parsed.protocol) || !allowedHosts.has(parsed.hostname)) {
    throw new Error("Only YouTube and YouTube Music playlist links are supported here.");
  }

  const id = parsed.searchParams.get("list") || "";
  if (!/^[A-Za-z0-9_-]{10,128}$/.test(id)) {
    throw new Error("This link does not contain a valid YouTube playlist ID. Use Share → Copy link.");
  }
  return id;
}

async function youtubeGet(path: string, params: Record<string, string>, apiKey: string) {
  const url = new URL(`https://youtube.googleapis.com/youtube/v3/${path}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  url.searchParams.set("key", apiKey);

  const response = await fetch(url.toString(), { headers: { "Accept": "application/json" } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const reason = body?.error?.errors?.[0]?.reason;
    if (reason === "keyInvalid") throw new Error("AURALYPT's YouTube connection is not configured correctly. Please contact support.");
    if (reason === "quotaExceeded" || reason === "dailyLimitExceeded") {
      throw new Error("AURALYPT's shared YouTube import quota has been reached for today. Please try again later.");
    }
    if (response.status === 403) throw new Error("YouTube denied this request. Check the administrator's API restrictions and playlist visibility.");
    if (response.status === 404) throw new Error("The playlist could not be found. Check the link and make sure it is public or unlisted.");
    throw new Error(body?.error?.message || `YouTube returned HTTP ${response.status}.`);
  }
  return body;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  // Auth is verified server-side against Supabase Auth. This allows the dashboard's
  // legacy-JWT gateway check to be disabled for projects using ECC/RSA signing keys.
  let user: { id: string } | null;
  try {
    user = await authenticateSupabaseUser(req);
  } catch (error) {
    console.error("AURALYPT auth configuration error:", error);
    return jsonResponse({ error: "AURALYPT authentication service is temporarily unavailable. Please try again later." }, 503);
  }
  if (!user) return jsonResponse({ error: "Your AURALYPT session is invalid or expired. Please sign in again." }, 401);

  const apiKey = Deno.env.get("YOUTUBE_API_KEY");
  if (!apiKey) {
    return jsonResponse({ error: "Playlist import is not configured yet. The AURALYPT administrator must add YOUTUBE_API_KEY to Edge Function Secrets." }, 503);
  }

  try {
    const body = await req.json().catch(() => ({}));
    const playlistUrl = typeof body?.playlistUrl === "string" ? body.playlistUrl.trim() : "";
    if (!playlistUrl || playlistUrl.length > 2048) {
      return jsonResponse({ error: "Enter a YouTube playlist link (maximum 2,048 characters)." }, 400);
    }

    const playlistId = getPlaylistId(playlistUrl);
    const playlistResponse = await youtubeGet("playlists", {
      part: "snippet,contentDetails,status",
      id: playlistId,
      maxResults: "1",
    }, apiKey);

    const sourcePlaylist = playlistResponse?.items?.[0];
    if (!sourcePlaylist) {
      return jsonResponse({ error: "Playlist not found or not publicly accessible. Private playlists need YouTube account authorization." }, 404);
    }

    const snippet = sourcePlaylist.snippet || {};
    const thumbnails = snippet.thumbnails || {};
    const thumbnail = thumbnails.maxres || thumbnails.high || thumbnails.medium || thumbnails.default || {};
    const tracks: Array<Record<string, unknown>> = [];
    let pageToken = "";
    let pageCount = 0;
    const maxPages = 10; // Up to 500 items per import to protect shared API quota.

    do {
      const params: Record<string, string> = {
        part: "snippet,contentDetails,status",
        playlistId,
        maxResults: "50",
      };
      if (pageToken) params.pageToken = pageToken;
      const page = await youtubeGet("playlistItems", params, apiKey);

      for (const item of page.items || []) {
        const videoId = item?.contentDetails?.videoId;
        if (typeof videoId !== "string" || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) continue;
        const itemSnippet = item.snippet || {};
        const itemThumbnails = itemSnippet.thumbnails || {};
        const itemThumbnail = itemThumbnails.maxres || itemThumbnails.high || itemThumbnails.medium || itemThumbnails.default || {};
        tracks.push({
          videoId,
          title: itemSnippet.title || "YouTube track",
          artist: itemSnippet.videoOwnerChannelTitle || itemSnippet.channelTitle || "",
          thumbnailUrl: itemThumbnail.url || "",
          position: Number.isInteger(itemSnippet.position) ? itemSnippet.position : tracks.length,
          privacyStatus: item.status?.privacyStatus || "",
        });
      }

      pageToken = page.nextPageToken || "";
      pageCount++;
    } while (pageToken && pageCount < maxPages);

    return jsonResponse({
      playlist: {
        id: playlistId,
        title: snippet.title || "YouTube playlist",
        description: snippet.description || "",
        channelTitle: snippet.channelTitle || "",
        thumbnailUrl: thumbnail.url || "",
        totalItems: Number(sourcePlaylist.contentDetails?.itemCount || tracks.length),
      },
      tracks,
      truncated: Boolean(pageToken),
    });
  } catch (error) {
    console.error("AURALYPT playlist import error:", error);
    return jsonResponse({ error: error instanceof Error ? error.message : "Playlist import failed." }, 400);
  }
});
