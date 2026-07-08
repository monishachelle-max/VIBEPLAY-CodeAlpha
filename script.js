const STORAGE_KEYS = {
    favorites: "vibeplay:favorites",
    recent: "vibeplay:recent",
    state: "vibeplay:state",
    customLyrics: "vibeplay:custom-lyrics",
    customPlaylists: "vibeplay:custom-playlists"
};

const DEFAULT_COVER = "images/offcampus.jpg";

const audio = document.getElementById("audioPlayer");
const loader = document.getElementById("loader");
const songList = document.getElementById("songList");
const playlistStrip = document.getElementById("playlistStrip");
const playlistMini = document.getElementById("playlistMini");
const resultSummary = document.getElementById("resultSummary");
const recentList = document.getElementById("recentList");
const navMenu = document.querySelector(".navMenu");
const sidebarCreateBtn = document.querySelector(".sidebarPlaylists .iconGhost");
const createPlaylistBtn = document.querySelector(".createPlaylistBtn");

const playerPanel = document.getElementById("playerPanel");
const playerCover = document.getElementById("playerCover");
const playerTitle = document.getElementById("playerTitle");
const playerPlaylist = document.getElementById("playerPlaylist");
const currentTimeEl = document.getElementById("currentTime");
const totalTimeEl = document.getElementById("totalTime");
const progress = document.getElementById("progress");
const lyricsContent = document.getElementById("lyricsContent");
const queuePanel = document.getElementById("queuePanel");
const queueList = document.getElementById("queueList");
const clearQueueBtn = document.getElementById("clearQueueBtn");

const searchInput = document.getElementById("searchInput");
const playBtn = document.getElementById("playBtn");
const prevBtn = document.getElementById("prevBtn");
const nextBtn = document.getElementById("nextBtn");
const shuffleBtn = document.getElementById("shuffleBtn");
const repeatBtn = document.getElementById("repeatBtn");
const favoriteBtn = document.getElementById("favoriteBtn");
const queueBtn = document.getElementById("queueBtn");
const muteBtn = document.getElementById("muteBtn");
const volumeRange = document.getElementById("volumeRange");

let library = { playlists: [], tracks: [] };
let filteredIndices = [];
let queueIndices = [];
let activePlaylistId = "all";
let currentIndex = -1;
let isPlaying = false;
let isShuffle = false;
let repeatMode = "all";
let searchTerm = "";
let favoriteIds = new Set();
let recentIds = [];
let lyricsLines = [];
let activeLyricIndex = -1;
let customLyricsMap = {};
let customPlaylists = [];
let activeNavLabel = "Home";

const VIRTUAL_PLAYLISTS = {
    liked: "__liked",
    recent: "__recent",
    myVibes: "__my-vibes"
};

function safeParse(value, fallback) {
    try {
        const parsed = JSON.parse(value);
        return parsed ?? fallback;
    } catch {
        return fallback;
    }
}

function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) {
        return "00:00";
    }

    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function escapeHtml(text) {
    return text
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;");
}

function getTrack(index) {
    return library.tracks[index] || null;
}

function getTrackArtist(track) {
    const artist = track?.artist;
    if (typeof artist === "string" && artist.trim()) {
        return artist.trim();
    }
    return "Unknown Artist";
}

function parseLrc(content) {
    const lines = content.split(/\r?\n/);
    const parsed = [];

    for (const rawLine of lines) {
        const matches = [...rawLine.matchAll(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g)];
        const text = rawLine.replace(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g, "").trim();
        if (!matches.length || !text) {
            continue;
        }

        for (const match of matches) {
            const mins = Number(match[1]);
            const secs = Number(match[2]);
            const frac = Number((match[3] || "0").padEnd(3, "0"));
            parsed.push({
                time: mins * 60 + secs + frac / 1000,
                text
            });
        }
    }

    return parsed.sort((a, b) => a.time - b.time);
}

function persistCustomLyrics() {
    localStorage.setItem(STORAGE_KEYS.customLyrics, JSON.stringify(customLyricsMap));
}

function getCustomLyrics(trackId) {
    const value = customLyricsMap[trackId];
    return typeof value === "string" ? value : "";
}

function setCustomLyrics(trackId, lyricsText) {
    const value = typeof lyricsText === "string" ? lyricsText.trim() : "";
    if (!value) {
        delete customLyricsMap[trackId];
    } else {
        customLyricsMap[trackId] = value;
    }
    persistCustomLyrics();
}

function persistCustomPlaylists() {
    localStorage.setItem(STORAGE_KEYS.customPlaylists, JSON.stringify(customPlaylists));
}

function sanitizeCustomPlaylists(value) {
    if (!Array.isArray(value)) {
        return [];
    }

    return value
        .map((item) => ({
            id: typeof item?.id === "string" ? item.id : "",
            name: typeof item?.name === "string" ? item.name : "Untitled Playlist",
            trackIds: Array.isArray(item?.trackIds) ? item.trackIds.filter((id) => typeof id === "string") : [],
            cover: typeof item?.cover === "string" ? item.cover : DEFAULT_COVER
        }))
        .filter((item) => item.id && item.trackIds.length);
}

