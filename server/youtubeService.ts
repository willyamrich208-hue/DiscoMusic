const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';

const CACHE_TTL_MS = 5 * 60 * 1000;
const TRACK_CACHE_TTL_MS = 15 * 60 * 1000;

export interface YouTubeTrackItem {
  id: string;
  title: string;
  artist: string;
  album: string;
  channelTitle: string;
  duration: number;
  viewCount: number;
  likeCount: number;
  rank: number;
  coverUrl: string;
  streamUrl: string;
  link: string;
  publishedAt?: string;
}

export interface YouTubePlaylistItem {
  id: string;
  title: string;
  creatorName: string;
  trackCount: number;
  coverUrl: string;
  link: string;
}

export interface YouTubeAlbumItem {
  id: string;
  title: string;
  artist: string;
  coverUrl: string;
  trackCount: number;
  releaseDate: string;
  link: string;
}

export interface YouTubeGenreItem {
  id: string;
  name: string;
}

export interface YouTubeExploreResult {
  tracks: YouTubeTrackItem[];
  playlists: YouTubePlaylistItem[];
  albums: YouTubeAlbumItem[];
  genres: YouTubeGenreItem[];
  mode: 'charts' | 'search';
  apiKeyConfigured: boolean;
}

export interface YouTubeResolvedResult {
  kind: 'track' | 'playlist' | 'search';
  title: string;
  subtitle: string;
  coverUrl: string;
  tracks: YouTubeTrackItem[];
  playlists: YouTubePlaylistItem[];
  albums: YouTubeAlbumItem[];
}

export const YOUTUBE_GENRES: YouTubeGenreItem[] = [
  { id: 'all', name: 'Melhores' },
  { id: 'br', name: 'Brasil' },
  { id: 'pop', name: 'Pop & Hits' },
  { id: 'sertanejo', name: 'Sertanejo & MPB' },
  { id: 'hiphop', name: 'Hip-Hop & Trap' },
  { id: 'rock', name: 'Rock' },
  { id: 'eletronica', name: 'Eletrônica' },
];

const GENRE_QUERIES: Record<
  string,
  { searchQuery: string; regionCode: string; playlistSeedIds: string[] }
> = {
  all: {
    searchQuery: 'official music video hits',
    regionCode: 'BR',
    playlistSeedIds: [
      'PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI',
      'PLDIoUOhQQPlXr63I_vwF9GD8sAKh77dWU',
      'PL4fGSI1pDJn6puJdseH2Rt9sMvt9E2M4i',
    ],
  },
  br: {
    searchQuery: 'melhores musicas brasil clipe oficial',
    regionCode: 'BR',
    playlistSeedIds: [
      'PL4fGSI1pDJn6puJdseH2Rt9sMvt9E2M4i',
      'PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI',
    ],
  },
  pop: {
    searchQuery: 'top pop hits official music video',
    regionCode: 'US',
    playlistSeedIds: [
      'PLMC9KNkIncKtPzgY-5rmhvj7fax8fdxoj',
      'PLDIoUOhQQPlXr63I_vwF9GD8sAKh77dWU',
    ],
  },
  sertanejo: {
    searchQuery: 'sertanejo mpb clipe oficial hits',
    regionCode: 'BR',
    playlistSeedIds: ['PL4fGSI1pDJn6puJdseH2Rt9sMvt9E2M4i'],
  },
  hiphop: {
    searchQuery: 'hip hop rap trap official music video',
    regionCode: 'US',
    playlistSeedIds: ['PLDIoUOhQQPlX_cJ5R8tA7g2z3nB3vQ0M2'],
  },
  rock: {
    searchQuery: 'best rock songs official music video',
    regionCode: 'US',
    playlistSeedIds: ['PL3485902CC4FB6C67'],
  },
  eletronica: {
    searchQuery: 'best electronic dance music official video',
    regionCode: 'US',
    playlistSeedIds: ['PLw-VjHDlEOgvWPpRBs9FRGgJcKHubTI6m'],
  },
};

const CURATED_MUSIC_ALBUMS: YouTubeAlbumItem[] = [
  {
    id: 'PL3485902CC4FB6C67',
    title: 'Rock Clássicos & Hits',
    artist: 'Seleção Rock',
    coverUrl: 'https://i.ytimg.com/vi/fJ9rUzIMcZQ/hqdefault.jpg',
    trackCount: 25,
    releaseDate: 'Clássicos',
    link: 'https://www.youtube.com/playlist?list=PL3485902CC4FB6C67',
  },
  {
    id: 'PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI',
    title: 'Top Hits Globais',
    artist: 'YouTube Music',
    coverUrl: 'https://i.ytimg.com/vi/kPa7bsKwL-c/hqdefault.jpg',
    trackCount: 30,
    releaseDate: 'Atual',
    link: 'https://www.youtube.com/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI',
  },
  {
    id: 'PL4fGSI1pDJn6puJdseH2Rt9sMvt9E2M4i',
    title: 'Mais Tocadas Brasil',
    artist: 'Brasil Charts',
    coverUrl: 'https://i.ytimg.com/vi/5qap5aO4i9A/hqdefault.jpg',
    trackCount: 25,
    releaseDate: 'Atual',
    link: 'https://www.youtube.com/playlist?list=PL4fGSI1pDJn6puJdseH2Rt9sMvt9E2M4i',
  },
  {
    id: 'PLMC9KNkIncKtPzgY-5rmhvj7fax8fdxoj',
    title: 'Pop Hits Essenciais',
    artist: 'Pop Collection',
    coverUrl: 'https://i.ytimg.com/vi/JGwWNGJdvx8/hqdefault.jpg',
    trackCount: 25,
    releaseDate: 'Atual',
    link: 'https://www.youtube.com/playlist?list=PLMC9KNkIncKtPzgY-5rmhvj7fax8fdxoj',
  },
  {
    id: 'PLDIoUOhQQPlXr63I_vwF9GD8sAKh77dWU',
    title: 'Billboard Hot Selections',
    artist: 'Top Charts',
    coverUrl: 'https://i.ytimg.com/vi/fHI8X4OXluQ/hqdefault.jpg',
    trackCount: 25,
    releaseDate: 'Atual',
    link: 'https://www.youtube.com/playlist?list=PLDIoUOhQQPlXr63I_vwF9GD8sAKh77dWU',
  },
];

