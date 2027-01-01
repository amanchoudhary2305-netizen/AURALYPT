/* AURALYPT v0.2.9 — centered launch screen and automatic PWA updates. */
(() => {
  'use strict';
  const STORE_KEY = 'auralypt-library-v1';
  const FAVORITES_KEY = 'auralypt-favorites-v1';
  const QUEUE_KEY = 'auralypt-queue-v1';
  const PLAYLISTS_KEY = 'auralypt-playlists-v1';
  const AUTH_CONFIG_KEY = 'auralypt-supabase-config-v1';
  const USER_CACHE_PREFIX = 'auralypt-user-cache-v1:';
  const GUEST_MIGRATED_KEY = 'auralypt-guest-library-migrated-v1';
  try { localStorage.removeItem('auralypt-youtube-api-key-v1'); } catch {}
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const state = {
    tracks: readStore(STORE_KEY, []), favorites: readStore(FAVORITES_KEY, []),
    queue: readStore(QUEUE_KEY, []), playlists: readStore(PLAYLISTS_KEY, []), activePlaylistId: null, activeTrackId: null, currentView: 'home',
    currentFilter: 'All', player: null, playerReady: false, progressTimer: null,
    isPlaying: false, isSeeking: false, toastTimer: null, activeMood: 'All', supabase: null, user: null, authBusy: false, cloudBusy: false, cloudPending: false, cloudTimer: null, isLoadingCloud: false, loadingUserId: null
  };

  function readStore(key, fallback) {
    try { const value = JSON.parse(localStorage.getItem(key)); return Array.isArray(value) ? value : fallback; }
    catch { return fallback; }
  }
  function currentLibrarySnapshot() {
    return {tracks: state.tracks, favorites: state.favorites, queue: state.queue, playlists: state.playlists};
  }
  function writeGuestLibrary() {
    localStorage.setItem(STORE_KEY, JSON.stringify(state.tracks));
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(state.favorites));
    localStorage.setItem(QUEUE_KEY, JSON.stringify(state.queue));
    localStorage.setItem(PLAYLISTS_KEY, JSON.stringify(state.playlists));
  }
  function writeUserCache() {
    if (!state.user) return;
    localStorage.setItem(USER_CACHE_PREFIX + state.user.id, JSON.stringify(currentLibrarySnapshot()));
  }
  function restoreGuestLibrary() {
    state.tracks = readStore(STORE_KEY, []);
    state.favorites = readStore(FAVORITES_KEY, []);
    state.queue = readStore(QUEUE_KEY, []).filter(id => state.tracks.some(track => track.id === id));
    state.playlists = readStore(PLAYLISTS_KEY, []);
    state.activePlaylistId = null;
    state.activeTrackId = null;
    state.isPlaying = false;
    try { state.player?.stopVideo(); } catch {}
  }
  function save() {
    if (state.isLoadingCloud) return;
    if (state.user) {
      writeUserCache();
      if (state.supabase) {
        clearTimeout(state.cloudTimer);
        state.cloudTimer = setTimeout(() => syncCloud(), 350);
      }
    } else {
      writeGuestLibrary();
    }
  }
  function uid() { return `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,7)}`; }
  function escapeHtml(value = '') { return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function formatTime(seconds) { if (!Number.isFinite(seconds) || seconds < 0) return '0:00'; const m = Math.floor(seconds / 60); const s = Math.floor(seconds % 60); return `${m}:${String(s).padStart(2,'0')}`; }
  function showToast(message) { const el = $('#toast'); el.textContent = message; el.classList.add('show'); clearTimeout(state.toastTimer); state.toastTimer = setTimeout(() => el.classList.remove('show'), 2500); }
  function getTrack(id) { return state.tracks.find(track => track.id === id); }
  function getActiveTrack() { return getTrack(state.activeTrackId); }
  function youtubeId(value) {
    try {
      const url = new URL(value.trim());
      if (url.hostname === 'youtu.be' || url.hostname === 'www.youtu.be') return url.pathname.split('/').filter(Boolean)[0] || null;
      if (['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com'].includes(url.hostname)) {
        if (url.pathname === '/watch') return url.searchParams.get('v');
        const parts = url.pathname.split('/').filter(Boolean);
        if (['embed','shorts','live','v'].includes(parts[0])) return parts[1] || null;
      }
      return null;
    } catch { return null; }
  }
  function youtubePlaylistId(value) {
    try {
      const url = new URL(value.trim());
      const hosts = ['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com'];
      if (!hosts.includes(url.hostname)) return null;
      const id = url.searchParams.get('list');
      if (!id) return null;
      // Accept playlist URLs, including YouTube Music. A normal watch URL with
      // a video ID is still handled as a single track before this helper is used.
      if (url.pathname === '/playlist' || !youtubeId(value)) return id;
      return null;
    } catch { return null; }
  }
  function validVideoId(id) { return typeof id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(id); }

  function setView(view) {
    const allowed = ['home','library','favorites','queue','import'];
    if (!allowed.includes(view)) return;
    state.currentView = view;
    $$('.view').forEach(section => section.classList.toggle('active', section.id === `view-${view}`));
    $$('.nav-item').forEach(button => button.classList.toggle('active', button.dataset.view === view));
    $('#pageHeading').textContent = ({home:'Discover',library:'My library',favorites:'Favorites',queue:'Play queue',import:'Import playlist'})[view];
    $('#sidebar').classList.remove('open');
    renderAll();
    if(view==='import'){
      setTimeout(()=>$('#pagePlaylistUrl').focus(),60);
    }
    window.scrollTo({top:0,behavior:'smooth'});
  }
  function openAddModal() { $('#addModal').classList.add('open'); $('#addModal').setAttribute('aria-hidden','false'); setTimeout(() => $('#youtubeUrl').focus(), 80); }
  function closeAddModal() { $('#addModal').classList.remove('open'); $('#addModal').setAttribute('aria-hidden','true'); $('#formError').textContent = ''; }

  function trackRow(track, index, options = {}) {
    const favorite = state.favorites.includes(track.id);
    const active = state.activeTrackId === track.id;
    const showRemove = options.showRemove || false;
    return `<div class="track-row" data-track-id="${escapeHtml(track.id)}">
      <div class="track-thumb">${active && state.isPlaying ? '♫' : '♪'}</div>
      <div class="track-main"><strong>${escapeHtml(track.title)}</strong><small>${escapeHtml(track.artist || 'Unknown artist')} · ${escapeHtml(track.genre || 'Other')}</small></div>
      <span class="track-tag">${track.end ? `${formatTime(track.start)}–${formatTime(track.end)}` : 'YOUTUBE'}</span>
      <button class="track-play" data-action="play" data-id="${escapeHtml(track.id)}" aria-label="Play ${escapeHtml(track.title)}">${active && state.isPlaying ? 'Ⅱ' : '▶'}</button>
      ${showRemove ? `<button class="track-action" data-action="remove-from-queue" data-id="${escapeHtml(track.id)}" aria-label="Remove from queue">×</button>` : `<button class="track-action ${favorite?'is-favorite':''}" data-action="favorite" data-id="${escapeHtml(track.id)}" aria-label="Toggle favorite">${favorite?'♥':'♡'}</button>`}
    </div>`;
  }
  function emptyState(title, description, button = true) {
    return `<div class="empty-state"><div class="empty-icon">♫</div><strong>${escapeHtml(title)}</strong><p>${escapeHtml(description)}</p>${button?'<button class="btn btn-primary btn-small" data-action="add">＋ Add a YouTube track</button>':''}</div>`;
  }
  function renderTracks(container, tracks, emptyTitle, emptyCopy, options = {}) {
    if (!tracks.length) { container.innerHTML = emptyState(emptyTitle, emptyCopy, options.add !== false); return; }
    container.innerHTML = tracks.map((track,index) => trackRow(track,index,options)).join('');
  }
  function renderAll() {
    const activePlaylist = state.playlists.find(playlist => playlist.id === state.activePlaylistId);
    const libraryBase = activePlaylist ? state.tracks.filter(track => (activePlaylist.trackIds || []).includes(track.id)) : state.tracks;
    const filtered = libraryBase.filter(track => state.currentFilter === 'All' || track.genre === state.currentFilter);
    const recent = [...state.tracks].reverse().slice(0,5);
    renderTracks($('#recentTracks'),recent,'Your library is a blank canvas.','Add a YouTube link to create your first AURALYPT track.');
    $('#recentTotal').textContent = `${state.tracks.length} TRACK${state.tracks.length === 1 ? '' : 'S'}`;
    renderTracks($('#libraryTracks'),filtered,'No tracks yet.','Add a YouTube video link. Your tracks will appear here.');
    $('#libraryTotal').textContent = `${filtered.length} TRACK${filtered.length === 1 ? '' : 'S'}`;
    const libraryHeading = $('#view-library .page-intro h1');
    if (libraryHeading) libraryHeading.innerHTML = activePlaylist ? `${escapeHtml(activePlaylist.title)} <em>playlist.</em>` : 'My <em>library.</em>';
    renderImportedPlaylists();
    renderTracks($('#favoriteTracks'),state.tracks.filter(track => state.favorites.includes(track.id)),'No favorites yet.','Tap the heart on any track to save it here.');
    const queueTracks = state.queue.map(id => getTrack(id)).filter(Boolean);
    renderTracks($('#queueTracks'),queueTracks,'Your queue is empty.','Add some tracks to your library, then queue them up.',{showRemove:true});
    $('#libraryCount').textContent = state.tracks.length;
    $('#sessionCount').textContent = `${state.queue.length} track${state.queue.length===1?'':'s'} loaded`;
    $('#sessionMood').textContent = state.activeMood === 'All' ? 'Ready when you are' : `${state.activeMood} session`;
    renderMiniQueue();
    updateNowPlaying();
    save();
  }
  function renderImportedPlaylists() {
    const container = $('#myImportedPlaylists');
    if (!container) return;
    $('#userPlaylistCount').textContent = `${state.playlists.length} PLAYLIST${state.playlists.length === 1 ? '' : 'S'}`;
    if (!state.user) {
      container.innerHTML = '<div class="my-playlists-empty">Log in to save your playlists privately to your AURALYPT account.</div>';
      return;
    }
    if (!state.playlists.length) {
      container.innerHTML = '<div class="my-playlists-empty">No playlists saved yet. Import a YouTube playlist or save a Spotify playlist link above.</div>';
      return;
    }
    container.innerHTML = state.playlists.map(playlist => {
      if (playlist.source === 'spotify' || playlist.spotifyPlaylistId || playlist.spotifyAlbumId) {
        const resourceType = playlist.spotifyResourceType || (playlist.spotifyAlbumId ? 'album' : 'playlist');
        const resourceId = playlist.spotifyResourceId || playlist.spotifyPlaylistId || playlist.spotifyAlbumId || '';
        const spotifyId = /^[A-Za-z0-9]{22}$/.test(String(resourceId)) ? String(resourceId) : '';
        const spotifyUrl = spotifyId && ['playlist', 'album'].includes(resourceType) ? `https://open.spotify.com/${resourceType}/${spotifyId}` : '';
        const itemLabel = resourceType === 'album' ? 'Spotify album' : 'Spotify playlist';
        return `<article class="imported-playlist-card"><div class="imported-playlist-art spotify-playlist-art">S</div><div class="imported-playlist-copy"><strong>${escapeHtml(playlist.title || itemLabel)}</strong><small>${escapeHtml(itemLabel)} · Opens in Spotify</small></div>${spotifyUrl ? `<a class="btn btn-outline btn-small" href="${spotifyUrl}" target="_blank" rel="noopener noreferrer">Open Spotify ↗</a>` : ''}<button class="playlist-remove-button" type="button" data-action="remove-spotify-playlist" data-id="${escapeHtml(playlist.id)}" aria-label="Remove Spotify shortcut">×</button></article>`;
      }
      const count = Array.isArray(playlist.trackIds) ? playlist.trackIds.length : 0;
      const subtitle = `${count} track${count === 1 ? '' : 's'} · YouTube`;
      return `<article class="imported-playlist-card"><div class="imported-playlist-art">♫</div><div class="imported-playlist-copy"><strong>${escapeHtml(playlist.title || 'YouTube playlist')}</strong><small>${escapeHtml(subtitle)}</small></div><button class="btn btn-outline btn-small" data-action="view-playlist" data-id="${escapeHtml(playlist.id)}">View tracks</button></article>`;
    }).join('');
  }

  function renderMiniQueue() {
    const upcoming = state.queue.filter(id => id !== state.activeTrackId).map(id => getTrack(id)).filter(Boolean).slice(0,4);
    $('#miniQueue').innerHTML = upcoming.length ? upcoming.map((track,index)=>`<div class="mini-queue-item"><span class="mini-q-num">0${index+1}</span><div class="mini-q-copy"><strong>${escapeHtml(track.title)}</strong><small>${escapeHtml(track.artist || 'Unknown artist')}</small></div><button class="quiet-button" data-action="play" data-id="${escapeHtml(track.id)}">▶</button></div>`).join('') : '<div class="mini-empty">Your next tracks will show up here.</div>';
  }
  function updateNowPlaying() {
    const track = getActiveTrack();
    $('#nowTitle').textContent = track?.title || 'Nothing playing';
    $('#nowArtist').textContent = track ? (track.artist || 'Unknown artist') : 'Your queue is waiting';
    $('#nowCover').textContent = track ? '♫' : '♪';
    $('#nowFavorite').textContent = track && state.favorites.includes(track.id) ? '♥' : '♡';
    $('#nowFavorite').classList.toggle('is-favorite',!!track && state.favorites.includes(track.id));
    $('#playPause').textContent = state.isPlaying ? 'Ⅱ' : '▶';
    $('#playerPlaceholder').style.display = track ? 'none' : 'flex';
    $('#youtubePlayer').style.display = track ? 'block' : 'none';
    $('#sessionMood').textContent = track ? `${track.genre} session` : (state.activeMood === 'All' ? 'Ready when you are' : `${state.activeMood} session`);
  }

  function ensureQueue(trackId) { if (!state.queue.includes(trackId)) state.queue.push(trackId); }
  function playTrack(trackId, autoplay = true) {
    const track = getTrack(trackId); if (!track) return;
    ensureQueue(trackId); state.activeTrackId = trackId; state.isPlaying = autoplay; renderAll();
    $('#nowTitle').textContent = track.title;
    if (!state.playerReady) { showToast('Loading YouTube player…'); return; }
    try {
      const options = {videoId:track.videoId, startSeconds:Number(track.start)||0};
      if (track.end && Number(track.end) > Number(track.start||0)) options.endSeconds = Number(track.end);
      if (autoplay) state.player.loadVideoById(options); else state.player.cueVideoById(options);
      showToast(autoplay ? `Playing ${track.title}` : `Ready: ${track.title}`);
    } catch (error) { console.error(error); showToast('Could not load this YouTube video.'); }
  }
  function playQueue() {
    const first = state.queue.map(id => getTrack(id)).find(Boolean);
    if (!first) { showToast('Add tracks to your queue first.'); openAddModal(); return; }
    playTrack(first.id,true);
  }
  function nextTrack() {
    const queue = state.queue.filter(id => getTrack(id));
    if (!queue.length) { state.activeTrackId = null; state.isPlaying = false; renderAll(); return; }
    const index = queue.indexOf(state.activeTrackId);
    const nextIndex = index < 0 ? 0 : index + 1;
    if (nextIndex >= queue.length) {
      state.activeTrackId = null; state.isPlaying = false;
      try { state.player?.stopVideo(); } catch {}
      renderAll(); showToast('You reached the end of your set.'); return;
    }
    playTrack(queue[nextIndex],true);
  }
  function previousTrack() {
    const queue = state.queue.filter(id => getTrack(id)); if (!queue.length) return;
    const index = queue.indexOf(state.activeTrackId); const previousId = queue[(index - 1 + queue.length) % queue.length]; playTrack(previousId,true);
  }
  function togglePlayPause() {
    if (!state.activeTrackId) { playQueue(); return; }
    if (!state.playerReady) { showToast('YouTube player is still loading.'); return; }
    if (state.isPlaying) { state.player.pauseVideo(); state.isPlaying=false; }
    else { state.player.playVideo(); state.isPlaying=true; }
    renderAll();
  }
  function toggleFavorite(trackId) {
    if (state.favorites.includes(trackId)) state.favorites = state.favorites.filter(id=>id!==trackId);
    else state.favorites.push(trackId);
    renderAll();
  }
  function removeFromQueue(trackId) {
    state.queue = state.queue.filter(id => id !== trackId);
    renderAll(); showToast('Removed from queue.');
  }
  function removeTrack(trackId) {
    state.tracks = state.tracks.filter(track=>track.id!==trackId);
    state.queue = state.queue.filter(id=>id!==trackId);
    state.favorites = state.favorites.filter(id=>id!==trackId);
    state.playlists = state.playlists.map(playlist => ({...playlist, trackIds:(playlist.trackIds||[]).filter(id=>id!==trackId)}));
    if (state.activeTrackId===trackId) { state.activeTrackId=null; state.isPlaying=false; try{state.player?.stopVideo();}catch{} }
    renderAll(); showToast('Track removed.');
  }
  function shuffleQueue() {
    if (state.queue.length < 2) { showToast('Add at least two tracks to shuffle.'); return; }
    for (let i=state.queue.length-1;i>0;i--) { const j=Math.floor(Math.random()*(i+1)); [state.queue[i],state.queue[j]]=[state.queue[j],state.queue[i]]; }
    renderAll(); showToast('Queue shuffled.');
  }
  function setMood(mood) {
    state.activeMood = mood; state.currentFilter = mood; setView('library');
    $$('.filter-pill').forEach(button=>button.classList.toggle('active',button.dataset.filter===mood));
    const filtered = state.tracks.filter(track=>track.genre===mood);
    if (!filtered.length) showToast(`No ${mood} tracks yet. Add your first one.`);
  }

  $('#addTrackForm').addEventListener('submit',event=>{
    event.preventDefault(); $('#formError').textContent='';
    const url=$('#youtubeUrl').value.trim(), videoId=youtubeId(url), title=$('#trackTitle').value.trim();
    const start=Number($('#trackStart').value||0), endValue=$('#trackEnd').value.trim(), end=endValue===''?null:Number(endValue);
    if (!validVideoId(videoId)) {
      const playlistId = youtubePlaylistId(url);
      if (playlistId) {
        // User pasted a playlist into Add Track: send it to the real playlist importer.
        closeAddModal();
        $('#pagePlaylistUrl').value = `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`;
        $('#pageImportError').textContent = '';
        $('#pageImportProgress').textContent = 'Playlist detected. Sign in and import it into your private AURALYPT library.';
        setView('import');
        return;
      }
      $('#formError').textContent='Enter a YouTube video link, or use a playlist link from youtube.com/playlist or music.youtube.com/playlist.';
      return;
    }
    const displayTitle = title || 'YouTube track';
    if (!Number.isFinite(start)||start<0||start>86400) { $('#formError').textContent='Start time must be between 0 and 86400 seconds.'; return; }
    if (end!==null && (!Number.isFinite(end)||end<=start||end>86400)) { $('#formError').textContent='End time must be greater than the start time.'; return; }
    if (state.tracks.some(track=>track.videoId===videoId)) { $('#formError').textContent='This YouTube video is already in your library.'; return; }
    const track={id:uid(),videoId,title:displayTitle,artist:$('#trackArtist').value.trim(),genre:$('#trackGenre').value,start,end,addedAt:new Date().toISOString()};
    state.tracks.push(track); state.queue.push(track.id); renderAll(); closeAddModal(); event.target.reset(); $('#trackStart').value='0'; setView('library'); showToast('Track added to your library and queue.');
  });

  document.addEventListener('click',event=>{
    const action=event.target.closest('[data-action]');
    if(action){const id=action.dataset.id; if(action.dataset.action==='play') playTrack(id,true); if(action.dataset.action==='favorite') toggleFavorite(id); if(action.dataset.action==='remove') removeTrack(id); if(action.dataset.action==='remove-from-queue') removeFromQueue(id); if(action.dataset.action==='add') openAddModal(); if(action.dataset.action==='view-playlist'){state.activePlaylistId=id;state.currentFilter='All';setView('library');} if(action.dataset.action==='remove-spotify-playlist'){state.playlists=state.playlists.filter(item=>item.id!==id || item.source!=='spotify');save();renderImportedPlaylists();showToast('Spotify playlist shortcut removed.');}}
    const view=event.target.closest('[data-go]');
    if(view){const target=view.dataset.go;if(target)setView(target);}
  });
  $$('.nav-item').forEach(button=>button.addEventListener('click',()=>{if(button.dataset.view==='library')state.activePlaylistId=null;setView(button.dataset.view);}));
  $$('#moodNav button').forEach(button=>button.addEventListener('click',()=>setMood(button.dataset.filter)));
  $$('#moodGrid button').forEach(button=>button.addEventListener('click',()=>setMood(button.dataset.mood)));
  $$('#filterPills button').forEach(button=>button.addEventListener('click',()=>{state.activePlaylistId=null;state.currentFilter=button.dataset.filter;$$('#filterPills button').forEach(item=>item.classList.toggle('active',item===button));renderAll();}));
  ['#sidebarAdd','#topAdd','#heroAdd','#collectionAdd','#playerAdd','#libraryAdd'].forEach(selector=>$(selector).addEventListener('click',openAddModal));
  $('#heroBuild').addEventListener('click',()=>{const mood=state.activeMood==='All'?'Party':state.activeMood;const matching=state.tracks.filter(track=>track.genre===mood);if(!matching.length){showToast(`Add tracks to your ${mood} set first.`);openAddModal();return;}state.queue=matching.map(track=>track.id);renderAll();playQueue();});
  $('#closeModal').addEventListener('click',closeAddModal);
  $('#addModal').addEventListener('click',event=>{if(event.target===$('#addModal'))closeAddModal();});
  $('#mobileMenu').addEventListener('click',()=>$('#sidebar').classList.toggle('open'));
  $('#playPause').addEventListener('click',togglePlayPause);$('#nextTrack').addEventListener('click',nextTrack);$('#previousTrack').addEventListener('click',previousTrack);
  $('#playerShuffle').addEventListener('click',shuffleQueue);$('#queueShuffle').addEventListener('click',shuffleQueue);$('#queuePlay').addEventListener('click',playQueue);
  $('#clearQueue').addEventListener('click',()=>{state.queue=[];state.activeTrackId=null;state.isPlaying=false;try{state.player?.stopVideo();}catch{}renderAll();showToast('Queue cleared.');});
  $('#nowFavorite').addEventListener('click',()=>{if(state.activeTrackId)toggleFavorite(state.activeTrackId);});
  $('#searchInput').addEventListener('input',event=>{
    const query=event.target.value.trim().toLowerCase(); if(!query){if(state.currentView==='library'){state.currentFilter='All';renderAll();}return;}
    state.activePlaylistId=null; setView('library'); state.currentFilter='All'; $$('#filterPills button').forEach(button=>button.classList.toggle('active',button.dataset.filter==='All'));
    const results=state.tracks.filter(track=>[track.title,track.artist,track.genre].join(' ').toLowerCase().includes(query));
    renderTracks($('#libraryTracks'),results,'No matches found.','Try a different track name, artist, or genre.',{add:false});
  });
  document.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();$('#searchInput').focus();}if(event.key==='Escape')closeAddModal();});


  // Account, cloud sync, playlist import and contact integrations.
  const openModal = id => { const el=$('#'+id); el.classList.add('open'); el.setAttribute('aria-hidden','false'); };
  const closeModal = id => { const el=$('#'+id); if(el){el.classList.remove('open');el.setAttribute('aria-hidden','true');} };
  const getAuthConfig = () => window.AURALYPT_SUPABASE_CONFIG || (() => { try{return JSON.parse(localStorage.getItem(AUTH_CONFIG_KEY)||'null');}catch{return null;} })();
  function showAuthError(message){$('#authError').textContent=message||'';}
  async function ensureSupabaseSdk(){
    if(window.supabase?.createClient)return;
    const sources=[
      'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2',
      'https://unpkg.com/@supabase/supabase-js@2'
    ];
    for(const src of sources){
      try{
        await new Promise((resolve,reject)=>{
          const script=document.createElement('script');
          const timer=setTimeout(()=>reject(new Error('Supabase library load timed out.')),12000);
          script.src=src;script.async=true;
          script.onload=()=>{clearTimeout(timer);resolve();};
          script.onerror=()=>{clearTimeout(timer);reject(new Error('Could not load Supabase library.'));};
          document.head.appendChild(script);
        });
        if(window.supabase?.createClient)return;
      }catch(error){console.warn('Supabase SDK CDN fallback:',src,error);}
    }
    throw new Error('Supabase sign-in library could not load. Check your internet connection, disable script blockers for localhost, and refresh.');
  }
  function renderAccount(){
    const signed=!!state.user;
    const displayName=state.user?.user_metadata?.full_name||state.user?.email?.split('@')[0]||'Account';
    $('#accountLabel').textContent=signed?displayName:'Account';
    $('#headerLogin').classList.toggle('hidden',signed);
    $('#headerSignUp').classList.toggle('hidden',signed);
    $('#accountButton').classList.toggle('hidden',!signed);
    const avatar=$('#accountButton .account-avatar');
    if(avatar) avatar.textContent=signed?displayName.trim().charAt(0).toUpperCase():'A';
    $('#authStrip').classList.toggle('hidden',signed);
    $('#signedInPanel').classList.toggle('hidden',!signed);
    $('#signedOutPanel').classList.toggle('hidden',signed);
    if(signed){
      $('#profileName').textContent=state.user.user_metadata?.full_name||'Signed in';
      $('#profileEmail').textContent=state.user.email||'';
      $('#authStatus').textContent='Your AURALYPT account is connected. Cloud sync is active.';
    } else {
      $('#authStatus').textContent='Sign in with Google to sync your AURALYPT library across devices.';
    }
  }
  async function connectSupabase(config){
    await ensureSupabaseSdk();
    if(!config?.url||!config?.key) throw new Error('AURALYPT Supabase configuration is missing.');
    if(!state.supabase){
      // Migration: remove the old persistent localStorage session created by earlier builds.
      // AURALYPT now keeps authentication only in the current browser/PWA session.
      try {
        const projectRef = new URL(config.url).hostname.split('.')[0];
        localStorage.removeItem(`sb-${projectRef}-auth-token`);
      } catch {}
      state.supabase=window.supabase.createClient(config.url,config.key,{
        auth:{
          storage:window.sessionStorage,
          storageKey:'auralypt-auth-session-v0.2.8',
          persistSession:true,
          autoRefreshToken:true,
          detectSessionInUrl:true,
          flowType:'pkce'
        }
      });
    }
    const {data,error}=await state.supabase.auth.getSession();
    if(error) throw error;
    state.user=data.session?.user||null;
    state.supabase.auth.onAuthStateChange((_event,session)=>{
      const oldId=state.user?.id||null;
      const nextUser=session?.user||null;
      const nextId=nextUser?.id||null;
      state.user=nextUser;
      renderAccount();
      if(nextId && nextId!==oldId){
        const allowGuestImport=!oldId && !localStorage.getItem(GUEST_MIGRATED_KEY);
        if (oldId && oldId !== nextId) {
          // Clear the previous account's in-memory library before loading the next account.
          state.isLoadingCloud=true; state.loadingUserId=nextId;
          state.tracks=[]; state.favorites=[]; state.queue=[]; state.playlists=[]; state.activePlaylistId=null;
          renderAll();
        }
        // Defer Supabase queries until the auth callback has returned.
        setTimeout(()=>loadCloud({allowGuestImport}),0);
      } else if(!nextId && oldId){
        restoreGuestLibrary();
        renderAll();
        showToast('Signed out. Your local guest library is still available.');
      }
    });
    renderAccount();
    if(state.user) await loadCloud({allowGuestImport:!localStorage.getItem(GUEST_MIGRATED_KEY)});
  }
  async function loadCloud({allowGuestImport=false}={}){
    if(!state.user||!state.supabase)return;
    const userId=state.user.id;
    state.isLoadingCloud=true; state.loadingUserId=userId;
    const {data,error}=await state.supabase.from('auralypt_user_library')
      .select('tracks,favorites,queue,playlists').eq('user_id',userId).maybeSingle();
    if(state.user?.id!==userId){
      if(state.loadingUserId===userId){state.isLoadingCloud=false;state.loadingUserId=null;}
      return;
    }
    if(error){
      const cache=localStorage.getItem(USER_CACHE_PREFIX+userId);
      if(cache){try{const saved=JSON.parse(cache);state.tracks=Array.isArray(saved.tracks)?saved.tracks:[];state.favorites=Array.isArray(saved.favorites)?saved.favorites:[];state.queue=Array.isArray(saved.queue)?saved.queue:[];state.playlists=Array.isArray(saved.playlists)?saved.playlists:[];}catch{}}
      console.warn('AURALYPT cloud load:',error);
      state.isLoadingCloud=false; state.loadingUserId=null;
      renderAll();
      showToast('Could not load cloud library. Local account cache is preserved.');
      return;
    }
    if(data){
      state.tracks=Array.isArray(data.tracks)?data.tracks:[];
      state.favorites=Array.isArray(data.favorites)?data.favorites:[];
      const validIds=new Set(state.tracks.map(track=>track.id));
      state.queue=(Array.isArray(data.queue)?data.queue:[]).filter(id=>validIds.has(id));
      state.playlists=Array.isArray(data.playlists)?data.playlists:[];
      state.activePlaylistId=null;
      localStorage.setItem(GUEST_MIGRATED_KEY,'1');
    } else {
      const cache=localStorage.getItem(USER_CACHE_PREFIX+userId);
      if(cache){
        try{const saved=JSON.parse(cache);state.tracks=Array.isArray(saved.tracks)?saved.tracks:[];state.favorites=Array.isArray(saved.favorites)?saved.favorites:[];state.queue=Array.isArray(saved.queue)?saved.queue:[];state.playlists=Array.isArray(saved.playlists)?saved.playlists:[];}
        catch{state.tracks=[];state.favorites=[];state.queue=[];state.playlists=[];}
      } else if(!allowGuestImport){
        state.tracks=[];state.favorites=[];state.queue=[];state.playlists=[];
      }
      // On the first account sign-in only, migrate the existing guest library to that account.
      if(allowGuestImport)localStorage.setItem(GUEST_MIGRATED_KEY,'1');
    }
    state.isLoadingCloud=false; state.loadingUserId=null;
    writeUserCache();
    renderAll();
    await syncCloud();
    showToast('Your AURALYPT cloud library is synced.');
  }
  async function syncCloud(){
    if(!state.user||!state.supabase)return;
    if(state.cloudBusy){state.cloudPending=true;return;}
    state.cloudBusy=true;
    try{
      do{
        state.cloudPending=false;
        const userId=state.user?.id;
        if(!userId)break;
        const payload={user_id:userId,tracks:state.tracks,favorites:state.favorites,queue:state.queue,playlists:state.playlists,updated_at:new Date().toISOString()};
        const {error}=await state.supabase.from('auralypt_user_library').upsert(payload,{onConflict:'user_id'});
        if(error)throw error;
        if(state.user?.id!==userId)break;
      }while(state.cloudPending);
    }catch(error){console.warn('AURALYPT cloud sync:',error);showToast('Cloud save failed. Your local account copy is preserved.');}
    finally{state.cloudBusy=false;}
  }
  function openAccountFor(intent){
    showAuthError('');
    $('#authStatus').textContent=intent==='signup'
      ? 'Create your free AURALYPT account with Google. Your first Google sign-in creates your account.'
      : 'Welcome back. Continue with the Google account connected to your music library.';
    openModal('accountModal');
  }
  async function startGoogleAuth(button, intent){
    if(state.authBusy)return;
    state.authBusy=true;
    showAuthError('');
    const signIn=$('#googleSignIn'), signUp=$('#googleSignUp');
    [signIn,signUp].forEach(item=>{item.disabled=true;});
    const originalSignIn='<span class="google-glyph">G</span> Log in with Google';
    const originalSignUp='<span class="google-glyph">G</span> Create account with Google';
    button.textContent=intent==='signup'?'Creating your account…':'Opening Google sign-in…';
    $('#authStatus').textContent='Connecting securely to Google. This page will redirect to Google to continue.';
    try{
      const config=getAuthConfig();
      if(!config?.url||!config?.key)throw new Error('Supabase configuration is missing from this build. Check supabase-config.js.');
      if(!state.supabase)await connectSupabase(config);
      if(!state.supabase)throw new Error('Could not initialize Supabase. Refresh the page and try again.');
      const redirectTo=new URL('./',window.location.href).toString();
      const {data,error}=await state.supabase.auth.signInWithOAuth({
        provider:'google',
        options:{redirectTo,queryParams:{prompt:'select_account'},skipBrowserRedirect:true}
      });
      if(error)throw error;
      if(!data?.url)throw new Error('Supabase did not return a Google sign-in URL. Check that Google is enabled in Supabase Authentication → Sign In / Providers.');
      showToast('Opening Google sign-in…');
      window.location.assign(data.url);
    }catch(error){
      console.error('AURALYPT Google authentication:',error);
      showAuthError(error.message||'Google authentication could not start.');
      $('#authStatus').textContent='We could not start Google sign-in. See the message below.';
      [signIn,signUp].forEach(item=>{item.disabled=false;});
      signIn.innerHTML=originalSignIn;
      signUp.innerHTML=originalSignUp;
      state.authBusy=false;
    }
  }
  function launchAuthIntent(intent){
    openAccountFor(intent);
    startGoogleAuth(intent==='signup'?$('#googleSignUp'):$('#googleSignIn'),intent);
  }
  // Header and banner actions start Google OAuth immediately (one click).
  $('#headerLogin').addEventListener('click',()=>launchAuthIntent('signin'));
  $('#headerSignUp').addEventListener('click',()=>launchAuthIntent('signup'));
  $('#authStripSignIn').addEventListener('click',()=>launchAuthIntent('signin'));
  $('#authStripSignUp').addEventListener('click',()=>launchAuthIntent('signup'));
  $('#accountButton').addEventListener('click',()=>{showAuthError('');openModal('accountModal');});
  $('#googleSignIn').addEventListener('click',()=>startGoogleAuth($('#googleSignIn'),'signin'));
  $('#googleSignUp').addEventListener('click',()=>startGoogleAuth($('#googleSignUp'),'signup'));
  $('#signOutButton').addEventListener('click',async()=>{
    try{if(state.supabase)await state.supabase.auth.signOut();}catch(error){showAuthError(error.message||'Sign out failed.');}
    state.user=null;restoreGuestLibrary();renderAccount();renderAll();showToast('Signed out. Your local guest library remains available.');
  });
  async function initAuth(){
    const config=getAuthConfig();
    if(config){
      try{await connectSupabase(config);}
      catch(error){console.warn('AURALYPT Supabase initialization:',error);showAuthError(error.message||'Could not connect to AURALYPT cloud services.');}
    } else {
      showAuthError('Supabase configuration was not found.');
    }
    renderAccount();
  }

  // Spotify support is a private playlist shortcut. Playback always opens on Spotify itself.
  $('#spotifySaveForm').addEventListener('submit', event => {
    event.preventDefault();
    const url = $('#spotifyPlaylistUrl').value.trim();
    const label = $('#spotifyPlaylistName').value.trim();
    const errorEl = $('#spotifySaveError');
    const progressEl = $('#spotifySaveProgress');
    errorEl.textContent = '';
    progressEl.textContent = '';

    if (!state.user) {
      errorEl.textContent = 'Please log in with Google first. Spotify playlist shortcuts are saved privately to your AURALYPT account.';
      openAccountFor('signin');
      return;
    }
    if (!state.supabase) {
      errorEl.textContent = 'AURALYPT cloud is not connected. Refresh the page and sign in again.';
      return;
    }

    let spotifyResourceId = '';
    let spotifyResourceType = '';
    try {
      const parsed = new URL(url);
      if (!['http:', 'https:'].includes(parsed.protocol) || !['open.spotify.com', 'www.open.spotify.com'].includes(parsed.hostname.toLowerCase())) {
        throw new Error('Paste a Spotify playlist or album link copied from Spotify → Share → Copy link.');
      }
      const segments = parsed.pathname.split('/').filter(Boolean);
      if (segments[0] && /^intl-[a-z]{2}(?:-[a-z]{2})?$/i.test(segments[0])) segments.shift();
      spotifyResourceType = ['playlist', 'album'].includes(segments[0]) ? segments[0] : '';
      spotifyResourceId = segments[1] || '';
      if (!spotifyResourceType || !/^[A-Za-z0-9]{22}$/.test(spotifyResourceId)) {
        throw new Error('This link is not a supported Spotify playlist or album. Copy its link using Spotify → Share → Copy link.');
      }
    } catch (error) {
      errorEl.textContent = error.message || 'Enter a valid Spotify playlist or album link.';
      return;
    }

    const resourceLabel = spotifyResourceType === 'album' ? 'Spotify album' : 'Spotify playlist';
    const spotifyUrl = `https://open.spotify.com/${spotifyResourceType}/${spotifyResourceId}`;
    const playlistRecord = {
      id: `spotify_${spotifyResourceType}_${spotifyResourceId}`,
      source: 'spotify',
      spotifyResourceType,
      spotifyResourceId,
      ...(spotifyResourceType === 'playlist' ? { spotifyPlaylistId: spotifyResourceId } : { spotifyAlbumId: spotifyResourceId }),
      title: label || resourceLabel,
      sourceUrl: spotifyUrl,
      importedAt: new Date().toISOString()
    };
    const existingIndex = state.playlists.findIndex(item =>
      item.source === 'spotify' &&
      (item.spotifyResourceType || (item.spotifyAlbumId ? 'album' : 'playlist')) === spotifyResourceType &&
      (item.spotifyResourceId || item.spotifyPlaylistId || item.spotifyAlbumId) === spotifyResourceId
    );
    if (existingIndex >= 0) state.playlists[existingIndex] = playlistRecord;
    else state.playlists.unshift(playlistRecord);

    save();
    renderImportedPlaylists();
    $('#spotifySaveForm').reset();
    progressEl.textContent = 'Saved to your private AURALYPT account. Open it on Spotify to listen.';
    showToast('Spotify shortcut saved to your account.');
  });

  // Playlist imports use a server-side Edge Function. Users never enter or see the shared API key.
  $('#playlistImportForm').addEventListener('submit', async event => {
    event.preventDefault();
    const url = $('#pagePlaylistUrl').value.trim();
    const errorEl = $('#pageImportError');
    const progressEl = $('#pageImportProgress');
    const button = $('#pageImportButton');
    errorEl.textContent = '';
    progressEl.textContent = '';

    let playlistId = null;
    try {
      const parsed = new URL(url);
      const allowedHosts = ['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com'];
      if (!['http:','https:'].includes(parsed.protocol) || !allowedHosts.includes(parsed.hostname)) {
        throw new Error('Paste a valid YouTube or YouTube Music playlist link.');
      }
      playlistId = parsed.searchParams.get('list');
      if (!playlistId) throw new Error('This link does not contain a playlist ID. Copy the playlist link using Share → Copy link.');
    } catch (error) {
      errorEl.textContent = error.message || 'Enter a valid YouTube playlist URL.';
      return;
    }

    if (!state.user) {
      errorEl.textContent = 'Please log in with Google first. Your imported playlists are saved privately to your AURALYPT account.';
      openAccountFor('signin');
      return;
    }
    if (!state.supabase) {
      errorEl.textContent = 'AURALYPT cloud is not connected. Refresh the page and sign in again.';
      return;
    }

    button.disabled = true;
    button.textContent = 'Importing your playlist…';
    progressEl.textContent = 'Connecting securely to AURALYPT…';
    try {
      const { data, error } = await state.supabase.functions.invoke('import-youtube-playlist', {
        body: { playlistUrl: url }
      });
      if (error) {
        let detail = error.message || 'The secure playlist import service could not be reached.';
        if (error.context && typeof error.context.json === 'function') {
          try { const body = await error.context.json(); if (body?.error) detail = body.error; } catch {}
        }
        if (/401|jwt|unauthor/i.test(detail)) detail = 'Your session has expired. Log in again and retry.';
        if (/404|not found/i.test(detail)) detail = 'Playlist import service is not deployed yet. Ask the AURALYPT administrator to deploy the included Supabase Edge Function.';
        throw new Error(detail);
      }
      if (!data || !data.playlist || !Array.isArray(data.tracks)) {
        throw new Error('The import service returned an unexpected response. Please try again.');
      }

      const playlist = data.playlist;
      const existingByVideoId = new Map(state.tracks.map(track => [track.videoId, track]));
      const playlistTrackIds = [];
      let added = 0;
      let skipped = 0;
      for (const item of data.tracks) {
        const videoId = item.videoId;
        if (!validVideoId(videoId)) { skipped++; continue; }
        if (item.title === 'Private video' || item.title === 'Deleted video') { skipped++; continue; }
        let track = existingByVideoId.get(videoId);
        if (!track) {
          track = {
            id: uid(), videoId,
            title: item.title || 'YouTube track',
            artist: item.artist || playlist.channelTitle || '',
            genre: 'Other', start: 0, end: null,
            thumbnailUrl: item.thumbnailUrl || '',
            sourcePlaylistId: playlist.id,
            addedAt: new Date().toISOString()
          };
          state.tracks.push(track);
          existingByVideoId.set(videoId, track);
          added++;
        } else {
          skipped++;
        }
        playlistTrackIds.push(track.id);
        if (!state.queue.includes(track.id)) state.queue.push(track.id);
      }

      const playlistRecord = {
        id: `pl_${playlist.id}`,
        youtubePlaylistId: playlist.id,
        title: playlist.title || 'YouTube playlist',
        description: playlist.description || '',
        channelTitle: playlist.channelTitle || '',
        thumbnailUrl: playlist.thumbnailUrl || '',
        sourceUrl: url,
        trackIds: [...new Set(playlistTrackIds)],
        importedAt: new Date().toISOString(),
        truncated: Boolean(data.truncated)
      };
      const existingPlaylistIndex = state.playlists.findIndex(item => item.youtubePlaylistId === playlist.id);
      if (existingPlaylistIndex >= 0) state.playlists[existingPlaylistIndex] = playlistRecord;
      else state.playlists.unshift(playlistRecord);

      state.activePlaylistId = null;
      save();
      renderAll();
      setView('library');
      const suffix = data.truncated ? ' The playlist is large; only the first batch was imported.' : '';
      showToast(`${playlistRecord.title}: ${added} new tracks added to your account.${suffix}`);
      progressEl.textContent = `Finished: ${playlistRecord.trackIds.length} playlist tracks linked to your account; ${added} new library tracks added.`;
      if (data.truncated) progressEl.textContent += ' Import was capped at 500 items for quota protection.';
    } catch (error) {
      console.error('AURALYPT playlist import:', error);
      errorEl.textContent = error.message || 'Playlist import failed. Check the link and try again.';
      progressEl.textContent = '';
    } finally {
      button.disabled = false;
      button.innerHTML = 'Import to my library <span>↗</span>';
    }
  });
  $('#contactOpen').addEventListener('click',()=>openModal('contactModal'));
  $('#contactForm').addEventListener('submit',event=>{
    event.preventDefault();
    const name=$('#contactName').value.trim(),email=$('#contactEmail').value.trim(),message=$('#contactMessage').value.trim();
    const subject=encodeURIComponent('AURALYPT support request');
    const body=encodeURIComponent(`Name: ${name}\nEmail: ${email}\n\n${message}`);
    window.location.href=`mailto:?subject=${subject}&body=${body}`;
    showToast('Your email app is opening.');closeModal('contactModal');
  });
  $$('[data-close]').forEach(button=>button.addEventListener('click',()=>closeModal(button.dataset.close)));
  ['accountModal','contactModal'].forEach(id=>$('#'+id).addEventListener('click',event=>{if(event.target.id===id)closeModal(id);}));
  // PWA updater: once hosted on HTTPS, users receive future deployments without ZIP downloads.
  const APP_VERSION = '0.3.2';
  const checkUpdatesButton = $('#checkUpdates');
  function compareVersionStrings(a, b) {
    const left=String(a||'0').split('.').map(Number), right=String(b||'0').split('.').map(Number);
    for(let i=0;i<Math.max(left.length,right.length);i++){
      const diff=(left[i]||0)-(right[i]||0);
      if(diff!==0)return diff>0?1:-1;
    }
    return 0;
  }
  async function checkForAppUpdates({manual=true}={}) {
    if(checkUpdatesButton) checkUpdatesButton.disabled=true;
    try {
      if(!('serviceWorker' in navigator) || !(location.protocol==='https:' || location.hostname==='localhost')) {
        if(manual) showToast('Updates require the hosted HTTPS AURALYPT app or localhost.');
        return;
      }
      const response=await fetch(`./update.json?check=${Date.now()}`,{cache:'no-store'});
      if(!response.ok) throw new Error(`Update check returned ${response.status}`);
      const manifest=await response.json();
      if(compareVersionStrings(manifest.version,APP_VERSION)>0) {
        showToast(`AURALYPT ${manifest.version} found. Applying update…`);
      }
      const registration=await navigator.serviceWorker.getRegistration();
      if(!registration) {
        if(manual) showToast('Update service is not installed yet. Reopen AURALYPT from its HTTPS address.');
        return;
      }
      await registration.update();
      if(registration.waiting) registration.waiting.postMessage({type:'SKIP_WAITING'});
      else if(manual && compareVersionStrings(manifest.version,APP_VERSION)<=0) showToast('AURALYPT is up to date.');
      else if(manual) showToast('Checking for the latest AURALYPT version…');
    } catch(error) {
      console.warn('AURALYPT update check:',error);
      if(manual) showToast('Could not check updates. Check your internet connection.');
    } finally {
      if(checkUpdatesButton) checkUpdatesButton.disabled=false;
    }
  }
  if(checkUpdatesButton) checkUpdatesButton.addEventListener('click',()=>checkForAppUpdates({manual:true}));
  if('serviceWorker' in navigator && (location.protocol==='https:'||location.hostname==='localhost')) {
    const hadController=Boolean(navigator.serviceWorker.controller);
    let updateReloading=false;
    if(hadController) navigator.serviceWorker.addEventListener('controllerchange',()=>{
      if(updateReloading)return;
      updateReloading=true;
      window.setTimeout(()=>window.location.reload(),350);
    });
    navigator.serviceWorker.register('./service-worker.js',{updateViaCache:'none'}).then(registration=>{
      registration.update().catch(()=>{});
      window.setInterval(()=>registration.update().catch(()=>{}),30*60*1000);
      document.addEventListener('visibilitychange',()=>{
        if(document.visibilityState==='visible') registration.update().catch(()=>{});
      });
      // The update manifest is informational; the service worker performs the actual safe cache swap.
      checkForAppUpdates({manual:false});
    }).catch(error=>console.warn('AURALYPT service worker registration failed:',error));
  }

  const launchAction=new URLSearchParams(window.location.search).get('action');
  $('#launchAppButton').addEventListener('click',()=>{
    const screen=$('#launchScreen');
    screen.classList.add('launch-exit');
    document.body.classList.remove('launch-locked');
    document.body.classList.add('app-entered');
    $('#appShell').removeAttribute('inert');
    $('#appShell').setAttribute('aria-hidden','false');
    window.setTimeout(()=>screen.remove(),460);
    if(launchAction==='import') setView('import');
    else if(launchAction==='add') openAddModal();
  });
  initAuth();

  // YouTube IFrame Player API: the iframe stays visible and retains YouTube controls/branding.
  window.onYouTubeIframeAPIReady = function(){
    const playerHost=$('#youtubePlayer');
    state.player=new YT.Player(playerHost,{width:480,height:270,videoId:'',playerVars:{autoplay:0,controls:1,playsinline:1,rel:0,enablejsapi:1,origin:window.location.origin},events:{
      onReady:()=>{state.playerReady=true; if(state.activeTrackId)playTrack(state.activeTrackId,true);},
      onStateChange:event=>{
        if(event.data===YT.PlayerState.PLAYING){state.isPlaying=true;updateNowPlaying();startProgressLoop();}
        else if(event.data===YT.PlayerState.PAUSED){state.isPlaying=false;updateNowPlaying();stopProgressLoop();}
        else if(event.data===YT.PlayerState.ENDED){state.isPlaying=false;stopProgressLoop();nextTrack();}
        else if(event.data===YT.PlayerState.BUFFERING){$('#playPause').textContent='…';}
      },
      onError:event=>{state.isPlaying=false;updateNowPlaying();stopProgressLoop();showToast(`YouTube playback error (${event.data}). Try another video.`);}
    }});
  };
  function getProgressRange(){
    if(!state.playerReady||!state.player||!state.activeTrackId)return null;
    try{
      const track=getActiveTrack();
      const videoDuration=Number(state.player.getDuration())||0;
      const start=Math.max(0,Number(track?.start)||0);
      let end=track?.end?Number(track.end):videoDuration;
      if(videoDuration>0) end=end>0?Math.min(end,videoDuration):videoDuration;
      if(!Number.isFinite(end)||end<=start)return null;
      return {start,end,duration:end-start};
    }catch{return null;}
  }
  function updateProgressDisplay(absoluteTime){
    const range=getProgressRange();
    if(!range)return;
    const elapsed=Math.min(range.duration,Math.max(0,Number(absoluteTime)-range.start));
    const percent=range.duration?Math.max(0,Math.min(100,elapsed/range.duration*100)):0;
    $('#elapsedTime').textContent=formatTime(elapsed);
    $('#durationTime').textContent=formatTime(range.duration);
    $('#progressFill').style.width=`${percent}%`;
    const slider=$('#progressTrack');
    slider.setAttribute('aria-valuenow',String(Math.round(percent)));
    slider.setAttribute('aria-valuetext',`${formatTime(elapsed)} of ${formatTime(range.duration)}`);
  }
  function progressTargetFromPointer(event){
    const range=getProgressRange();
    if(!range)return null;
    const rect=$('#progressTrack').getBoundingClientRect();
    if(!rect.width)return null;
    const ratio=Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width));
    return range.start+ratio*range.duration;
  }
  function commitSeek(target){
    if(!Number.isFinite(target)||!state.playerReady||!state.player)return;
    try{
      state.player.seekTo(target,true);
      updateProgressDisplay(target);
      if(state.isPlaying)startProgressLoop();
    }catch(error){console.warn('AURALYPT seek:',error);showToast('Could not seek in this YouTube video.');}
  }
  const progressTrack=$('#progressTrack');
  let progressDragging=false, progressPointerId=null, pendingSeekTarget=null;
  progressTrack.addEventListener('pointerdown',event=>{
    if(event.pointerType==='mouse'&&event.button!==0)return;
    const target=progressTargetFromPointer(event);
    if(target===null){showToast('Start playing a track before seeking.');return;}
    event.preventDefault();
    progressDragging=true;state.isSeeking=true;progressPointerId=event.pointerId;pendingSeekTarget=target;
    try{progressTrack.setPointerCapture(event.pointerId);}catch{}
    updateProgressDisplay(target);
  });
  progressTrack.addEventListener('pointermove',event=>{
    if(!progressDragging||event.pointerId!==progressPointerId)return;
    const target=progressTargetFromPointer(event);
    if(target!==null){pendingSeekTarget=target;updateProgressDisplay(target);}
  });
  function finishProgressDrag(event,commit=true){
    if(!progressDragging||event.pointerId!==progressPointerId)return;
    const target=progressTargetFromPointer(event);
    if(target!==null)pendingSeekTarget=target;
    const finalTarget=pendingSeekTarget;
    progressDragging=false;state.isSeeking=false;progressPointerId=null;pendingSeekTarget=null;
    try{if(progressTrack.hasPointerCapture(event.pointerId))progressTrack.releasePointerCapture(event.pointerId);}catch{}
    if(commit&&finalTarget!==null)commitSeek(finalTarget);
  }
  progressTrack.addEventListener('pointerup',event=>finishProgressDrag(event,true));
  progressTrack.addEventListener('pointercancel',event=>finishProgressDrag(event,false));
  progressTrack.addEventListener('keydown',event=>{
    const range=getProgressRange();
    if(!range)return;
    const supported=['ArrowLeft','ArrowRight','Home','End','PageDown','PageUp'];
    if(!supported.includes(event.key))return;
    event.preventDefault();
    let current=range.start;
    try{current=Number(state.player.getCurrentTime())||range.start;}catch{}
    const step=event.shiftKey?15:5;
    let target=current;
    if(event.key==='ArrowLeft'||event.key==='PageDown')target=current-step;
    if(event.key==='ArrowRight'||event.key==='PageUp')target=current+step;
    if(event.key==='Home')target=range.start;
    if(event.key==='End')target=range.end;
    commitSeek(Math.max(range.start,Math.min(range.end,target)));
  });
  function startProgressLoop(){stopProgressLoop();state.progressTimer=setInterval(()=>{
    if(!state.playerReady||!state.player||state.isSeeking)return;
    try{updateProgressDisplay(Number(state.player.getCurrentTime())||0);}catch{}
  },400);}
  function stopProgressLoop(){if(state.progressTimer){clearInterval(state.progressTimer);state.progressTimer=null;}}
  const apiScript=document.createElement('script');apiScript.src='https://www.youtube.com/iframe_api';apiScript.async=true;document.head.appendChild(apiScript);

  let installPromptEvent=null;
  const installButton=$('#installAppButton');
  window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPromptEvent=event;installButton.classList.add('install-ready');});
  installButton.addEventListener('click',async()=>{
    if(installPromptEvent){installPromptEvent.prompt();await installPromptEvent.userChoice;installPromptEvent=null;installButton.classList.remove('install-ready');}
    else if(window.matchMedia('(display-mode: standalone)').matches){showToast('AURALYPT is already installed.');}
    else{showToast('In Chrome, open ⋮ menu → Cast, save and share → Install page as app.');}
  });
  window.addEventListener('appinstalled',()=>showToast('AURALYPT installed successfully.'));

  renderAll();
})();