function findCustomPlaylist(id) {
    return customPlaylists.find((playlist) => playlist.id === id) || null;
}

function removeCustomPlaylist(id) {
    const playlist = findCustomPlaylist(id);
    if (!playlist) {
        return;
    }

    const confirmed = window.confirm(`Delete playlist "${playlist.name}"?`);
    if (!confirmed) {
        return;
    }

    const before = customPlaylists.length;
    customPlaylists = customPlaylists.filter((playlist) => playlist.id !== id);

    if (customPlaylists.length === before) {
        return;
    }

    persistCustomPlaylists();

    if (activePlaylistId === `custom:${id}` || activePlaylistId === VIRTUAL_PLAYLISTS.myVibes) {
        activePlaylistId = "all";
        activeNavLabel = "Playlists";
    }

    queueIndices = [];
    renderMiniPlaylists();
    renderPlaylistStrip();
    renderSongList();
    renderQueue();
    setActiveNav(activeNavLabel);
    persistState();
}

function getTrackIndicesForPlaylist(playlistId) {
    if (playlistId === VIRTUAL_PLAYLISTS.myVibes) {
        if (!customPlaylists.length) {
            return [];
        }

        const uniqueTrackIds = [...new Set(customPlaylists.flatMap((playlist) => playlist.trackIds))];
        const indexById = new Map(library.tracks.map((track, index) => [track.id, index]));
        return uniqueTrackIds
            .map((trackId) => indexById.get(trackId))
            .filter((index) => typeof index === "number");
    }

    if (playlistId === VIRTUAL_PLAYLISTS.liked) {
        return library.tracks
            .map((track, index) => ({ track, index }))
            .filter(({ track }) => favoriteIds.has(track.id))
            .map(({ index }) => index);
    }

    if (playlistId === VIRTUAL_PLAYLISTS.recent) {
        return recentIds
            .map((id) => library.tracks.findIndex((track) => track.id === id))
            .filter((index) => index >= 0);
    }

    if (playlistId.startsWith("custom:")) {
        const custom = findCustomPlaylist(playlistId.slice(7));
        if (!custom) {
            return [];
        }

        const indexById = new Map(library.tracks.map((track, index) => [track.id, index]));
        return custom.trackIds
            .map((trackId) => indexById.get(trackId))
            .filter((index) => typeof index === "number");
    }

    return library.tracks
        .map((track, index) => ({ track, index }))
        .filter(({ track }) => playlistId === "all" || track.playlistId === playlistId)
        .map(({ index }) => index);
}

function createCustomPlaylist() {
    if (!filteredIndices.length) {
        window.alert("No songs in this view. Show songs first, then create a playlist.");
        return;
    }

    const rawName = window.prompt("Name your playlist", "My Playlist");
    if (rawName === null) {
        return;
    }

    const name = rawName.trim();
    if (!name) {
        return;
    }

    const trackIds = filteredIndices
        .map((index) => getTrack(index))
        .filter(Boolean)
        .map((track) => track.id);

    if (!trackIds.length) {
        return;
    }

    const coverTrack = getTrack(filteredIndices[0]);
    const customId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    customPlaylists.unshift({
        id: customId,
        name,
        cover: coverTrack?.cover || DEFAULT_COVER,
        trackIds
    });

    persistCustomPlaylists();
    renderMiniPlaylists();
    renderPlaylistStrip();

    setActiveNav("My Vibes");
    activePlaylistId = `custom:${customId}`;
    queueIndices = [];
    renderSongList();
    renderQueue();
    persistState();
}

function setActiveNav(label) {
    activeNavLabel = label;

    if (!navMenu) {
        return;
    }

    navMenu.querySelectorAll("li").forEach((item) => {
        item.classList.toggle("active", item.dataset.nav === label);
    });
}

function syncNavWithActivePlaylist() {
    if (activePlaylistId === VIRTUAL_PLAYLISTS.liked) {
        setActiveNav("Liked Songs");
        return;
    }

    if (activePlaylistId === VIRTUAL_PLAYLISTS.recent) {
        setActiveNav("Recently Played");
        return;
    }

    if (activePlaylistId === VIRTUAL_PLAYLISTS.myVibes || activePlaylistId.startsWith("custom:")) {
        setActiveNav("My Vibes");
        return;
    }

    setActiveNav("Playlists");
}

function applyNavAction(label) {
    setActiveNav(label);

    switch (label) {
        case "Home":
            activePlaylistId = "all";
            searchTerm = "";
            searchInput.value = "";
            break;
        case "Search":
            activePlaylistId = "all";
            searchInput.focus();
            break;
        case "Your Library":
            activePlaylistId = "all";
            break;
        case "My Vibes":
            activePlaylistId = VIRTUAL_PLAYLISTS.myVibes;
            break;
        case "Liked Songs":
            activePlaylistId = VIRTUAL_PLAYLISTS.liked;
            break;
        case "Playlists": {
            const firstCustom = customPlaylists[0];
            if (firstCustom) {
                activePlaylistId = `custom:${firstCustom.id}`;
            } else {
                activePlaylistId = library.playlists[0]?.id || "all";
            }
            break;
        }
        case "Recently Played":
            activePlaylistId = VIRTUAL_PLAYLISTS.recent;
            break;
        case "Comfort Zone": {
            const comfort = library.playlists.find((playlist) => /off\s*campus/i.test(playlist.name));
            activePlaylistId = comfort?.id || "all";
            break;
        }
        default:
            activePlaylistId = "all";
    }

    queueIndices = [];
    renderPlaylistStrip();
    renderSongList();
    renderQueue();
    persistState();
}