const CURATED_MUSIC_PLAYLISTS: YouTubePlaylistItem[] = [
  {
    id: 'PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI',
    title: 'Melhores Músicas do Momento',
    creatorName: 'YouTube Music',
    trackCount: 30,
    coverUrl: 'https://i.ytimg.com/vi/kPa7bsKwL-c/hqdefault.jpg',
    link: 'https://www.youtube.com/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI',
  },
  {
    id: 'PL4fGSI1pDJn6puJdseH2Rt9sMvt9E2M4i',
    title: 'Top Brasil Oficial',
    creatorName: 'Brasil Music',
    trackCount: 25,
    coverUrl: 'https://i.ytimg.com/vi/JGwWNGJdvx8/hqdefault.jpg',
    link: 'https://www.youtube.com/playlist?list=PL4fGSI1pDJn6puJdseH2Rt9sMvt9E2M4i',
  },
  {
    id: 'PLMC9KNkIncKtPzgY-5rmhvj7fax8fdxoj',
    title: 'Hits Pop Mundiais',
    creatorName: 'Pop Hits',
    trackCount: 25,
    coverUrl: 'https://i.ytimg.com/vi/4NRXx6U8ABQ/hqdefault.jpg',
    link: 'https://www.youtube.com/playlist?list=PLMC9KNkIncKtPzgY-5rmhvj7fax8fdxoj',
  },
  {
    id: 'PLDIoUOhQQPlXr63I_vwF9GD8sAKh77dWU',
    title: 'Seleção Internacional',
    creatorName: 'Global Charts',
    trackCount: 25,
    coverUrl: 'https://i.ytimg.com/vi/fHI8X4OXluQ/hqdefault.jpg',
    link: 'https://www.youtube.com/playlist?list=PLDIoUOhQQPlXr63I_vwF9GD8sAKh77dWU',
  },
  {
    id: 'PLw-VjHDlEOgvWPpRBs9FRGgJcKHubTI6m',
    title: 'Eletrônica & Club',
    creatorName: 'Dance Selection',
    trackCount: 20,
    coverUrl: 'https://i.ytimg.com/vi/60ItHLz5WEA/hqdefault.jpg',
    link: 'https://www.youtube.com/playlist?list=PLw-VjHDlEOgvWPpRBs9FRGgJcKHubTI6m',
  },
];

const MAX_EXPLORE_CACHE = 120;
const MAX_PLAYLIST_CACHE = 120;
const MAX_TRACK_CACHE = 400;

const exploreCache = new Map<string, { data: YouTubeExploreResult; expiresAt: number }>();
const playlistCache = new Map<string, { tracks: YouTubeTrackItem[]; expiresAt: number }>();
const trackCache = new Map<string, { track: YouTubeTrackItem; expiresAt: number }>();

function setBoundedCache<V extends { expiresAt: number }>(
  map: Map<string, V>,
  key: string,
  value: V,
  maxSize: number
): void {
  const now = Date.now();
  if (map.size >= maxSize) {
    for (const [k, entry] of map.entries()) {
      if (entry.expiresAt <= now) map.delete(k);
    }
    while (map.size >= maxSize) {
      const oldest = map.keys().next().value;
      if (!oldest) break;
      map.delete(oldest);
    }
  }
  map.set(key, value);
}

const NON_MUSIC_OR_ALTERED_RE =
  /\b(slowed|reverb|sped up|speed up|nightcore|8d|bass boosted|earrape|karaoke|reaction|react|tutorial|podcast|entrevista|interview|full album|album completo|1 hour|2 hours|3 hours|10 hours|ringtone|gameplay|trailer|unboxing|ao vivo completo|aula|curso|resumo|highlights|vlog|shorts|mashup|parodia|paródia|compilation|compilação|megamix|top 100|top 50)\b/i;

export function getYoutubeApiKey(): string {
  return (process.env.YOUTUBE_API_KEY || '').trim();
}

export function isValidYoutubeVideoId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{11}$/.test(id.trim());
}

export function isValidYoutubePlaylistId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{10,64}$/.test(id.trim());
}

function parseIso8601Duration(iso?: string): number {
  if (!iso || typeof iso !== 'string') return 0;
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!match) return 0;
  const h = Number(match[1] || 0);
  const m = Number(match[2] || 0);
  const s = Number(match[3] || 0);
  return h * 3600 + m * 60 + s;
}

