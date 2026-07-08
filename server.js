const express = require("express");
const fs = require("node:fs/promises");
const path = require("node:path");
const { parseFile } = require("music-metadata");

const app = express();
const PORT = process.env.PORT || 3000;

const ROOT = __dirname;
const SONGS_ROOT = path.join(ROOT, "songs");
const IMAGES_ROOT = path.join(ROOT, "images");

const PLAYLIST_META = {
    "Off campus": {
        id: "off-campus",
        name: "Off Campus",
        cover: "/images/offcampus.jpg"
    },
    "My Demon": {
        id: "my-demon",
        name: "My Demon",
        cover: "/images/mydemon.jpg"
    },
    "XOKITTY": {
        id: "xokitty",
        name: "XOKITTY",
        cover: "/images/xokitty.jpg"
    },
    BusinessProposal: {
        id: "business-proposal",
        name: "Business Proposal",
        cover: "/images/businessproposal.jpg"
    }
};

const CURATED_TRACK_OVERRIDES = {
    "Off campus": {
        strict: true,
        tracks: [
            { match: /the\s*bitch\s*is\s*back/i, title: "The Bitch Is Back", artist: "Elton John" },
            { match: /\bsoup\b/i, title: "Soup", artist: "Remi Wolf" },
            { match: /dancing\s*with\s*myself/i, title: "Dancing With Myself", artist: "Billy Idol" },
            { match: /are\s*you\s*gonna\s*be\s*my\s*girl/i, title: "Are You Gonna Be My Girl", artist: "Jet" },
            { match: /howlin'?\s*for\s*you/i, title: "Howlin' for You", artist: "The Black Keys" },
            { match: /on\s*the\s*floor/i, title: "On the Floor", artist: "Jennifer Lopez ft. Pitbull" },
            { match: /edge\s*of\s*the\s*earth/i, title: "Edge of the Earth", artist: "The Beaches" },
            { match: /cherry\s*pie/i, title: "Cherry Pie", artist: "Warrant" },
            { match: /scatterbrain/i, title: "Scatterbrain", artist: "Emei" },
            { match: /baby\s*now\s*that\s*i\s*found\s*you/i, title: "Baby Now That I Found You", artist: "Ella Bright" },
            { match: /lovefool/i, title: "Lovefool", artist: "The Cardigans" },
            { match: /whiplash/i, title: "Whiplash", artist: "aespa" },
            { match: /\bgirls\b/i, title: "GIRLS", artist: "The Kid LAROI" },
            { match: /bed\s*on\s*fire/i, title: "Bed On Fire", artist: "G Flip" },
            { match: /sue\s*me/i, title: "Sue Me", artist: "Audrey Hobert" },
            { match: /good\s*girls\s*go\s*bad/i, title: "Good Girls Go Bad", artist: "Cobra Starship" },
            { match: /we\s*never\s*dated/i, title: "we never dated", artist: "Sombr" },
            { match: /fade\s*into\s*you/i, title: "Fade Into You", artist: "Mazzy Star" },
            { match: /girl\s*that\s*i\s*am/i, title: "Girl That I Am", artist: "Ella Bright" }
        ]
    },
    XOKITTY: {
        strict: true,
        tracks: [
            { match: /\bhot\b/i, title: "HOT", artist: "SEVENTEEN" },
            { match: /telepathy/i, title: "Telepathy", artist: "BTS" },
            { match: /pink\s*venom/i, title: "Pink Venom", artist: "BLACKPINK" },
            { match: /what\s*you\s*waiting\s*for/i, title: "What You Waiting For", artist: "Jeon Somi" },
            { match: /\bxoxo\b/i, title: "XOXO", artist: "Jeon Somi" },
            { match: /maniac/i, title: "Maniac", artist: "Stray Kids" },
            { match: /\bicy\b/i, title: "Icy", artist: "ITZY" },
            { match: /no\s*good\s*reason/i, title: "No Good Reason", artist: "Everglow" },
            { match: /wherever\s*u\s*r/i, title: "Wherever U R", artist: "UMI ft. V of BTS" },
            { match: /by\s*my\s*side/i, title: "By My Side", artist: "Saint Rene" }
        ]
    },
    "My Demon": {
        strict: true,
        tracks: [
            { match: /whenever/i, title: "Whenever, Wherever", artist: "Roy Kim" },
            { match: /(?:^|[_\s-])true(?:[_\s.-]|$)/i, title: "True", artist: "Yerin Baek" },
            { match: /way[_\s-]*to[_\s-]*lose[_\s-]*you/i, title: "The Way to Lose You", artist: "10cm" },
            { match: /our[_\s-]*night/i, title: "Our Night", artist: "NewJeans" }
        ]
    },
    BusinessProposal: {
        strict: true,
        tracks: [
            { match: /love[,\s]*maybe/i, title: "Love, Maybe", artist: "MeloMance" },
            { match: /melting/i, title: "Melting", artist: "BamBam" },
            { match: /you\s*are\s*mine/i, title: "You Are Mine", artist: "VICTON" }
        ]
    }
};

function getCuratedOverride(folderName, fileName) {
    const playlistConfig = CURATED_TRACK_OVERRIDES[folderName];
    if (!playlistConfig) {
        return { include: true, data: null };
    }

    const target = fileName.toLowerCase();
    const matchedIndex = playlistConfig.tracks.findIndex((item) => item.match.test(target));

    if (matchedIndex < 0) {
        return {
            include: !playlistConfig.strict,
            data: null
        };
    }

    const matched = playlistConfig.tracks[matchedIndex];
    return {
        include: true,
        data: {
            title: matched.title,
            artist: matched.artist,
            order: matchedIndex
        }
    };
}

function slugify(input) {
    return input
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
}

function toWebPath(...segments) {
    return segments.map((seg) => encodeURIComponent(seg)).join("/");
}

function stripMp3Extensions(name) {
    let value = name;
    while (value.toLowerCase().endsWith(".mp3")) {
        value = value.slice(0, -4);
    }
    return value;
}

function cleanTrackTitle(name) {
    const withoutExt = stripMp3Extensions(name);
    const cleaned = withoutExt
        .replaceAll("_", " ")
        .replace(/\[(lyrics?|mv|audio|official video|official visualizer|official lyric video|color coded lyrics?)\]/gi, "")
        .replace(/\((lyrics?|mv|audio|official video|official visualizer|official lyric video|color coded lyrics?)\)/gi, "")
        .replace(/\b(lyrics?|mv|official visualizer|official lyric video|official video|audio|color coded lyrics?)\b/gi, "")
        .replace(/\s+/g, " ")
        .replace(/\s*[-|]\s*$/g, "")
        .trim();

    return cleaned || withoutExt.trim();
}

function toShortTitle(title, maxLength = 34) {
    if (title.length <= maxLength) {
        return title;
    }
    return `${title.slice(0, maxLength - 3).trimEnd()}...`;
}

function findLyricsFile(baseName, filesByLowerName) {
    const candidateExtensions = [".lrc", ".txt"];
    for (const ext of candidateExtensions) {
        const key = `${baseName}${ext}`.toLowerCase();
        const match = filesByLowerName.get(key);
        if (match) {
            return match;
        }
    }
    return null;
}

function normalizeArtist(metadata) {
    const artists = metadata?.common?.artists;
    if (Array.isArray(artists) && artists.length) {
        const joined = artists.map((item) => String(item).trim()).filter(Boolean).join(", ");
        if (joined) {
            return joined;
        }
    }

    const artist = metadata?.common?.artist;
    if (typeof artist === "string" && artist.trim()) {
        return artist.trim();
    }

    return "Unknown Artist";
}

async function getAudioMetadata(filePath) {
    try {
        const metadata = await parseFile(filePath);
        return {
            durationSeconds: Number.isFinite(metadata.format.duration) ? Math.round(metadata.format.duration) : null,
            artist: normalizeArtist(metadata)
        };
    } catch {
        return {
            durationSeconds: null,
            artist: "Unknown Artist"
        };
    }
}

async function scanLibrary() {
    const entries = await fs.readdir(SONGS_ROOT, { withFileTypes: true });
    const folders = entries.filter((entry) => entry.isDirectory());

    const playlists = [];
    const tracks = [];

    for (const folderEntry of folders) {
        const folderName = folderEntry.name;
        const config = PLAYLIST_META[folderName] || {
            id: slugify(folderName),
            name: folderName,
            cover: "/images/offcampus.jpg"
        };

        const folderPath = path.join(SONGS_ROOT, folderName);
        const fileEntries = await fs.readdir(folderPath, { withFileTypes: true });

        const filesByLowerName = new Map();
        for (const fileEntry of fileEntries) {
            if (!fileEntry.isFile()) {
                continue;
            }
            filesByLowerName.set(fileEntry.name.toLowerCase(), fileEntry.name);
        }

        const mp3Files = [...filesByLowerName.values()]
            .filter((fileName) => fileName.toLowerCase().endsWith(".mp3"))
            .sort((a, b) => a.localeCompare(b));

        let playlistTrackCount = 0;

        for (const fileName of mp3Files) {
            const ext = path.extname(fileName);
            const baseName = path.basename(fileName, ext);
            const curated = getCuratedOverride(folderName, fileName);
            if (!curated.include) {
                continue;
            }

            const cleanedTitle = cleanTrackTitle(baseName);
            const lyricsFile = findLyricsFile(baseName, filesByLowerName);
            const relativeAudioPath = toWebPath(folderName, fileName);
            const relativeLyricsPath = lyricsFile ? toWebPath(folderName, lyricsFile) : null;

            const fullAudioPath = path.join(folderPath, fileName);
            const audioMetadata = await getAudioMetadata(fullAudioPath);

            tracks.push({
                id: `${config.id}__${slugify(baseName)}__${Buffer.from(fileName).toString("base64url")}`,
                title: curated.data?.title || cleanedTitle,
                shortTitle: toShortTitle(curated.data?.title || cleanedTitle),
                artist: curated.data?.artist || audioMetadata.artist,
                order: Number.isInteger(curated.data?.order) ? curated.data.order : null,
                originalTitle: baseName,
                fileName,
                playlistId: config.id,
                playlistName: config.name,
                cover: config.cover,
                audioUrl: `/songs/${relativeAudioPath}`,
                lyricsUrl: relativeLyricsPath ? `/songs/${relativeLyricsPath}` : null,
                durationSeconds: audioMetadata.durationSeconds
            });

            playlistTrackCount += 1;
        }

        playlists.push({
            id: config.id,
            name: config.name,
            folder: folderName,
            cover: config.cover,
            trackCount: playlistTrackCount
        });
    }

    playlists.sort((a, b) => a.name.localeCompare(b.name));
    tracks.sort((a, b) => {
        if (a.playlistId === b.playlistId && Number.isInteger(a.order) && Number.isInteger(b.order)) {
            return a.order - b.order;
        }
        return a.title.localeCompare(b.title);
    });

    tracks.forEach((track) => {
        delete track.order;
    });

    return {
        generatedAt: new Date().toISOString(),
        playlists,
        tracks
    };
}

app.use(express.static(ROOT));
app.use("/songs", express.static(SONGS_ROOT));
app.use("/images", express.static(IMAGES_ROOT));

app.get("/api/library", async (_req, res) => {
    try {
        const data = await scanLibrary();
        res.json(data);
    } catch (error) {
        res.status(500).json({
            error: "Failed to scan library",
            message: error.message
        });
    }
});

app.get("/", (_req, res) => {
    res.sendFile(path.join(ROOT, "index.html"));
});

function startServer(startPort, attemptsLeft = 10) {
    const server = app.listen(startPort, () => {
        console.log(`VIBE//PLAY running on http://localhost:${startPort}`);
    });

    server.on("error", (error) => {
        if (error.code === "EADDRINUSE" && attemptsLeft > 0) {
            const nextPort = startPort + 1;
            console.warn(`Port ${startPort} is in use. Trying ${nextPort}...`);
            startServer(nextPort, attemptsLeft - 1);
            return;
        }

        console.error("Server failed to start:", error.message);
        process.exit(1);
    });
}

startServer(Number(PORT) || 3000);