function renderLyricsActions(track, source) {
    if (!track) {
        return;
    }

    const hasCustomLyrics = Boolean(getCustomLyrics(track.id));
    let actions = "";

    if (source === "none") {
        actions = '<button type="button" class="lyricsBtn" data-open-lyrics-editor>Add Lyrics</button>';
    } else if (source === "custom") {
        actions = [
            '<button type="button" class="lyricsBtn" data-open-lyrics-editor>Edit Lyrics</button>',
            '<button type="button" class="lyricsBtn ghost" data-clear-custom-lyrics>Clear</button>'
        ].join("");
    } else if (hasCustomLyrics) {
        actions = '<button type="button" class="lyricsBtn" data-open-lyrics-editor>Edit Saved Lyrics</button>';
    }

    if (!actions) {
        return;
    }

    lyricsContent.insertAdjacentHTML("beforeend", `<div class="lyricsActions">${actions}</div>`);
}

function renderLyricsEditor(track) {
    const existingLyrics = getCustomLyrics(track.id);
    lyricsContent.innerHTML = `
        <div class="lyricsEditor">
            <p class="lyricsEditorHint">Paste plain text or timestamped LRC lyrics.</p>
            <textarea data-lyrics-input placeholder="Write lyrics here...">${escapeHtml(existingLyrics)}</textarea>
            <div class="lyricsActions">
                <button type="button" class="lyricsBtn" data-save-lyrics-editor>Save Lyrics</button>
                <button type="button" class="lyricsBtn ghost" data-cancel-lyrics-editor>Cancel</button>
            </div>
        </div>
    `;
}

function renderPlainLyrics(content) {
    const lines = content
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

    if (!lines.length) {
        lyricsContent.innerHTML = '<p class="lyricsFallback">Lyrics not available.</p>';
        return;
    }

    lyricsContent.innerHTML = lines
        .map((line) => `<p class="lyricLine static">${escapeHtml(line)}</p>`)
        .join("");
}

function persistState() {
    localStorage.setItem(STORAGE_KEYS.state, JSON.stringify({
        currentIndex,
        currentTime: audio.currentTime || 0,
        volume: audio.volume,
        isShuffle,
        repeatMode,
        searchTerm,
        activePlaylistId
    }));
}

function persistFavorites() {
    localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify([...favoriteIds]));
}

function persistRecent() {
    localStorage.setItem(STORAGE_KEYS.recent, JSON.stringify(recentIds));
}

function restoreLocalState() {
    favoriteIds = new Set(safeParse(localStorage.getItem(STORAGE_KEYS.favorites), []));
    recentIds = safeParse(localStorage.getItem(STORAGE_KEYS.recent), []);
    customLyricsMap = safeParse(localStorage.getItem(STORAGE_KEYS.customLyrics), {});
    customPlaylists = sanitizeCustomPlaylists(safeParse(localStorage.getItem(STORAGE_KEYS.customPlaylists), []));
    if (typeof customLyricsMap !== "object" || customLyricsMap === null || Array.isArray(customLyricsMap)) {
        customLyricsMap = {};
    }

    const state = safeParse(localStorage.getItem(STORAGE_KEYS.state), null);
    if (!state) {
        audio.volume = 0.8;
        volumeRange.value = "80";
        return;
    }

    audio.volume = typeof state.volume === "number" ? state.volume : 0.8;
    volumeRange.value = String(Math.round(audio.volume * 100));
    isShuffle = Boolean(state.isShuffle);
    repeatMode = ["off", "all", "one"].includes(state.repeatMode) ? state.repeatMode : "all";
    searchTerm = typeof state.searchTerm === "string" ? state.searchTerm : "";
    activePlaylistId = typeof state.activePlaylistId === "string" ? state.activePlaylistId : "all";
    currentIndex = Number.isInteger(state.currentIndex) ? state.currentIndex : -1;

    searchInput.value = searchTerm;
}

function markRecent(trackId) {
    recentIds = recentIds.filter((id) => id !== trackId);
    recentIds.unshift(trackId);
    recentIds = recentIds.slice(0, 10);
    persistRecent();
    renderRecent();
}