function parseLengthText(text?: string): number {
  if (!text || typeof text !== 'string') return 0;
  const clean = text.trim();
  if (!/^\d+(?::\d{1,2}){1,2}$/.test(clean)) return 0;
  const parts = clean.split(':').map((n) => Number(n));
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function cleanChannelArtist(channelTitle: string): string {
  return channelTitle
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .replace(/\b(Official|Oficial|Music|Channel)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function squashText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function sanitizeArtistName(artist: string): string {
  return artist
    .replace(/\s*,\s*@[^\s,;]+/g, '')
    .replace(/\s+@[^\s,;]+/g, '')
    .replace(/^@[^\s,;]+\s*/g, '')
    .replace(/,\s*,+/g, ',')
    .replace(/,\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanYoutubeMusicMeta(
  rawTitle: string,
  channelTitle: string
): { title: string; artist: string } {
  const cleanedChannel = cleanChannelArtist(channelTitle || 'Artista');
  const titleNoTags = rawTitle
    .replace(
      /\s*[\(\[]\s*(?:Official\s*(?:Music\s*)?Video|Official\s*Audio|Clipe\s*Oficial|Videoclipe\s*Oficial|Vídeo\s*Oficial|Video\s*Oficial|Lyric\s*Video|Official\s*Lyric\s*Video|Visualizer|Official\s*Visualizer|Audio|Áudio\s*Oficial|MV|M\/V|HD|4K|HQ|Explicit|Lyrics|Letra|Traduzido|Tradução|Legendado)\s*[\)\]]/gi,
      ''
    )
    .replace(/\s*[\(\[]\s*\d{4}\s*(?:Remaster(?:ed)?|Version)?\s*[\)\]]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  const chSquash = squashText(cleanedChannel);

  const dashSplit = titleNoTags.split(/\s+[-–—]\s+|\s*[-–—]\s+(?=[A-ZÁÀÂÃÉÈÊÍÓÒÔÕÚÇ0-9])|\s+[-–—]\s*/);
  if (dashSplit.length >= 2) {
    const left = dashSplit[0].trim();
    const right = dashSplit.slice(1).join(' - ').trim();
    const leftSquash = squashText(left);
    const rightSquash = squashText(right);

    // Handle "Song Title - Artist" when channel matches the right side (ignoring spaces/accents)
    if (
      chSquash.length >= 3 &&
      (rightSquash.includes(chSquash) || chSquash.includes(rightSquash)) &&
      !(leftSquash.includes(chSquash) || (leftSquash.length >= 3 && chSquash.includes(leftSquash))) &&
      left.length >= 1 &&
      right.length <= 60
    ) {
      return {
        artist: sanitizeArtistName(right) || cleanedChannel,
        title: left,
      };
    }

    // Handle "Artist - Song Title" when channel matches left side or default split
    if (
      chSquash.length >= 3 &&
      (leftSquash.includes(chSquash) || (leftSquash.length >= 3 && chSquash.includes(leftSquash))) &&
      right.length >= 1
    ) {
      return {
        artist: sanitizeArtistName(left) || cleanedChannel,
        title: right,
      };
    }

    if (left.length >= 2 && left.length <= 60 && right.length >= 1) {
      return {
        artist: sanitizeArtistName(left) || cleanedChannel,
        title: right,
      };
    }
  }

  return {
    artist: sanitizeArtistName(cleanedChannel) || 'YouTube Music',
    title: titleNoTags || rawTitle.trim(),
  };
}

export function isHighQualityMusicCandidate(params: {
  rawTitle: string;
  durationSec: number;
  allowExplicitQuery?: string;
}): boolean {
  const { rawTitle, durationSec, allowExplicitQuery } = params;
  if (!rawTitle || rawTitle.trim().length < 2) return false;

  if (durationSec > 0 && (durationSec <= 45 || durationSec > 600)) {
    return false;
  }

  if (NON_MUSIC_OR_ALTERED_RE.test(rawTitle)) {
    const queryLower = (allowExplicitQuery || '').toLowerCase();
    const match = rawTitle.match(NON_MUSIC_OR_ALTERED_RE)?.[0]?.toLowerCase() || '';
    if (!match || !queryLower.includes(match)) {
      return false;
    }
  }

  return true;
}

function pickBestThumbnail(
  thumbs:
    | Record<string, { url?: string; width?: number }>
    | Array<{ url?: string }>
    | undefined,
  videoId: string
): string {
  if (Array.isArray(thumbs)) {
    const best = thumbs.slice(-1)[0]?.url;
    if (best && best.startsWith('https://')) return best;
  } else if (thumbs && typeof thumbs === 'object') {
    const ordered = ['maxres', 'standard', 'high', 'medium', 'default'];
    for (const key of ordered) {
      const url = thumbs[key]?.url;
      if (url && url.startsWith('https://')) return url;
    }
  }
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

function computeQualityScore(params: {
  viewCount: number;
  likeCount: number;
  channelTitle: string;
  rawTitle: string;
}): number {
  let score = Math.log10(Math.max(10, params.viewCount + 1)) * 12;
  score += Math.log10(Math.max(10, params.likeCount + 1)) * 5;
  if (/vevo|topic|official|oficial|records|music/i.test(params.channelTitle)) {
    score += 18;
  }
  if (/official\s*(music\s*)?video|official\s*audio|clipe\s*oficial/i.test(params.rawTitle)) {
    score += 10;
  }
  return Math.round(score * 10);
}

async function fetchYoutubeApiJson<T>(
  endpoint: string,
  params: Record<string, string | number | undefined>,
  timeoutMs = 8000
): Promise<T> {
  const apiKey = getYoutubeApiKey();
  if (!apiKey) {
    throw new Error('YOUTUBE_API_KEY não configurada');
  }

  const url = new URL(`${YOUTUBE_API_BASE}${endpoint}`);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') {
      url.searchParams.set(k, String(v));
    }
  }
  url.searchParams.set('key', apiKey);

  const res = await fetch(url.toString(), {
    headers: { 'User-Agent': 'VeloceMusic/1.0' },
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`YouTube API HTTP ${res.status}: ${errText.slice(0, 160)}`);
  }

  return (await res.json()) as T;
}

interface RawYoutubeVideoResource {
  id?: string;
  snippet?: {
    title?: string;
    channelTitle?: string;
    publishedAt?: string;
    categoryId?: string;
    thumbnails?: Record<string, { url?: string }>;
  };
  contentDetails?: {
    duration?: string;
  };
  statistics?: {
    viewCount?: string;
    likeCount?: string;
  };
}

function normalizeYoutubeVideoResource(
  raw: RawYoutubeVideoResource,
  explicitQuery?: string
): YouTubeTrackItem | null {
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!isValidYoutubeVideoId(id)) return null;

  const rawTitle = String(raw.snippet?.title || '').trim();
  if (!rawTitle || rawTitle === 'Private video' || rawTitle === 'Deleted video') {
    return null;
  }

  const duration = parseIso8601Duration(raw.contentDetails?.duration);
  if (
    !isHighQualityMusicCandidate({
      rawTitle,
      durationSec: duration,
      allowExplicitQuery: explicitQuery,
    })
  ) {
    return null;
  }

  const channelTitle = String(raw.snippet?.channelTitle || '').trim();
  const { title, artist } = cleanYoutubeMusicMeta(rawTitle, channelTitle);
  const viewCount = Number(raw.statistics?.viewCount || 0) || 0;
  const likeCount = Number(raw.statistics?.likeCount || 0) || 0;
  const coverUrl = pickBestThumbnail(raw.snippet?.thumbnails, id);
  const rank = computeQualityScore({
    viewCount,
    likeCount,
    channelTitle,
    rawTitle,
  });

  return {
    id,
    title,
    artist,
    album: cleanChannelArtist(channelTitle) || 'YouTube Music',
    channelTitle,
    duration,
    viewCount,
    likeCount,
    rank,
    coverUrl,
    streamUrl: `/api/youtube/tracks/${encodeURIComponent(id)}/stream`,
    link: `https://www.youtube.com/watch?v=${id}`,
    publishedAt: raw.snippet?.publishedAt,
  };
}

async function fetchVideosByIdsApi(
  ids: string[],
  explicitQuery?: string
): Promise<YouTubeTrackItem[]> {
  const validIds = Array.from(new Set(ids.filter(isValidYoutubeVideoId))).slice(0, 50);
  if (validIds.length === 0) return [];

  const payload = await fetchYoutubeApiJson<{ items?: RawYoutubeVideoResource[] }>(
    '/videos',
    {
      part: 'snippet,contentDetails,statistics',
      id: validIds.join(','),
    }
  );

  const out: YouTubeTrackItem[] = [];
  for (const item of payload.items || []) {
    const normalized = normalizeYoutubeVideoResource(item, explicitQuery);
    if (normalized) {
      out.push(normalized);
      setBoundedCache(
        trackCache,
        normalized.id,
        {
          track: normalized,
          expiresAt: Date.now() + TRACK_CACHE_TTL_MS,
        },
        MAX_TRACK_CACHE
      );
    }
  }
  return out;
}

// Extract ytInitialData JSON object safely from YouTube HTML pages (used only when API key is unset or quota exhausted)
async function fetchYtInitialData(pageUrl: string): Promise<Record<string, unknown> | null> {
  const res = await fetch(pageUrl, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
      Cookie: 'CONSENT=YES+cb.20210328-17-p0.en+FX+999',
    },
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) return null;
  const html = await res.text();
  const marker = 'var ytInitialData = ';
  const startIdx = html.indexOf(marker);
  if (startIdx === -1) return null;
  const jsonStart = startIdx + marker.length;
  const scriptEnd = html.indexOf(';</script>', jsonStart);
  if (scriptEnd === -1) return null;
  try {
    return JSON.parse(html.slice(jsonStart, scriptEnd)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function collectNodesByKey(
  root: unknown,
  targetKey: string,
  out: Array<Record<string, unknown>> = [],
  depth = 0
): Array<Record<string, unknown>> {
  if (!root || typeof root !== 'object' || depth > 24) return out;
  if (Array.isArray(root)) {
    for (const item of root) {
      collectNodesByKey(item, targetKey, out, depth + 1);
    }
    return out;
  }
  const obj = root as Record<string, unknown>;
  if (obj[targetKey] && typeof obj[targetKey] === 'object') {
    out.push(obj[targetKey] as Record<string, unknown>);
  }
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      collectNodesByKey(val, targetKey, out, depth + 1);
    }
  }
  return out;
}

function readYtText(field: unknown): string {
  if (!field || typeof field !== 'object') return '';
  const f = field as { simpleText?: string; runs?: Array<{ text?: string }> };
  if (typeof f.simpleText === 'string') return f.simpleText;
  if (Array.isArray(f.runs)) {
    return f.runs.map((r) => r.text || '').join('');
  }
  return '';
}

function parseCompactViewText(text: string): number {
  const lower = text.toLowerCase().replace(/\s+/g, ' ');
  const m = lower.match(/([\d.,]+)\s*(bi|b|mi|m|mil|k)?/);
  if (!m) return 0;
  const num = Number(m[1].replace(/\./g, '').replace(',', '.'));
  if (!Number.isFinite(num)) return 0;
  const unit = m[2] || '';
  if (unit === 'bi' || unit === 'b') return Math.round(num * 1_000_000_000);
  if (unit === 'mi' || unit === 'm') return Math.round(num * 1_000_000);
  if (unit === 'mil' || unit === 'k') return Math.round(num * 1_000);
  return Math.round(num);
}

function extractTracksFromYtInitialData(
  data: Record<string, unknown>,
  explicitQuery?: string
): YouTubeTrackItem[] {
  const seen = new Set<string>();
  const out: YouTubeTrackItem[] = [];

  const pushCandidate = (candidate: {
    id: string;
    rawTitle: string;
    channelTitle: string;
    duration: number;
    viewCount: number;
    coverUrl: string;
  }) => {
    if (!isValidYoutubeVideoId(candidate.id) || seen.has(candidate.id)) return;
    if (!candidate.rawTitle) return;
    if (
      !isHighQualityMusicCandidate({
        rawTitle: candidate.rawTitle,
        durationSec: candidate.duration,
        allowExplicitQuery: explicitQuery,
      })
    ) {
      return;
    }

    const { title, artist } = cleanYoutubeMusicMeta(
      candidate.rawTitle,
      candidate.channelTitle
    );
    seen.add(candidate.id);
    const item: YouTubeTrackItem = {
      id: candidate.id,
      title,
      artist,
      album: cleanChannelArtist(candidate.channelTitle) || 'YouTube Music',
      channelTitle: candidate.channelTitle,
      duration: candidate.duration,
      viewCount: candidate.viewCount,
      likeCount: 0,
      rank: computeQualityScore({
        viewCount: candidate.viewCount || 500000,
        likeCount: 0,
        channelTitle: candidate.channelTitle,
        rawTitle: candidate.rawTitle,
      }),
      coverUrl: candidate.coverUrl,
      streamUrl: `/api/youtube/tracks/${encodeURIComponent(candidate.id)}/stream`,
      link: `https://www.youtube.com/watch?v=${candidate.id}`,
    };
    out.push(item);
    setBoundedCache(
      trackCache,
      candidate.id,
      {
        track: item,
        expiresAt: Date.now() + TRACK_CACHE_TTL_MS,
      },
      MAX_TRACK_CACHE
    );
  };

  const renderers = [
    ...collectNodesByKey(data, 'playlistVideoRenderer'),
    ...collectNodesByKey(data, 'videoRenderer'),
  ];

  for (const r of renderers) {
    const id = typeof r['videoId'] === 'string' ? r['videoId'].trim() : '';
    const rawTitle = readYtText(r['title']).trim();
    const duration = parseLengthText(readYtText(r['lengthText']));
    const channelTitle =
      readYtText(r['shortBylineText']) ||
      readYtText(r['ownerText']) ||
      readYtText(r['longBylineText']) ||
      'YouTube Music';
    const viewDigits = parseCompactViewText(readYtText(r['viewCountText']));
    const thumbObj = r['thumbnail'] as { thumbnails?: Array<{ url?: string }> } | undefined;
    const coverUrl = pickBestThumbnail(thumbObj?.thumbnails, id);

    pushCandidate({
      id,
      rawTitle,
      channelTitle,
      duration,
      viewCount: viewDigits,
      coverUrl,
    });
  }

  // Parse modern YouTube lockupViewModel items (used in playlists & feeds)
  const lockups = collectNodesByKey(data, 'lockupViewModel');
  for (const lv of lockups) {
    const id = typeof lv['contentId'] === 'string' ? lv['contentId'].trim() : '';
    if (!isValidYoutubeVideoId(id)) continue;

    const meta = (lv['metadata'] as Record<string, unknown> | undefined)?.[
      'lockupMetadataViewModel'
    ] as Record<string, unknown> | undefined;
    const rawTitle = String(
      (meta?.['title'] as { content?: string } | undefined)?.content || ''
    ).trim();
    if (!rawTitle) continue;

    const rows =
      (
        (meta?.['metadata'] as Record<string, unknown> | undefined)?.[
          'contentMetadataViewModel'
        ] as { metadataRows?: Array<{ metadataParts?: Array<{ text?: { content?: string } }> }> } | undefined
      )?.metadataRows || [];

    const channelTitle = String(
      rows[0]?.metadataParts?.[0]?.text?.content || 'YouTube Music'
    ).trim();
    const viewText = String(
      rows[1]?.metadataParts?.[0]?.text?.content || ''
    ).trim();
    const viewDigits = parseCompactViewText(viewText);

    const thumbVm = (lv['contentImage'] as Record<string, unknown> | undefined)?.[
      'thumbnailViewModel'
    ] as Record<string, unknown> | undefined;
    const sources =
      (thumbVm?.['image'] as { sources?: Array<{ url?: string }> } | undefined)
        ?.sources || [];
    const overlays =
      (thumbVm?.['overlays'] as Array<Record<string, unknown>> | undefined) || [];
    let durationText = '';
    for (const ov of overlays) {
      const badges =
        (
          ov['thumbnailBottomOverlayViewModel'] as {
            badges?: Array<{ thumbnailBadgeViewModel?: { text?: string } }>;
          } | undefined
        )?.badges || [];
      for (const b of badges) {
        const txt = b?.thumbnailBadgeViewModel?.text || '';
        if (/^\d{1,2}:\d{2}/.test(txt)) {
          durationText = txt;
          break;
        }
      }
      if (durationText) break;
    }

    pushCandidate({
      id,
      rawTitle,
      channelTitle,
      duration: parseLengthText(durationText),
      viewCount: viewDigits,
      coverUrl: pickBestThumbnail(sources, id),
    });
  }

  return out;
}

function dedupeAndRankTracks(
  items: YouTubeTrackItem[],
  preserveOrder = false
): YouTubeTrackItem[] {
  const seenIds = new Set<string>();
  const seenSongKeys = new Set<string>();
  const filtered: YouTubeTrackItem[] = [];

  const sorted = preserveOrder
    ? items
    : [...items].sort((a, b) => b.rank - a.rank);

  for (const t of sorted) {
    if (seenIds.has(t.id)) continue;
    const songKey = `${t.artist.toLowerCase()}::${t.title.toLowerCase()}`
      .replace(/[^a-z0-9:]/g, '')
      .trim();
    if (songKey.length > 4 && seenSongKeys.has(songKey)) continue;
    seenIds.add(t.id);
    seenSongKeys.add(songKey);
    filtered.push(t);
  }

  return filtered;
}

export async function fetchYouTubePlaylistTracks(
  playlistId: string,
  limit = 35
): Promise<YouTubeTrackItem[]> {
  if (!isValidYoutubePlaylistId(playlistId)) {
    throw new Error('ID de playlist do YouTube inválido.');
  }
  const cacheKey = `${playlistId}:${limit}`;
  const cached = playlistCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.tracks;
  }

  const apiKey = getYoutubeApiKey();
  let tracks: YouTubeTrackItem[] = [];

  if (apiKey) {
    try {
      const plItems = await fetchYoutubeApiJson<{
        items?: Array<{ contentDetails?: { videoId?: string } }>;
      }>('/playlistItems', {
        part: 'contentDetails',
        playlistId,
        maxResults: Math.min(50, Math.max(10, limit + 10)),
      });
      const videoIds = (plItems.items || [])
        .map((it) => it.contentDetails?.videoId || '')
        .filter(isValidYoutubeVideoId);
      const rawTracks = await fetchVideosByIdsApi(videoIds);
      tracks = dedupeAndRankTracks(rawTracks, true).slice(0, limit);
    } catch (err) {
      console.warn(
        '[YouTube] API playlist fallback to public parse:',
        err instanceof Error ? err.message : 'error'
      );
    }
  }

  if (tracks.length === 0) {
    const data = await fetchYtInitialData(
      `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`
    );
    if (data) {
      tracks = dedupeAndRankTracks(extractTracksFromYtInitialData(data), true).slice(
        0,
        limit
      );
    }
  }

  setBoundedCache(
    playlistCache,
    cacheKey,
    {
      tracks,
      expiresAt: Date.now() + CACHE_TTL_MS,
    },
    MAX_PLAYLIST_CACHE
  );
  return tracks;
}

export async function fetchYouTubeTrackById(
  videoId: string
): Promise<YouTubeTrackItem | null> {
  if (!isValidYoutubeVideoId(videoId)) return null;
  const cached = trackCache.get(videoId);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.track;
  }

  if (getYoutubeApiKey()) {
    try {
      const items = await fetchVideosByIdsApi([videoId]);
      if (items[0]) return items[0];
    } catch {
      // fall through to public oEmbed fallback
    }
  }

  try {
    const oembed = (await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(
        `https://www.youtube.com/watch?v=${videoId}`
      )}&format=json`,
      { signal: AbortSignal.timeout(5000) }
    ).then((r) => (r.ok ? r.json() : null))) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    } | null;

    if (!oembed?.title) return null;
    const { title, artist } = cleanYoutubeMusicMeta(
      oembed.title,
      oembed.author_name || 'YouTube Music'
    );
    const item: YouTubeTrackItem = {
      id: videoId,
      title,
      artist,
      album: cleanChannelArtist(oembed.author_name || 'YouTube Music'),
      channelTitle: oembed.author_name || 'YouTube Music',
      duration: 0,
      viewCount: 0,
      likeCount: 0,
      rank: 100,
      coverUrl:
        oembed.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      streamUrl: `/api/youtube/tracks/${encodeURIComponent(videoId)}/stream`,
      link: `https://www.youtube.com/watch?v=${videoId}`,
    };
    setBoundedCache(
      trackCache,
      videoId,
      { track: item, expiresAt: Date.now() + TRACK_CACHE_TTL_MS },
      MAX_TRACK_CACHE
    );
    return item;
  } catch {
    return null;
  }
}

export async function fetchExploreYouTubeCatalog(params: {
  query?: string;
  genreId?: string;
  limit?: number;
}): Promise<YouTubeExploreResult> {
  const query = (params.query || '').trim();
  const genreId =
    params.genreId && GENRE_QUERIES[params.genreId] ? params.genreId : 'all';
  const limit = Math.min(40, Math.max(8, Number(params.limit || 24)));
  const apiKey = getYoutubeApiKey();

  const cacheKey = `${query.toLowerCase()}::${genreId}::${limit}::${Boolean(apiKey)}`;
  const cached = exploreCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data;
  }

  let tracks: YouTubeTrackItem[] = [];
  let playlists: YouTubePlaylistItem[] = CURATED_MUSIC_PLAYLISTS;
  let albums: YouTubeAlbumItem[] = CURATED_MUSIC_ALBUMS;

  const genreSpec = GENRE_QUERIES[genreId] || GENRE_QUERIES.all;

  if (query) {
    if (apiKey) {
      try {
        const [videoSearchRes, playlistSearchRes] = await Promise.allSettled([
          fetchYoutubeApiJson<{
            items?: Array<{ id?: { videoId?: string } }>;
          }>('/search', {
            part: 'snippet',
            type: 'video',
            videoCategoryId: '10',
            maxResults: Math.min(35, limit + 10),
            q: `${query} music`,
          }),
          fetchYoutubeApiJson<{
            items?: Array<{
              id?: { playlistId?: string };
              snippet?: {
                title?: string;
                channelTitle?: string;
                publishedAt?: string;
                thumbnails?: Record<string, { url?: string }>;
              };
            }>;
          }>('/search', {
            part: 'snippet',
            type: 'playlist',
            maxResults: 10,
            q: `${query} album playlist music`,
          }),
        ]);

        if (videoSearchRes.status === 'fulfilled') {
          const videoIds = (videoSearchRes.value.items || [])
            .map((it) => it.id?.videoId || '')
            .filter(isValidYoutubeVideoId);
          const detailed = await fetchVideosByIdsApi(videoIds, query);
          tracks = dedupeAndRankTracks(detailed, false).slice(0, limit);
        }

        if (playlistSearchRes.status === 'fulfilled') {
          const rawPlaylists = playlistSearchRes.value.items || [];
          const mappedPlaylists: YouTubePlaylistItem[] = [];
          const mappedAlbums: YouTubeAlbumItem[] = [];
          for (const pl of rawPlaylists) {
            const pid = pl.id?.playlistId || '';
            const title = (pl.snippet?.title || '').trim();
            if (!isValidYoutubePlaylistId(pid) || !title) continue;
            const creator = cleanChannelArtist(
              pl.snippet?.channelTitle || 'YouTube Music'
            );
            const coverUrl =
              pl.snippet?.thumbnails?.high?.url ||
              pl.snippet?.thumbnails?.medium?.url ||
              '';
            if (!coverUrl) continue;
            if (/album|álbum|discography|completo/i.test(title) || pid.startsWith('OLAK')) {
              mappedAlbums.push({
                id: pid,
                title,
                artist: creator,
                coverUrl,
                trackCount: 0,
                releaseDate: (pl.snippet?.publishedAt || '').slice(0, 4),
                link: `https://www.youtube.com/playlist?list=${pid}`,
              });
            } else {
              mappedPlaylists.push({
                id: pid,
                title,
                creatorName: creator,
                trackCount: 0,
                coverUrl,
                link: `https://www.youtube.com/playlist?list=${pid}`,
              });
            }
          }
          if (mappedPlaylists.length > 0) playlists = mappedPlaylists;
          if (mappedAlbums.length > 0) albums = mappedAlbums;
        }
      } catch (err) {
        console.warn(
          '[YouTube] API search fallback:',
          err instanceof Error ? err.message : 'error'
        );
      }
    }

    if (tracks.length === 0) {
      const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
        `${query} musica`
      )}&sp=EgIQAQ%3D%3D`;
      const data = await fetchYtInitialData(searchUrl).catch(() => null);
      if (data) {
        tracks = dedupeAndRankTracks(
          extractTracksFromYtInitialData(data, query),
          false
        ).slice(0, limit);
      }
    }
  } else {
    // Popular / Best Music mode
    if (apiKey) {
      try {
        if (genreId === 'all' || genreId === 'br') {
          const [popularBr, popularUs] = await Promise.allSettled([
            fetchYoutubeApiJson<{ items?: RawYoutubeVideoResource[] }>('/videos', {
              part: 'snippet,contentDetails,statistics',
              chart: 'mostPopular',
              videoCategoryId: '10',
              regionCode: 'BR',
              maxResults: 30,
            }),
            genreId === 'all'
              ? fetchYoutubeApiJson<{ items?: RawYoutubeVideoResource[] }>('/videos', {
                  part: 'snippet,contentDetails,statistics',
                  chart: 'mostPopular',
                  videoCategoryId: '10',
                  regionCode: 'US',
                  maxResults: 20,
                })
              : Promise.resolve({ items: [] }),
          ]);

          const collected: YouTubeTrackItem[] = [];
          if (popularBr.status === 'fulfilled') {
            for (const item of popularBr.value.items || []) {
              const norm = normalizeYoutubeVideoResource(item);
              if (norm) {
                collected.push(norm);
                trackCache.set(norm.id, {
                  track: norm,
                  expiresAt: Date.now() + TRACK_CACHE_TTL_MS,
                });
              }
            }
          }
          if (popularUs.status === 'fulfilled') {
            for (const item of popularUs.value.items || []) {
              const norm = normalizeYoutubeVideoResource(item);
              if (norm) {
                collected.push(norm);
                trackCache.set(norm.id, {
                  track: norm,
                  expiresAt: Date.now() + TRACK_CACHE_TTL_MS,
                });
              }
            }
          }
          tracks = dedupeAndRankTracks(collected, false).slice(0, limit);
        } else {
          const searchRes = await fetchYoutubeApiJson<{
            items?: Array<{ id?: { videoId?: string } }>;
          }>('/search', {
            part: 'snippet',
            type: 'video',
            videoCategoryId: '10',
            order: 'viewCount',
            regionCode: genreSpec.regionCode,
            maxResults: Math.min(35, limit + 10),
            q: genreSpec.searchQuery,
          });
          const videoIds = (searchRes.items || [])
            .map((it) => it.id?.videoId || '')
            .filter(isValidYoutubeVideoId);
          const detailed = await fetchVideosByIdsApi(videoIds);
          tracks = dedupeAndRankTracks(detailed, false).slice(0, limit);
        }
      } catch (err) {
        console.warn(
          '[YouTube] API charts fallback:',
          err instanceof Error ? err.message : 'error'
        );
      }
    }

    if (tracks.length === 0) {
      for (const pid of genreSpec.playlistSeedIds) {
        try {
          const plTracks = await fetchYouTubePlaylistTracks(pid, limit);
          if (plTracks.length > 0) {
            tracks = dedupeAndRankTracks([...tracks, ...plTracks], false).slice(
              0,
              limit
            );
          }
          if (tracks.length >= limit) break;
        } catch {
          // try next curated seed
        }
      }
    }
  }

  // Enrich album & playlist covers dynamically from top tracks when matching defaults
  if (tracks.length > 0 && !query) {
    playlists = CURATED_MUSIC_PLAYLISTS.map((pl, idx) => ({
      ...pl,
      coverUrl: tracks[idx % tracks.length]?.coverUrl || pl.coverUrl,
    }));
  }

  const result: YouTubeExploreResult = {
    tracks,
    playlists,
    albums,
    genres: YOUTUBE_GENRES,
    mode: query ? 'search' : 'charts',
    apiKeyConfigured: Boolean(apiKey),
  };

  setBoundedCache(
    exploreCache,
    cacheKey,
    {
      data: result,
      expiresAt: Date.now() + CACHE_TTL_MS,
    },
    MAX_EXPLORE_CACHE
  );

  return result;
}

export async function resolveYouTubeByInput(
  rawInput: string
): Promise<YouTubeResolvedResult> {
  const input = rawInput.trim();
  if (!input) {
    throw new Error('Informe um link do YouTube, playlist, vídeo ou nome de artista.');
  }

  let videoId = '';
  let playlistId = '';

  if (isValidYoutubeVideoId(input)) {
    videoId = input;
  } else if (/^(?:PL|OLAK|RD|UU)[a-zA-Z0-9_-]{8,}$/.test(input)) {
    playlistId = input;
  } else if (
    /^https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)\//i.test(input)
  ) {
    try {
      const parsed = new URL(input);
      if (parsed.hostname.includes('youtu.be')) {
        const seg = parsed.pathname.split('/').filter(Boolean)[0] || '';
        if (isValidYoutubeVideoId(seg)) videoId = seg;
      } else {
        const vParam = parsed.searchParams.get('v') || '';
        const listParam = parsed.searchParams.get('list') || '';
        if (isValidYoutubeVideoId(vParam)) videoId = vParam;
        if (isValidYoutubePlaylistId(listParam)) playlistId = listParam;
        if (!videoId && parsed.pathname.startsWith('/shorts/')) {
          const seg = parsed.pathname.split('/')[2] || '';
          if (isValidYoutubeVideoId(seg)) videoId = seg;
        }
      }
    } catch {
      // treat as search term below
    }
  }

  if (playlistId && !videoId) {
    const tracks = await fetchYouTubePlaylistTracks(playlistId, 40);
    if (tracks.length === 0) {
      throw new Error('Nenhuma música válida encontrada nesta playlist do YouTube.');
    }
    return {
      kind: 'playlist',
      title: 'Playlist do YouTube',
      subtitle: `${tracks.length} faixas selecionadas`,
      coverUrl: tracks[0]?.coverUrl || '',
      tracks,
      playlists: [],
      albums: [],
    };
  }

  if (videoId) {
    const single = await fetchYouTubeTrackById(videoId);
    if (!single) {
      throw new Error('Não foi possível localizar essa música no YouTube.');
    }
    return {
      kind: 'track',
      title: single.title,
      subtitle: single.artist,
      coverUrl: single.coverUrl,
      tracks: [single],
      playlists: [],
      albums: [],
    };
  }

  // Fallback: channel @handle or search query
  const cleanSearch = input.replace(/^https?:\/\/[^\s/]+/i, '').replace(/^\/+@?/, '').trim() || input;
  const searchCatalog = await fetchExploreYouTubeCatalog({
    query: cleanSearch,
    limit: 25,
  });

  if (searchCatalog.tracks.length === 0) {
    throw new Error('Nenhuma música encontrada no YouTube para esse link ou busca.');
  }

  return {
    kind: 'search',
    title: cleanSearch,
    subtitle: `${searchCatalog.tracks.length} melhores músicas encontradas`,
    coverUrl: searchCatalog.tracks[0]?.coverUrl || '',
    tracks: searchCatalog.tracks,
    playlists: searchCatalog.playlists,
    albums: searchCatalog.albums,
  };
}