function updateControlUI() {
    playBtn.innerHTML = `<i class="fa-solid fa-${isPlaying ? "pause" : "play"}"></i>`;
    playerPanel.classList.toggle("playing", isPlaying);
    playerCover.classList.toggle("rotating", isPlaying);

    shuffleBtn.classList.toggle("active", isShuffle);
    repeatBtn.classList.toggle("active", repeatMode !== "off");

    const repeatIcon = repeatMode === "one" ? "fa-repeat-1" : "fa-repeat";
    repeatBtn.innerHTML = `<i class="fa-solid ${repeatIcon}"></i>`;

    const track = getTrack(currentIndex);
    const isFav = track ? favoriteIds.has(track.id) : false;
    favoriteBtn.classList.toggle("active", isFav);
    favoriteBtn.innerHTML = `<i class="fa-${isFav ? "solid" : "regular"} fa-heart"></i>`;

    const vol = Math.round(audio.volume * 100);
    if (vol === 0) {
        muteBtn.innerHTML = '<i class="fa-solid fa-volume-xmark"></i>';
    } else if (vol < 40) {
        muteBtn.innerHTML = '<i class="fa-solid fa-volume-low"></i>';
    } else {
        muteBtn.innerHTML = '<i class="fa-solid fa-volume-high"></i>';
    }
}

function applyImageFallback(img, src) {
    img.onerror = () => {
        img.onerror = null;
        img.src = DEFAULT_COVER;
    };
    img.src = src || DEFAULT_COVER;
}

function renderMiniPlaylists() {
    const cards = library.playlists.map((playlist) => ({
        id: playlist.id,
        name: playlist.name,
        cover: playlist.cover,
        trackCount: playlist.trackCount,
        kind: "library"
    })).concat(customPlaylists.map((playlist) => ({
        id: playlist.id,
        name: playlist.name,
        cover: playlist.cover,
        trackCount: playlist.trackIds.length,
        kind: "custom"
    })));

    playlistMini.innerHTML = cards.map((playlist) => `
        <li data-mini-playlist-id="${escapeHtml(playlist.kind === "custom" ? `custom:${playlist.id}` : playlist.id)}">
            <img src="${escapeHtml(playlist.cover)}" alt="${escapeHtml(playlist.name)} cover">
            <span>${escapeHtml(playlist.name)} (${playlist.trackCount})</span>
            ${playlist.kind === "custom"
            ? `<button type="button" class="miniDeleteBtn" data-delete-custom-playlist="${escapeHtml(playlist.id)}" aria-label="Delete ${escapeHtml(playlist.name)} playlist"><i class="fa-solid fa-trash"></i></button>`
            : ""}
        </li>
    `).join("");

    playlistMini.querySelectorAll("img").forEach((img) => {
        applyImageFallback(img, img.getAttribute("src"));
    });
}

function renderPlaylistStrip() {
    const cards = [{ id: "all", name: "All Playlists", trackCount: library.tracks.length }]
        .concat(library.playlists)
        .concat(customPlaylists.map((playlist) => ({
            id: `custom:${playlist.id}`,
            name: playlist.name,
            trackCount: playlist.trackIds.length
        })));

    playlistStrip.innerHTML = cards.map((item) => {
        const active = item.id === activePlaylistId ? "active" : "";
        const customId = item.id.startsWith("custom:") ? item.id.slice(7) : "";
        return `
            <article class="playlistChip ${active}" data-playlist-id="${escapeHtml(item.id)}">
                <strong>${escapeHtml(item.name)}</strong>
                <small>${item.trackCount} songs</small>
                ${customId ? `<button type="button" class="chipDeleteBtn" data-delete-custom-playlist="${escapeHtml(customId)}" aria-label="Delete ${escapeHtml(item.name)} playlist"><i class="fa-solid fa-trash"></i></button>` : ""}
            </article>
        `;
    }).join("");
}

function getEmptyStateMessage() {
    if (activePlaylistId === VIRTUAL_PLAYLISTS.myVibes) {
        return "No songs in My Vibes yet. Create a playlist to add your vibe tracks.";
    }

    if (activePlaylistId === VIRTUAL_PLAYLISTS.liked) {
        return "No liked songs yet. Tap hearts to build this list.";
    }

    if (activePlaylistId === VIRTUAL_PLAYLISTS.recent) {
        return "No recently played tracks yet. Play any song to fill this section.";
    }

    if (activePlaylistId.startsWith("custom:")) {
        return "This custom playlist is empty.";
    }

    return "No songs found for this search.";
}

function computeFilteredIndices() {
    const query = searchTerm.trim().toLowerCase();
    const playlistIndices = getTrackIndicesForPlaylist(activePlaylistId);

    filteredIndices = playlistIndices
        .map((index) => ({ track: getTrack(index), index }))
        .filter(({ track }) => {
            if (!track) {
                return false;
            }

            if (!query) {
                return true;
            }

            return track.title.toLowerCase().includes(query)
                || getTrackArtist(track).toLowerCase().includes(query)
                || track.playlistName.toLowerCase().includes(query);
        })
        .map((entry) => entry.index);

    if (!queueIndices.length) {
        queueIndices = [...filteredIndices];
    }
}

function renderSongList() {
    computeFilteredIndices();
    resultSummary.textContent = `${filteredIndices.length} songs found`;

    if (!filteredIndices.length) {
        songList.innerHTML = `<p class="emptyState">${escapeHtml(getEmptyStateMessage())}</p>`;
        return;
    }

    songList.innerHTML = filteredIndices.map((index) => {
        const track = getTrack(index);
        const active = index === currentIndex ? "active" : "";
        const favored = favoriteIds.has(track.id) ? "active" : "";
        const favIcon = favoriteIds.has(track.id) ? "solid" : "regular";
        const listTitle = track.shortTitle || track.title;
        const artist = getTrackArtist(track);

        return `
            <article class="songCard ${active}" data-track-index="${index}">
                <img src="${escapeHtml(track.cover)}" alt="${escapeHtml(track.title)} cover">
                <div class="songMeta">
                    <h4 title="${escapeHtml(track.title)}">${escapeHtml(listTitle)}</h4>
                    <p>${escapeHtml(artist)}</p>
                </div>
                <span class="songDuration">${escapeHtml(track.durationLabel)}</span>
                <button class="songAction ${favored}" type="button" data-favorite="${escapeHtml(track.id)}" aria-label="Favorite ${escapeHtml(track.title)}">
                    <i class="fa-${favIcon} fa-heart"></i>
                </button>
                <button class="songAction play" type="button" data-play-index="${index}" aria-label="Play ${escapeHtml(track.title)}">
                    <i class="fa-solid fa-play"></i>
                </button>
            </article>
        `;
    }).join("");

    songList.querySelectorAll("img").forEach((img) => {
        applyImageFallback(img, img.getAttribute("src"));
    });
}

function renderRecent() {
    if (!recentIds.length) {
        recentList.innerHTML = '<p class="emptyState">No recently played tracks yet.</p>';
        return;
    }

    const ids = recentIds.slice(0, 6);
    recentList.innerHTML = ids.map((id) => {
        const track = library.tracks.find((item) => item.id === id);
        if (!track) {
            return "";
        }

        return `
            <article class="recentItem" data-play-track-id="${escapeHtml(track.id)}">
                <img src="${escapeHtml(track.cover)}" alt="${escapeHtml(track.title)} cover">
                <div>
                    <p>${escapeHtml(track.title)}</p>
                    <small>${escapeHtml(track.playlistName)}</small>
                </div>
            </article>
        `;
    }).join("");

    recentList.querySelectorAll("img").forEach((img) => {
        applyImageFallback(img, img.getAttribute("src"));
    });
}

function renderQueue() {
    if (!queueIndices.length) {
        queueList.innerHTML = '<p class="emptyState">Queue is empty.</p>';
        return;
    }

    queueList.innerHTML = queueIndices.map((trackIndex, queuePosition) => {
        const track = getTrack(trackIndex);
        const active = trackIndex === currentIndex ? "active" : "";
        return `
            <article class="queueItem ${active}" data-queue-index="${queuePosition}">
                <span>${queuePosition + 1}</span>
                <div>
                    <strong>${escapeHtml(track.title)}</strong>
                    <span>${escapeHtml(track.playlistName)}</span>
                </div>
                <small>${escapeHtml(track.durationLabel)}</small>
                <button type="button" class="queueRemoveBtn" data-remove-queue-index="${queuePosition}" aria-label="Remove ${escapeHtml(track.title)} from queue">
                    <i class="fa-solid fa-xmark"></i>
                </button>
            </article>
        `;
    }).join("");
}

function ensureQueueSeeded() {
    if (queueIndices.length) {
        return;
    }

    computeFilteredIndices();

    if (!queueIndices.length && currentIndex >= 0) {
        queueIndices = [currentIndex];
    }

    if (!queueIndices.length && library.tracks.length) {
        queueIndices = library.tracks.map((_, index) => index);
    }
}

function updateQueueToggleUI() {
    const expanded = !queuePanel.hidden;
    queueBtn.setAttribute("aria-expanded", String(expanded));
    queueBtn.classList.toggle("active", expanded);
}

function setCurrentTrack(index, keepTime = false) {
    const track = getTrack(index);
    if (!track) {
        return;
    }

    const oldTime = keepTime ? audio.currentTime : 0;
    currentIndex = index;

    playerTitle.textContent = track.title;
    playerPlaylist.textContent = `${getTrackArtist(track)} • ${track.durationLabel}`;
    applyImageFallback(playerCover, track.cover);

    audio.src = track.audioUrl;
    audio.load();

    currentTimeEl.textContent = "00:00";
    totalTimeEl.textContent = track.durationLabel;
    progress.value = "0";

    loadLyrics(track);
    renderSongList();
    renderQueue();
    updateControlUI();
    persistState();

    audio.addEventListener("loadedmetadata", () => {
        totalTimeEl.textContent = formatTime(audio.duration);
        if (keepTime && oldTime > 0 && oldTime < audio.duration) {
            audio.currentTime = oldTime;
        }
    }, { once: true });
}

function nextIndexFromQueue() {
    if (!queueIndices.length) {
        queueIndices = [...filteredIndices.length ? filteredIndices : library.tracks.map((_, i) => i)];
    }

    if (repeatMode === "one") {
        return currentIndex;
    }

    if (isShuffle) {
        const source = queueIndices.filter((index) => index !== currentIndex);
        if (!source.length) {
            return currentIndex;
        }
        return source[Math.floor(Math.random() * source.length)];
    }

    const pos = queueIndices.indexOf(currentIndex);
    if (pos === -1) {
        return queueIndices[0];
    }

    const nextPos = pos + 1;
    if (nextPos >= queueIndices.length) {
        return repeatMode === "all" ? queueIndices[0] : -1;
    }
    return queueIndices[nextPos];
}

function prevIndexFromQueue() {
    if (!queueIndices.length) {
        queueIndices = [...filteredIndices.length ? filteredIndices : library.tracks.map((_, i) => i)];
    }

    if (isShuffle) {
        const source = queueIndices.filter((index) => index !== currentIndex);
        if (!source.length) {
            return currentIndex;
        }
        return source[Math.floor(Math.random() * source.length)];
    }

    const pos = queueIndices.indexOf(currentIndex);
    if (pos <= 0) {
        return queueIndices[queueIndices.length - 1];
    }
    return queueIndices[pos - 1];
}

function toggleFavorite(trackId) {
    if (favoriteIds.has(trackId)) {
        favoriteIds.delete(trackId);
    } else {
        favoriteIds.add(trackId);
    }

    persistFavorites();
    renderSongList();
    updateControlUI();
}

async function playCurrent() {
    if (currentIndex < 0 && library.tracks.length) {
        setCurrentTrack(0);
    }

    try {
        await audio.play();
        isPlaying = true;
        const track = getTrack(currentIndex);
        if (track) {
            markRecent(track.id);
        }
    } catch {
        isPlaying = false;
    }

    updateControlUI();
    persistState();
}

function pauseCurrent() {
    audio.pause();
    isPlaying = false;
    updateControlUI();
    persistState();
}

function togglePlay() {
    if (isPlaying) {
        pauseCurrent();
    } else {
        playCurrent();
    }
}

function playNext(autoTriggered = false) {
    const nextIndex = nextIndexFromQueue();
    if (nextIndex === -1) {
        pauseCurrent();
        return;
    }

    setCurrentTrack(nextIndex);
    if (isPlaying || autoTriggered) {
        playCurrent();
    }
}

function playPrevious() {
    if (audio.currentTime > 3) {
        audio.currentTime = 0;
        return;
    }

    setCurrentTrack(prevIndexFromQueue());
    if (isPlaying) {
        playCurrent();
    }
}

async function loadLyrics(track) {
    lyricsLines = [];
    activeLyricIndex = -1;

    let rawLyrics = "";
    let source = "none";

    try {
        if (track.lyricsUrl) {
            const response = await fetch(track.lyricsUrl);
            if (!response.ok) {
                throw new Error("lyrics unavailable");
            }
            rawLyrics = await response.text();
            source = rawLyrics.trim() ? "file" : "none";
        }
    } catch {
        rawLyrics = "";
        source = "none";
    }

    if (!rawLyrics.trim()) {
        const custom = getCustomLyrics(track.id);
        if (custom) {
            rawLyrics = custom;
            source = "custom";
        }
    }

    if (!rawLyrics.trim()) {
        lyricsContent.innerHTML = '<p class="lyricsFallback">Lyrics not available for this song yet.</p>';
        renderLyricsActions(track, "none");
        return;
    }

    try {
        lyricsLines = parseLrc(rawLyrics);
        if (!lyricsLines.length) {
            renderPlainLyrics(rawLyrics);
            renderLyricsActions(track, source);
            return;
        }

        lyricsContent.innerHTML = lyricsLines.map((line, index) => (
            `<p class="lyricLine" data-lyric-index="${index}">${escapeHtml(line.text)}</p>`
        )).join("");
        renderLyricsActions(track, source);
    } catch {
        lyricsContent.innerHTML = '<p class="lyricsFallback">Lyrics not available.</p>';
        renderLyricsActions(track, "none");
    }
}

function syncLyrics() {
    if (!lyricsLines.length) {
        return;
    }

    const current = audio.currentTime;
    let index = -1;
    for (let i = 0; i < lyricsLines.length; i += 1) {
        if (lyricsLines[i].time <= current) {
            index = i;
        } else {
            break;
        }
    }

    if (index === activeLyricIndex || index < 0) {
        return;
    }

    if (activeLyricIndex >= 0) {
        const oldLine = lyricsContent.querySelector(`[data-lyric-index="${activeLyricIndex}"]`);
        oldLine?.classList.remove("active");
    }

    const activeLine = lyricsContent.querySelector(`[data-lyric-index="${index}"]`);
    activeLine?.classList.add("active");
    activeLine?.scrollIntoView({ block: "center", behavior: "smooth" });
    activeLyricIndex = index;
}

function restoreCurrentTime() {
    const state = safeParse(localStorage.getItem(STORAGE_KEYS.state), null);
    if (!state || typeof state.currentTime !== "number") {
        return;
    }

    const seekTime = state.currentTime;
    audio.addEventListener("loadedmetadata", () => {
        if (seekTime > 0 && seekTime < audio.duration) {
            audio.currentTime = seekTime;
            currentTimeEl.textContent = formatTime(seekTime);
            progress.value = String((seekTime / audio.duration) * 100);
        }
    }, { once: true });
}

function bindEvents() {
    if (navMenu) {
        navMenu.querySelectorAll("li").forEach((item) => {
            const label = item.querySelector("span")?.textContent?.trim() || "";
            item.dataset.nav = label;
        });

        navMenu.addEventListener("click", (event) => {
            const item = event.target.closest("li[data-nav]");
            if (!item) {
                return;
            }

            const label = item.dataset.nav || "Home";
            applyNavAction(label);
        });
    }

    sidebarCreateBtn?.addEventListener("click", createCustomPlaylist);
    createPlaylistBtn?.addEventListener("click", createCustomPlaylist);

    playlistMini.addEventListener("click", (event) => {
        const deleteBtn = event.target.closest("[data-delete-custom-playlist]");
        if (deleteBtn) {
            const customId = deleteBtn.dataset.deleteCustomPlaylist;
            if (customId) {
                removeCustomPlaylist(customId);
            }
            return;
        }

        const item = event.target.closest("[data-mini-playlist-id]");
        if (!item) {
            return;
        }

        activePlaylistId = item.dataset.miniPlaylistId;
        syncNavWithActivePlaylist();
        queueIndices = [];
        renderPlaylistStrip();
        renderSongList();
        renderQueue();
        persistState();
    });

    searchInput.addEventListener("input", () => {
        setActiveNav("Search");
        searchTerm = searchInput.value;
        activePlaylistId = "all";
        queueIndices = [];
        renderPlaylistStrip();
        renderSongList();
        renderQueue();
        persistState();
    });

    playlistStrip.addEventListener("click", (event) => {
        const deleteBtn = event.target.closest("[data-delete-custom-playlist]");
        if (deleteBtn) {
            const customId = deleteBtn.dataset.deleteCustomPlaylist;
            if (customId) {
                removeCustomPlaylist(customId);
            }
            return;
        }

        const chip = event.target.closest("[data-playlist-id]");
        if (!chip) {
            return;
        }

        activePlaylistId = chip.dataset.playlistId;
        syncNavWithActivePlaylist();
        queueIndices = [];
        renderPlaylistStrip();
        renderSongList();
        renderQueue();
        persistState();
    });

    songList.addEventListener("click", (event) => {
        const fav = event.target.closest("[data-favorite]");
        if (fav) {
            toggleFavorite(fav.dataset.favorite);
            return;
        }

        const playAction = event.target.closest("[data-play-index]");
        if (playAction) {
            const index = Number(playAction.dataset.playIndex);
            if (!Number.isNaN(index)) {
                if (index !== currentIndex) {
                    setCurrentTrack(index);
                }
                playCurrent();
            }
            return;
        }

        const card = event.target.closest("[data-track-index]");
        if (!card) {
            return;
        }

        const index = Number(card.dataset.trackIndex);
        if (Number.isNaN(index)) {
            return;
        }

        if (currentIndex !== index) {
            setCurrentTrack(index);
            playCurrent();
        } else {
            togglePlay();
        }
    });

    recentList.addEventListener("click", (event) => {
        const item = event.target.closest("[data-play-track-id]");
        if (!item) {
            return;
        }

        const index = library.tracks.findIndex((track) => track.id === item.dataset.playTrackId);
        if (index >= 0) {
            setCurrentTrack(index);
            playCurrent();
        }
    });

    queueBtn.addEventListener("click", () => {
        if (queuePanel.hidden) {
            ensureQueueSeeded();
            renderQueue();
        }
        queuePanel.hidden = !queuePanel.hidden;
        updateQueueToggleUI();
    });

    clearQueueBtn?.addEventListener("click", () => {
        queueIndices = [];
        renderQueue();
    });

    queueList.addEventListener("click", (event) => {
        const removeBtn = event.target.closest("[data-remove-queue-index]");
        if (removeBtn) {
            const queuePos = Number(removeBtn.dataset.removeQueueIndex);
            if (!Number.isNaN(queuePos)) {
                queueIndices.splice(queuePos, 1);
                renderQueue();
            }
            return;
        }

        const item = event.target.closest("[data-queue-index]");
        if (!item) {
            return;
        }

        const queuePos = Number(item.dataset.queueIndex);
        const trackIndex = queueIndices[queuePos];
        if (typeof trackIndex === "number") {
            setCurrentTrack(trackIndex);
            playCurrent();
        }
    });

    lyricsContent.addEventListener("click", (event) => {
        const track = getTrack(currentIndex);
        if (!track) {
            return;
        }

        if (event.target.closest("[data-open-lyrics-editor]")) {
            renderLyricsEditor(track);
            return;
        }

        if (event.target.closest("[data-cancel-lyrics-editor]")) {
            loadLyrics(track);
            return;
        }

        if (event.target.closest("[data-save-lyrics-editor]")) {
            const input = lyricsContent.querySelector("[data-lyrics-input]");
            const value = input instanceof HTMLTextAreaElement ? input.value : "";
            setCustomLyrics(track.id, value);
            loadLyrics(track);
            return;
        }

        if (event.target.closest("[data-clear-custom-lyrics]")) {
            setCustomLyrics(track.id, "");
            loadLyrics(track);
        }
    });

    playBtn.addEventListener("click", togglePlay);
    nextBtn.addEventListener("click", () => playNext(false));
    prevBtn.addEventListener("click", playPrevious);

    shuffleBtn.addEventListener("click", () => {
        isShuffle = !isShuffle;
        updateControlUI();
        persistState();
    });

    repeatBtn.addEventListener("click", () => {
        if (repeatMode === "off") {
            repeatMode = "all";
        } else if (repeatMode === "all") {
            repeatMode = "one";
        } else {
            repeatMode = "off";
        }
        updateControlUI();
        persistState();
    });

    favoriteBtn.addEventListener("click", () => {
        const track = getTrack(currentIndex);
        if (track) {
            toggleFavorite(track.id);
        }
    });

    muteBtn.addEventListener("click", () => {
        if (audio.volume > 0) {
            audio.dataset.lastVolume = String(audio.volume);
            audio.volume = 0;
            volumeRange.value = "0";
        } else {
            const restore = Number(audio.dataset.lastVolume || "0.8");
            audio.volume = Math.min(Math.max(restore, 0), 1);
            volumeRange.value = String(Math.round(audio.volume * 100));
        }
        updateControlUI();
        persistState();
    });

    volumeRange.addEventListener("input", () => {
        audio.volume = Number(volumeRange.value) / 100;
        updateControlUI();
        persistState();
    });

    progress.addEventListener("input", () => {
        if (!Number.isFinite(audio.duration) || audio.duration <= 0) {
            return;
        }
        const targetTime = (Number(progress.value) / 100) * audio.duration;
        audio.currentTime = targetTime;
        currentTimeEl.textContent = formatTime(targetTime);
        syncLyrics();
        persistState();
    });

    audio.addEventListener("timeupdate", () => {
        currentTimeEl.textContent = formatTime(audio.currentTime);
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
            totalTimeEl.textContent = formatTime(audio.duration);
            progress.value = String((audio.currentTime / audio.duration) * 100);
        }
        syncLyrics();
    });

    audio.addEventListener("play", () => {
        isPlaying = true;
        updateControlUI();
    });

    audio.addEventListener("pause", () => {
        if (!audio.ended) {
            isPlaying = false;
            updateControlUI();
        }
    });

    audio.addEventListener("ended", () => {
        playNext(true);
    });

    document.addEventListener("keydown", (event) => {
        const target = event.target;
        const typing = target instanceof HTMLElement
            && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
        if (typing) {
            return;
        }

        if (event.code === "Space") {
            event.preventDefault();
            togglePlay();
        }

        if (event.code === "ArrowLeft") {
            event.preventDefault();
            playPrevious();
        }

        if (event.code === "ArrowRight") {
            event.preventDefault();
            playNext(false);
        }

        if (event.code === "ArrowUp") {
            event.preventDefault();
            audio.volume = Math.min(1, audio.volume + 0.05);
            volumeRange.value = String(Math.round(audio.volume * 100));
            updateControlUI();
            persistState();
        }

        if (event.code === "ArrowDown") {
            event.preventDefault();
            audio.volume = Math.max(0, audio.volume - 0.05);
            volumeRange.value = String(Math.round(audio.volume * 100));
            updateControlUI();
            persistState();
        }
    });

    window.addEventListener("beforeunload", persistState);
}

async function fetchLibrary() {
    const response = await fetch("/api/library");
    if (!response.ok) {
        throw new Error("Failed to load music library");
    }

    const data = await response.json();
    library = {
        playlists: data.playlists || [],
        tracks: (data.tracks || []).map((track) => ({
            ...track,
            artist: typeof track.artist === "string" && track.artist.trim() ? track.artist.trim() : "Unknown Artist",
            durationLabel: Number.isFinite(track.durationSeconds) ? formatTime(track.durationSeconds) : "--:--"
        }))
    };
}

async function init() {
    restoreLocalState();
    bindEvents();

    try {
        if (window.location.protocol === "file:") {
            throw new Error("Please run this app with Express: npm start, then open http://localhost:3000");
        }

        await fetchLibrary();
        renderMiniPlaylists();
        renderPlaylistStrip();
        renderSongList();
        renderRecent();
        renderQueue();

        if (!library.tracks.length) {
            playerTitle.textContent = "No songs found";
            playerPlaylist.textContent = "Add MP3 files with artist tags and optional .lrc/.txt lyrics";
            return;
        }

        if (currentIndex < 0 || currentIndex >= library.tracks.length) {
            currentIndex = 0;
        }

        setCurrentTrack(currentIndex, true);
        restoreCurrentTime();
        syncNavWithActivePlaylist();
        updateQueueToggleUI();
        updateControlUI();
    } catch (error) {
        songList.innerHTML = `<p class="emptyState">${escapeHtml(error.message)}</p>`;
        resultSummary.textContent = "Unable to load library. Start server with: npm start";
    } finally {
        setTimeout(() => {
            loader.classList.add("isHidden");
        }, 500);
    }
}

init();

