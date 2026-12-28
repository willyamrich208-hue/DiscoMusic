import type { GoogleGenAI } from '@google/genai';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

export type LyricsSourceId =
  | 'deezer'
  | 'audius'
  | 'lrclib'
  | 'google_search'
  | 'url_context'
  | 'gemini_transcription';

export type LyricsSourceCheckStatus =
  | 'found_synced'
  | 'found_plain'
  | 'metadata_only'
  | 'sources_found'
  | 'not_found'
  | 'rejected_mismatch'
  | 'restricted_license'
  | 'skipped'
  | 'error';

export interface LyricsSourceCheck {
  source: LyricsSourceId;
  status: LyricsSourceCheckStatus;
  detail: string;
  matchedTitle?: string;
  matchedArtist?: string;
  url?: string;
  hasSyncedTimestamps?: boolean;
  confidence?: number;
}

export interface LyricsGroundedSource {
  url: string;
  title?: string;
  domain: string;
  authorizedForText: boolean;
  note: string;
}

export interface LyricsValidationSummary {
  titleMatch: boolean;
  artistMatch: boolean;
  versionMatch: boolean;
  durationCompatible: boolean | null;
  officialStatus: 'confirmed' | 'unconfirmed';
  licenseStatus:
    | 'public_database_lrclib'
    | 'open_authorized'
    | 'user_provided'
    | 'reference_only'
    | 'ai_transcription'
    | 'none';
  reason: string;
}

export interface LyricsResearchReport {
  trackKey: string;
  queryTitle: string;
  queryArtist: string;
  detectedVersion: string;
  phase: 'researching' | 'found' | 'fallback_transcription' | 'not_found' | 'cancelled';
  chosenSource?: LyricsSourceId;
  hasSyncedLyrics: boolean;
  checkedAt: number;
  fromCache?: boolean;
  checks: LyricsSourceCheck[];
  groundedSources: LyricsGroundedSource[];
  validation: LyricsValidationSummary;
}

export interface ResearchLyricsInput {
  trackId: string;
  title: string;
  artist: string;
  album?: string;
  duration?: number;
  existingLyrics?: string;
  ai: GoogleGenAI | null;
  getAvailableModels: () => string[];
  onModelQuotaError: (model: string, errMsg: string) => void;
  isQuotaError: (errMsg: string) => boolean;
  signal?: AbortSignal;
  forceRefresh?: boolean;
}

export interface ResearchLyricsResult {
  lyricsLrc?: string;
  synced: boolean;
  usedSource?: 'lrclib' | 'url_context';
  report: LyricsResearchReport;
}

interface CacheEntry {
  expiresAt: number;
  lyricsLrc?: string;
  synced: boolean;
  usedSource?: 'lrclib' | 'url_context';
  report: LyricsResearchReport;
}

const FOUND_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MISS_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 400;

const AUTHORIZED_LYRIC_DOMAINS = new Set([
  'lrclib.net',
  'musicbrainz.org',
  'en.wikisource.org',
  'pt.wikisource.org',
  'wikisource.org',
]);

const RESTRICTED_LYRIC_DOMAINS = [
  'genius.com',
  'azlyrics.com',
  'letras.mus.br',
  'vagalume.com.br',
  'musixmatch.com',
  'songlyrics.com',
  'metrolyrics.com',
  'lyrics.com',
  'lyricsfreak.com',
  'darklyrics.com',
  'elyrics.net',
  'paroles.net',
  'cifraclub.com.br',
];

let cacheFilePath = '';
const memoryCache = new Map<string, CacheEntry>();
let cacheLoaded = false;

export function configureLyricsResearchCache(storageRoot: string): void {
  cacheFilePath = path.resolve(storageRoot, 'lyrics_cache.json');
  loadCacheFromDisk();
}

function loadCacheFromDisk(): void {
  if (cacheLoaded || !cacheFilePath) return;
  cacheLoaded = true;
  try {
    if (!fs.existsSync(cacheFilePath)) return;
    const raw = fs.readFileSync(cacheFilePath, 'utf-8');
    const parsed = JSON.parse(raw) as Record<string, CacheEntry>;
    const now = Date.now();
    for (const [k, v] of Object.entries(parsed)) {
      if (v && typeof v.expiresAt === 'number' && v.expiresAt > now && v.report) {
        memoryCache.set(k, v);
      }
    }
  } catch {
    // ignore corrupt cache file
  }
}

function saveCacheToDisk(): void {
  if (!cacheFilePath) return;
  try {
    const now = Date.now();
    const trimmed = Array.from(memoryCache.entries())
      .filter(([, v]) => v.expiresAt > now)
      .slice(-MAX_CACHE_ENTRIES);
    memoryCache.clear();
    const obj: Record<string, CacheEntry> = {};
    for (const [k, v] of trimmed) {
      memoryCache.set(k, v);
      obj[k] = v;
    }
    const tmp = `${cacheFilePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(obj), 'utf-8');
    fs.renameSync(tmp, cacheFilePath);
  } catch {
    // ignore disk cache write errors
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const err = new Error('Pesquisa de letra cancelada.');
    err.name = 'AbortError';
    throw err;
  }
}

function isAbortError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.name === 'AbortError' || /aborted|cancelada/i.test(err.message))
  );
}

async function raceWithAbortAndTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<T> {
  throwIfAborted(signal);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Timeout após ${Math.round(timeoutMs / 1000)}s`));
        }, timeoutMs);
        if (signal) {
          onAbort = () => {
            const err = new Error('Pesquisa de letra cancelada.');
            err.name = 'AbortError';
            reject(err);
          };
          signal.addEventListener('abort', onAbort, { once: true });
        }
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
    if (signal && onAbort) signal.removeEventListener('abort', onAbort);
  }
}

function normalizeText(value: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanTrackTitleForSearch(rawTitle: string): {
  cleanTitle: string;
  detectedVersion: string;
} {
  let text = (rawTitle || '').trim();

  // Extract meaningful musical version markers before stripping noise
  const versionTags: string[] = [];
  const versionPatterns: Array<[RegExp, string]> = [
    [/\b(speed\s*up|sped\s*up)\b/i, 'speed up'],
    [/\b(slowed(?:\s*(?:\+|and|&)\s*reverb)?)\b/i, 'slowed'],
    [/\b(nightcore)\b/i, 'nightcore'],
    [/\b(remix|rmx)\b/i, 'remix'],
    [/\b(ac[úu]stico|acoustic)\b/i, 'acoustic'],
    [/\b(ao\s*vivo|live)\b/i, 'live'],
    [/\b(instrumental|karaoke)\b/i, 'instrumental'],
    [/\b(radio\s*edit)\b/i, 'radio edit'],
    [/\b(extended(?:\s*mix)?)\b/i, 'extended'],
    [/\b(a\s*capp?ella)\b/i, 'acapella'],
    [/\b(cover)\b/i, 'cover'],
    [/\b(unplugged)\b/i, 'unplugged'],
  ];

  for (const [re, label] of versionPatterns) {
    if (re.test(text)) versionTags.push(label);
  }

  // Strip download/file/YouTube packaging noise
  text = text
    .replace(/\b(m4a|mp3|flac|wav|ogg|opus|aac|webm)\b/gi, ' ')
    .replace(/\b\d{2,4}\s*kbps\b/gi, ' ')
    .replace(
      /[\[(]\s*(official\s*(music\s*)?(video|audio|visualizer|lyric\s*video)|clipe\s*oficial|[áa]udio\s*oficial|video\s*oficial|letra|lyrics?|hd|4k|hq|explicit|clean)\s*[\])]/gi,
      ' '
    )
    .replace(/\b(official\s*(music\s*)?(video|audio|visualizer)|clipe\s*oficial|[áa]udio\s*oficial)\b/gi, ' ')
    .replace(/\b(ft\.?|feat\.?|featuring)\s+[^([\]{}–-]+/gi, ' ')
    .replace(/[([][^)\]]*(speed\s*up|sped\s*up|slowed|remix|acoustic|ac[úu]stico|ao\s*vivo|live|lyrics?|letra|official)[^)\]]*[)\]]/gi, ' ')
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Handle "Artist - Title" accidentally packed in title
  const cleanTitle = text.replace(/^[-–—\s]+|[-–—\s]+$/g, '').trim() || rawTitle.trim();
  const detectedVersion = versionTags.length > 0 ? versionTags.join(', ') : 'original';

  return { cleanTitle, detectedVersion };
}

function cleanPrimaryArtist(rawArtist: string): string {
  return (rawArtist || '')
    .split(/\s*(?:,|&|;|\/|\bfeat\.?\b|\bft\.?\b|\bx\b)\s*/i)[0]
    .replace(/\s*-\s*topic$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenOverlapScore(a: string, b: string): number {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) {
    const minLen = Math.min(na.length, nb.length);
    const maxLen = Math.max(na.length, nb.length);
    return Math.min(0.96, 0.7 + 0.28 * (minLen / maxLen));
  }

  const tokensA = new Set(na.split(' ').filter((t) => t.length > 1));
  const tokensB = new Set(nb.split(' ').filter((t) => t.length > 1));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let common = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) common += 1;
  }
  const union = new Set([...tokensA, ...tokensB]).size;
  return union > 0 ? common / union : 0;
}

function detectVersionTagsInString(value: string): Set<string> {
  const tags = new Set<string>();
  const norm = normalizeText(value);
  if (/speed up|sped up/.test(norm)) tags.add('speed up');
  if (/slowed/.test(norm)) tags.add('slowed');
  if (/remix|rmx/.test(norm)) tags.add('remix');
  if (/acoustic|acustico/.test(norm)) tags.add('acoustic');
  if (/\blive\b|ao vivo/.test(norm)) tags.add('live');
  if (/instrumental|karaoke/.test(norm)) tags.add('instrumental');
  if (/nightcore/.test(norm)) tags.add('nightcore');
  if (/cover/.test(norm)) tags.add('cover');
  return tags;
}

function isVersionCompatible(
  queryTitleRaw: string,
  candidateTitleRaw: string,
  queryVersion: string
): boolean {
  const qTags = detectVersionTagsInString(
    `${queryTitleRaw} ${queryVersion === 'original' ? '' : queryVersion}`
  );
  const cTags = detectVersionTagsInString(candidateTitleRaw);

  // If user audio is specifically sped up / slowed / nightcore, those change duration/pitch
  // — base lyrics can still match textually, though duration won't match identically.
  const incompatibleIfOneOnly = ['remix', 'live', 'acoustic', 'instrumental', 'cover'];
  for (const tag of incompatibleIfOneOnly) {
    if (qTags.has(tag) !== cTags.has(tag)) {
      return false;
    }
  }
  return true;
}

function buildCacheKey(title: string, artist: string, version: string, duration?: number): string {
  const durBucket =
    typeof duration === 'number' && Number.isFinite(duration) && duration > 0
      ? Math.round(duration / 5) * 5
      : 0;
  return `${normalizeText(artist)}::${normalizeText(title)}::${normalizeText(version)}::${durBucket}`;
}

function hasSyncedLrcTimestamps(lrc?: string): boolean {
  return typeof lrc === 'string' && /\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]/.test(lrc);
}

function getSafeDomain(urlStr: string): string {
  try {
    return new URL(urlStr).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function isRestrictedDomain(domain: string): boolean {
  return RESTRICTED_LYRIC_DOMAINS.some(
    (restricted) => domain === restricted || domain.endsWith(`.${restricted}`)
  );
}

function isAuthorizedPublicDomain(domain: string): boolean {
  return (
    AUTHORIZED_LYRIC_DOMAINS.has(domain) ||
    domain.endsWith('.wikisource.org')
  );
}

function isSafePublicHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local')) return false;
    if (net.isIP(host)) {
      if (
        host === '127.0.0.1' ||
        host === '::1' ||
        host.startsWith('10.') ||
        host.startsWith('192.168.') ||
        host.startsWith('169.254.') ||
        host.startsWith('172.')
      ) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

async function fetchJsonWithTimeout(
  url: string,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onParentAbort = () => controller.abort();
  signal?.addEventListener('abort', onParentAbort, { once: true });

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'MelodifyDownloader/1.0 (lyrics-research)',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onParentAbort);
  }
}

interface MetadataProbeResult {
  check: LyricsSourceCheck;
  canonicalTitle?: string;
  canonicalArtist?: string;
  canonicalDuration?: number;
}

/**
 * Step 1: Check Deezer public API strictly for real metadata and any actual lyrics field.
 * Never fabricates or assumes Deezer provides full lyrics.
 */
async function checkDeezerSource(
  title: string,
  artist: string,
  queryVersion: string,
  rawTitle: string,
  signal?: AbortSignal
): Promise<MetadataProbeResult> {
  throwIfAborted(signal);
  try {
    const q = encodeURIComponent(`${artist} ${title}`.trim());
    const data = (await fetchJsonWithTimeout(
      `https://api.deezer.com/search?q=${q}&limit=5`,
      5500,
      signal
    )) as { data?: Array<Record<string, unknown>> };

    const items = Array.isArray(data?.data) ? data.data : [];
    if (items.length === 0) {
      return {
        check: {
          source: 'deezer',
          status: 'not_found',
          detail: 'Nenhum registro correspondente encontrado na API pública do Deezer.',
        },
      };
    }

    let bestItem: Record<string, unknown> | null = null;
    let bestScore = 0;

    for (const item of items) {
      const candTitle = typeof item.title === 'string' ? item.title : '';
      const artistObj = item.artist as Record<string, unknown> | undefined;
      const candArtist = typeof artistObj?.name === 'string' ? artistObj.name : '';
      const tScore = tokenOverlapScore(title, candTitle);
      const aScore = artist ? tokenOverlapScore(artist, candArtist) : 0.7;
      const vOk = isVersionCompatible(rawTitle, candTitle, queryVersion);
      const score = tScore * 0.6 + aScore * 0.4 - (vOk ? 0 : 0.2);
      if (score > bestScore) {
        bestScore = score;
        bestItem = item;
      }
    }

    if (!bestItem || bestScore < 0.5) {
      return {
        check: {
          source: 'deezer',
          status: 'not_found',
          detail: 'Resultados do Deezer não corresponderam com segurança ao título e artista.',
        },
      };
    }

    const matchedTitle = typeof bestItem.title === 'string' ? bestItem.title : undefined;
    const matchedArtist =
      typeof (bestItem.artist as Record<string, unknown> | undefined)?.name === 'string'
        ? String((bestItem.artist as Record<string, unknown>).name)
        : undefined;
    const matchedDuration =
      typeof bestItem.duration === 'number' && bestItem.duration > 0
        ? bestItem.duration
        : undefined;
    const trackLink = typeof bestItem.link === 'string' ? bestItem.link : undefined;

    // Deezer public search API does not return full lyrics text; verify honestly.
    const hasRealLyrics =
      typeof bestItem.lyrics === 'string' && bestItem.lyrics.trim().length > 0;

    return {
      canonicalTitle: matchedTitle,
      canonicalArtist: matchedArtist,
      canonicalDuration: matchedDuration,
      check: {
        source: 'deezer',
        status: hasRealLyrics ? 'found_plain' : 'metadata_only',
        detail: hasRealLyrics
          ? 'Letra retornada diretamente pela API do Deezer.'
          : 'Faixa localizada na API pública do Deezer, porém a resposta não inclui letra completa.',
        matchedTitle,
        matchedArtist,
        url: trackLink,
        hasSyncedTimestamps: false,
        confidence: Number(Math.min(1, bestScore).toFixed(2)),
      },
    };
  } catch (err) {
    if (isAbortError(err)) throw err;
    return {
      check: {
        source: 'deezer',
        status: 'error',
        detail: `Consulta à API do Deezer indisponível (${err instanceof Error ? err.message : 'erro'}).`,
      },
    };
  }
}

/**
 * Step 2: Check Audius public API strictly for real metadata and any actual lyrics field.
 * Never fabricates or assumes Audius provides full lyrics.
 */
async function checkAudiusSource(
  title: string,
  artist: string,
  queryVersion: string,
  rawTitle: string,
  signal?: AbortSignal
): Promise<MetadataProbeResult> {
  throwIfAborted(signal);
  try {
    const q = encodeURIComponent(`${artist} ${title}`.trim());
    const data = (await fetchJsonWithTimeout(
      `https://api.audius.co/v1/tracks/search?query=${q}&app_name=MelodifyDownloader`,
      5500,
      signal
    )) as { data?: Array<Record<string, unknown>> };

    const items = Array.isArray(data?.data) ? data.data : [];
    if (items.length === 0) {
      return {
        check: {
          source: 'audius',
          status: 'not_found',
          detail: 'Nenhum registro correspondente encontrado na API pública do Audius.',
        },
      };
    }

    let bestItem: Record<string, unknown> | null = null;
    let bestScore = 0;

    for (const item of items) {
      const candTitle = typeof item.title === 'string' ? item.title : '';
      const userObj = item.user as Record<string, unknown> | undefined;
      const candArtist = typeof userObj?.name === 'string' ? userObj.name : '';
      const tScore = tokenOverlapScore(title, candTitle);
      const aScore = artist ? tokenOverlapScore(artist, candArtist) : 0.7;
      const vOk = isVersionCompatible(rawTitle, candTitle, queryVersion);
      const score = tScore * 0.6 + aScore * 0.4 - (vOk ? 0 : 0.2);
      if (score > bestScore) {
        bestScore = score;
        bestItem = item;
      }
    }

    if (!bestItem || bestScore < 0.5) {
      return {
        check: {
          source: 'audius',
          status: 'not_found',
          detail: 'Resultados do Audius não corresponderam com segurança ao título e artista.',
        },
      };
    }

    const matchedTitle = typeof bestItem.title === 'string' ? bestItem.title : undefined;
    const matchedArtist =
      typeof (bestItem.user as Record<string, unknown> | undefined)?.name === 'string'
        ? String((bestItem.user as Record<string, unknown>).name)
        : undefined;
    const permalink =
      typeof bestItem.permalink === 'string'
        ? `https://audius.co${bestItem.permalink}`
        : undefined;

    const hasRealLyrics =
      typeof bestItem.lyrics === 'string' && bestItem.lyrics.trim().length > 0;

    return {
      canonicalTitle: matchedTitle,
      canonicalArtist: matchedArtist,
      check: {
        source: 'audius',
        status: hasRealLyrics ? 'found_plain' : 'metadata_only',
        detail: hasRealLyrics
          ? 'Letra retornada diretamente pela API do Audius.'
          : 'Faixa localizada na API pública do Audius, porém a resposta não inclui letra completa.',
        matchedTitle,
        matchedArtist,
        url: permalink,
        hasSyncedTimestamps: false,
        confidence: Number(Math.min(1, bestScore).toFixed(2)),
      },
    };
  } catch (err) {
    if (isAbortError(err)) throw err;
    return {
      check: {
        source: 'audius',
        status: 'error',
        detail: `Consulta à API do Audius indisponível (${err instanceof Error ? err.message : 'erro'}).`,
      },
    };
  }
}

interface LrclibCandidate {
  id?: number;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

interface LrclibCheckResult {
  check: LyricsSourceCheck;
  lyricsLrc?: string;
  synced: boolean;
  titleMatch: boolean;
  artistMatch: boolean;
  versionMatch: boolean;
  durationCompatible: boolean | null;
}

/**
 * Step 3: Query LRCLIB for real synced (or plain) lyrics with strict validation.
 */
async function checkLrclibSource(
  title: string,
  artist: string,
  rawTitle: string,
  detectedVersion: string,
  trackDuration?: number,
  signal?: AbortSignal
): Promise<LrclibCheckResult> {
  throwIfAborted(signal);
  const candidates: LrclibCandidate[] = [];
  const isTimeAltered =
    detectedVersion.includes('speed up') ||
    detectedVersion.includes('slowed') ||
    detectedVersion.includes('nightcore');

  // 3a. Exact lookup
  if (title && artist) {
    try {
      const params = new URLSearchParams({
        track_name: title,
        artist_name: artist,
      });
      if (
        !isTimeAltered &&
        typeof trackDuration === 'number' &&
        Number.isFinite(trackDuration) &&
        trackDuration > 15
      ) {
        params.set('duration', String(Math.round(trackDuration)));
      }
      const exact = (await fetchJsonWithTimeout(
        `https://lrclib.net/api/get?${params.toString()}`,
        6500,
        signal
      )) as LrclibCandidate;
      if (exact && (exact.syncedLyrics || exact.plainLyrics)) {
        candidates.push(exact);
      }
    } catch (err) {
      if (isAbortError(err)) throw err;
      // 404 is expected when exact match does not exist; fall through to search
    }
  }

  // 3b. Search fallback (or additional candidates to compare versions)
  if (candidates.length === 0) {
    try {
      const q = encodeURIComponent(`${artist} ${title}`.trim());
      const searchData = (await fetchJsonWithTimeout(
        `https://lrclib.net/api/search?q=${q}`,
        6500,
        signal
      )) as LrclibCandidate[];
      if (Array.isArray(searchData)) {
        candidates.push(
          ...searchData.filter(
            (c) =>
              c &&
              !c.instrumental &&
              ((typeof c.syncedLyrics === 'string' && c.syncedLyrics.trim().length > 20) ||
                (typeof c.plainLyrics === 'string' && c.plainLyrics.trim().length > 20))
          )
        );
      }
    } catch (err) {
      if (isAbortError(err)) throw err;
      return {
        check: {
          source: 'lrclib',
          status: 'error',
          detail: `LRCLIB indisponível (${err instanceof Error ? err.message : 'erro'}).`,
        },
        synced: false,
        titleMatch: false,
        artistMatch: false,
        versionMatch: false,
        durationCompatible: null,
      };
    }
  }

  if (candidates.length === 0) {
    return {
      check: {
        source: 'lrclib',
        status: 'not_found',
        detail: 'Nenhuma letra encontrada no LRCLIB para esta faixa.',
      },
      synced: false,
      titleMatch: false,
      artistMatch: false,
      versionMatch: false,
      durationCompatible: null,
    };
  }

  let best: {
    cand: LrclibCandidate;
    score: number;
    tScore: number;
    aScore: number;
    vOk: boolean;
    durOk: boolean | null;
    isSynced: boolean;
  } | null = null;

  for (const cand of candidates) {
    const cTitle = cand.trackName || '';
    const cArtist = cand.artistName || '';
    const tScore = tokenOverlapScore(title, cTitle);
    const aScore = artist ? tokenOverlapScore(artist, cArtist) : 0.75;
    const vOk = isVersionCompatible(rawTitle, cTitle, detectedVersion);

    let durOk: boolean | null = null;
    if (
      typeof trackDuration === 'number' &&
      trackDuration > 15 &&
      typeof cand.duration === 'number' &&
      cand.duration > 15
    ) {
      const diff = Math.abs(trackDuration - cand.duration);
      durOk = isTimeAltered ? diff <= Math.max(45, cand.duration * 0.4) : diff <= 14;
    }

    const isSynced =
      typeof cand.syncedLyrics === 'string' &&
      hasSyncedLrcTimestamps(cand.syncedLyrics);

    let score = tScore * 0.52 + aScore * 0.36;
    if (vOk) score += 0.08;
    else score -= 0.35;
    if (durOk === true) score += 0.08;
    else if (durOk === false) score -= 0.25;
    if (isSynced) score += 0.06;

    if (!best || score > best.score) {
      best = { cand, score, tScore, aScore, vOk, durOk, isSynced };
    }
  }

  if (
    !best ||
    best.tScore < 0.62 ||
    best.aScore < 0.5 ||
    !best.vOk ||
    best.durOk === false
  ) {
    return {
      check: {
        source: 'lrclib',
        status: 'rejected_mismatch',
        detail:
          best && !best.vOk
            ? 'Resultado do LRCLIB descartado por ser de outra versão da música.'
            : best && best.durOk === false
              ? 'Resultado do LRCLIB descartado por incompatibilidade de duração com o áudio.'
              : 'Resultados do LRCLIB não atingiram correspondência segura de título e artista.',
        matchedTitle: best?.cand.trackName,
        matchedArtist: best?.cand.artistName,
        confidence: best ? Number(Math.max(0, Math.min(1, best.score)).toFixed(2)) : 0,
      },
      synced: false,
      titleMatch: Boolean(best && best.tScore >= 0.62),
      artistMatch: Boolean(best && best.aScore >= 0.5),
      versionMatch: Boolean(best && best.vOk),
      durationCompatible: best ? best.durOk : null,
    };
  }

  // Only return exact synced lyrics directly for time-aligned recordings.
  // For speed up / slowed / nightcore tracks, return plainLyrics so Gemini re-aligns timestamps to the altered audio!
  const chosenLrc =
    best.isSynced && !isTimeAltered && best.cand.syncedLyrics
      ? best.cand.syncedLyrics.trim()
      : (best.cand.plainLyrics || best.cand.syncedLyrics || '')
          .replace(/\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]\s*/g, '')
          .trim();

  const actuallySynced = hasSyncedLrcTimestamps(chosenLrc);
  const url = best.cand.id
    ? `https://lrclib.net/api/get/${best.cand.id}`
    : 'https://lrclib.net';

  return {
    lyricsLrc: chosenLrc || undefined,
    synced: actuallySynced,
    titleMatch: true,
    artistMatch: true,
    versionMatch: true,
    durationCompatible: best.durOk,
    check: {
      source: 'lrclib',
      status: actuallySynced ? 'found_synced' : 'found_plain',
      detail: actuallySynced
        ? 'Letra sincronizada validada encontrada no LRCLIB.'
        : isTimeAltered
          ? 'Letra correspondente encontrada no LRCLIB; será realinhada à velocidade deste áudio.'
          : 'Letra simples validada encontrada no LRCLIB; será sincronizada com o áudio.',
      matchedTitle: best.cand.trackName,
      matchedArtist: best.cand.artistName,
      url,
      hasSyncedTimestamps: actuallySynced,
      confidence: Number(Math.max(0, Math.min(1, best.score)).toFixed(2)),
    },
  };
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  if (!text) return null;
  const trimmed = text.trim();
  const candidates = [trimmed];
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) candidates.unshift(fenced[1].trim());
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }
  for (const c of candidates) {
    try {
      const parsed = JSON.parse(c);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // try next slice
    }
  }
  return null;
}

/**
 * Step 4: Gemini Google Search Grounding to find real public lyric sources and verify version/identity.
 */
async function runGeminiSearchGrounding(params: {
  ai: GoogleGenAI;
  title: string;
  artist: string;
  album?: string;
  detectedVersion: string;
  getAvailableModels: () => string[];
  onModelQuotaError: (model: string, errMsg: string) => void;
  isQuotaError: (errMsg: string) => boolean;
  signal?: AbortSignal;
}): Promise<{
  check: LyricsSourceCheck;
  groundedSources: LyricsGroundedSource[];
  matchedTitle?: string;
  matchedArtist?: string;
  versionConfirmed: boolean;
  hasSyncedMentioned: boolean;
  officialConfirmed: boolean;
  candidateUrlsForContext: string[];
}> {
  throwIfAborted(params.signal);
  const models = params.getAvailableModels();
  if (models.length === 0) {
    return {
      check: {
        source: 'google_search',
        status: 'skipped',
        detail: 'Modelos Gemini em pausa temporária de cota gratuita.',
      },
      groundedSources: [],
      versionConfirmed: false,
      hasSyncedMentioned: false,
      officialConfirmed: false,
      candidateUrlsForContext: [],
    };
  }

  const prompt = [
    `Research public, verified sources for the lyrics of this recording:`,
    `- Title: "${params.title}"`,
    `- Artist: "${params.artist}"`,
    params.album ? `- Album: "${params.album}"` : '',
    `- Version: "${params.detectedVersion}"`,
    ``,
    `Rules:`,
    `1. Use Google Search to locate real public pages mentioning this song's lyrics (prefer LRCLIB, MusicBrainz, Wikisource, official artist releases, or reputable public lyric indexes).`,
    `2. Do NOT fabricate URLs, sources, or full lyrics text.`,
    `3. Check whether the recording version (original, remix, live, acoustic, speed up, slowed) matches.`,
    `4. Do NOT label any source as "official" unless clearly backed by verified official artist/label publication.`,
    `5. Respond ONLY with a valid JSON object matching:`,
    `{"matchConfirmed":boolean,"matchedTitle":string,"matchedArtist":string,"versionMatches":boolean,"hasSyncedLrcSource":boolean,"officialSourceConfirmed":boolean,"summary":string}`,
  ]
    .filter(Boolean)
    .join('\n');

  let lastErr = '';
  for (const model of models) {
    throwIfAborted(params.signal);
    try {
      const interaction = await raceWithAbortAndTimeout(
        params.ai.interactions.create({
          model,
          input: prompt,
          tools: [{ type: 'google_search' }],
          store: false,
        }),
        12000,
        params.signal
      );

      const groundedByUrl = new Map<string, LyricsGroundedSource>();
      for (const step of interaction.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann.type === 'url_citation' && ann.url && isSafePublicHttpsUrl(ann.url)) {
                  const domain = getSafeDomain(ann.url);
                  if (!domain || groundedByUrl.has(ann.url)) continue;
                  const authorized = isAuthorizedPublicDomain(domain);
                  const restricted = isRestrictedDomain(domain);
                  groundedByUrl.set(ann.url, {
                    url: ann.url,
                    title: ann.title,
                    domain,
                    authorizedForText: authorized,
                    note: authorized
                      ? 'Fonte pública aberta compatível com consulta automatizada.'
                      : restricted
                        ? 'Referência encontrada (uso restrito por direitos autorais; texto não copiado).'
                        : 'Referência pública encontrada; requer verificação de autorização antes de exibir texto.',
                  });
                }
              }
            }
          }
        }
      }

      const groundedSources = Array.from(groundedByUrl.values()).slice(0, 8);
      const parsed = extractJsonObject(interaction.output_text || '');

      const matchedTitle =
        typeof parsed?.matchedTitle === 'string' && parsed.matchedTitle.trim()
          ? parsed.matchedTitle.trim()
          : undefined;
      const matchedArtist =
        typeof parsed?.matchedArtist === 'string' && parsed.matchedArtist.trim()
          ? parsed.matchedArtist.trim()
          : undefined;
      const versionConfirmed = parsed?.versionMatches === true;
      const hasSyncedMentioned = parsed?.hasSyncedLrcSource === true;
      const officialConfirmed =
        parsed?.officialSourceConfirmed === true &&
        groundedSources.some(
          (s) => s.authorizedForText || !isRestrictedDomain(s.domain)
        );
      const summary =
        typeof parsed?.summary === 'string' && parsed.summary.trim()
          ? parsed.summary.trim().slice(0, 260)
          : groundedSources.length > 0
            ? `${groundedSources.length} fonte(s) pública(s) encontrada(s) via Google Search.`
            : 'Nenhuma fonte pública conclusiva localizada via Google Search.';

      const candidateUrlsForContext = groundedSources
        .filter((s) => s.authorizedForText)
        .map((s) => s.url)
        .slice(0, 4);

      return {
        groundedSources,
        matchedTitle,
        matchedArtist,
        versionConfirmed,
        hasSyncedMentioned,
        officialConfirmed,
        candidateUrlsForContext,
        check: {
          source: 'google_search',
          status:
            groundedSources.length > 0 ? 'sources_found' : 'not_found',
          detail: summary,
          matchedTitle,
          matchedArtist,
          url: groundedSources[0]?.url,
          hasSyncedTimestamps: hasSyncedMentioned,
          confidence:
            parsed?.matchConfirmed === true && versionConfirmed
              ? 0.85
              : groundedSources.length > 0
                ? 0.55
                : 0.15,
        },
      };
    } catch (err) {
      if (isAbortError(err)) throw err;
      const msg = err instanceof Error ? err.message : String(err || 'erro');
      lastErr = msg;
      if (params.isQuotaError(msg)) {
        params.onModelQuotaError(model, msg);
        continue;
      }
      // If a model rejects google_search tool syntax, try next candidate
      continue;
    }
  }

  return {
    groundedSources: [],
    versionConfirmed: false,
    hasSyncedMentioned: false,
    officialConfirmed: false,
    candidateUrlsForContext: [],
    check: {
      source: 'google_search',
      status: 'error',
      detail: lastErr
        ? `Pesquisa Google Search indisponível no momento.`
        : 'Pesquisa Google Search não retornou resultados.',
    },
  };
}

/**
 * Step 5: Analyze accessible authorized public URLs via Gemini URL Context.
 * Never scrapes copyrighted commercial lyric sites.
 */
async function runGeminiUrlContextAnalysis(params: {
  ai: GoogleGenAI;
  urls: string[];
  title: string;
  artist: string;
  detectedVersion: string;
  getAvailableModels: () => string[];
  onModelQuotaError: (model: string, errMsg: string) => void;
  isQuotaError: (errMsg: string) => boolean;
  signal?: AbortSignal;
}): Promise<{
  check: LyricsSourceCheck;
  lyricsLrc?: string;
  synced: boolean;
}> {
  throwIfAborted(params.signal);
  const safeUrls = params.urls.filter((u) => {
    if (!isSafePublicHttpsUrl(u)) return false;
    return isAuthorizedPublicDomain(getSafeDomain(u));
  });

  if (safeUrls.length === 0) {
    return {
      synced: false,
      check: {
        source: 'url_context',
        status: 'skipped',
        detail:
          'Nenhuma URL pública aberta e autorizada disponível para extração automática de letra.',
      },
    };
  }

  const models = params.getAvailableModels();
  if (models.length === 0) {
    return {
      synced: false,
      check: {
        source: 'url_context',
        status: 'skipped',
        detail: 'Modelos Gemini em pausa temporária de cota gratuita.',
      },
    };
  }

  const prompt = [
    `Inspect these authorized public pages for the song "${params.title}" by "${params.artist}" (version: "${params.detectedVersion}"):`,
    ...safeUrls.map((u) => `- ${u}`),
    ``,
    `Verify that the page strictly matches the title, artist, and recording version.`,
    `Do NOT invent or complete missing lyrics. If the page genuinely provides the complete authorized lyrics text (or synced .lrc timestamps), return it verbatim.`,
    `Respond ONLY with valid JSON:`,
    `{"matchConfirmed":boolean,"hasSyncedTimestamps":boolean,"lyricsText":string,"note":string}`,
  ].join('\n');

  for (const model of models) {
    throwIfAborted(params.signal);
    try {
      const interaction = await raceWithAbortAndTimeout(
        params.ai.interactions.create({
          model,
          input: prompt,
          tools: [{ type: 'url_context' }],
          store: false,
        }),
        12000,
        params.signal
      );

      const parsed = extractJsonObject(interaction.output_text || '');
      const confirmed = parsed?.matchConfirmed === true;
      const text =
        typeof parsed?.lyricsText === 'string' ? parsed.lyricsText.trim() : '';
      const note =
        typeof parsed?.note === 'string' && parsed.note.trim()
          ? parsed.note.trim().slice(0, 220)
          : '';

      if (confirmed && text.length > 40) {
        const synced = hasSyncedLrcTimestamps(text);
        return {
          lyricsLrc: text,
          synced,
          check: {
            source: 'url_context',
            status: synced ? 'found_synced' : 'found_plain',
            detail: note || 'Letra validada a partir de página pública autorizada.',
            url: safeUrls[0],
            hasSyncedTimestamps: synced,
            confidence: 0.88,
          },
        };
      }

      return {
        synced: false,
        check: {
          source: 'url_context',
          status: 'not_found',
          detail:
            note ||
            'Páginas públicas analisadas não confirmaram letra completa utilizável.',
          url: safeUrls[0],
        },
      };
    } catch (err) {
      if (isAbortError(err)) throw err;
      const msg = err instanceof Error ? err.message : String(err || 'erro');
      if (params.isQuotaError(msg)) {
        params.onModelQuotaError(model, msg);
        continue;
      }
      continue;
    }
  }

  return {
    synced: false,
    check: {
      source: 'url_context',
      status: 'error',
      detail: 'Análise via URL Context indisponível no momento.',
    },
  };
}

/**
 * Full ordered lyrics investigation pipeline:
 * 1. Deezer API (real check — no assumptions)
 * 2. Audius API (real check — no assumptions)
 * 3. LRCLIB (synced/plain lyrics with strict validation)
 * 4. Gemini Google Search Grounding (real public source research)
 * 5. Gemini URL Context (only authorized open public URLs)
 *
 * Returns validated lyrics when available, or a transparent report telling the caller
 * to proceed with Gemini audio transcription/alignment as fallback.
 */
export async function investigateTrackLyrics(
  input: ResearchLyricsInput
): Promise<ResearchLyricsResult> {
  loadCacheFromDisk();
  throwIfAborted(input.signal);

  const { cleanTitle, detectedVersion } = cleanTrackTitleForSearch(input.title);
  const cleanArtist = cleanPrimaryArtist(input.artist);
  const trackKey = buildCacheKey(cleanTitle, cleanArtist, detectedVersion, input.duration);

  if (!input.forceRefresh && memoryCache.has(trackKey)) {
    const cached = memoryCache.get(trackKey)!;
    if (cached.expiresAt > Date.now()) {
      return {
        lyricsLrc: cached.lyricsLrc,
        synced: cached.synced,
        usedSource: cached.usedSource,
        report: {
          ...cached.report,
          fromCache: true,
        },
      };
    }
    memoryCache.delete(trackKey);
  }

  const checks: LyricsSourceCheck[] = [];
  let groundedSources: LyricsGroundedSource[] = [];

  // 1. Deezer API
  const deezerRes = await checkDeezerSource(
    cleanTitle,
    cleanArtist,
    detectedVersion,
    input.title,
    input.signal
  );
  checks.push(deezerRes.check);

  // 2. Audius API
  const audiusRes = await checkAudiusSource(
    cleanTitle,
    cleanArtist,
    detectedVersion,
    input.title,
    input.signal
  );
  checks.push(audiusRes.check);

  // Sharpen query with verified canonical metadata when available
  const queryTitle = deezerRes.canonicalTitle
    ? cleanTrackTitleForSearch(deezerRes.canonicalTitle).cleanTitle
    : cleanTitle;
  const queryArtist = deezerRes.canonicalArtist || cleanArtist;
  const queryDuration = input.duration || deezerRes.canonicalDuration;

  // 3. LRCLIB (primary authorized synced lyrics database)
  const lrclibRes = await checkLrclibSource(
    queryTitle,
    queryArtist,
    input.title,
    detectedVersion,
    queryDuration,
    input.signal
  );
  checks.push(lrclibRes.check);

  if (lrclibRes.lyricsLrc) {
    const report: LyricsResearchReport = {
      trackKey,
      queryTitle,
      queryArtist,
      detectedVersion,
      phase: lrclibRes.synced ? 'found' : 'fallback_transcription',
      chosenSource: 'lrclib',
      hasSyncedLyrics: lrclibRes.synced,
      checkedAt: Date.now(),
      checks,
      groundedSources: lrclibRes.check.url
        ? [
            {
              url: lrclibRes.check.url,
              title: `${lrclibRes.check.matchedTitle || queryTitle} — LRCLIB`,
              domain: 'lrclib.net',
              authorizedForText: true,
              note: 'Banco público de letras sincronizadas (.lrc).',
            },
          ]
        : [],
      validation: {
        titleMatch: lrclibRes.titleMatch,
        artistMatch: lrclibRes.artistMatch,
        versionMatch: lrclibRes.versionMatch,
        durationCompatible: lrclibRes.durationCompatible,
        officialStatus: 'unconfirmed',
        licenseStatus: 'public_database_lrclib',
        reason: lrclibRes.synced
          ? 'Correspondência de título, artista, versão e duração validada no LRCLIB com tempos sincronizados.'
          : 'Letra validada no LRCLIB; encaminhada para alinhamento temporal com a voz.',
      },
    };

    const result: ResearchLyricsResult = {
      lyricsLrc: lrclibRes.lyricsLrc,
      synced: lrclibRes.synced,
      usedSource: 'lrclib',
      report,
    };

    memoryCache.set(trackKey, {
      expiresAt: Date.now() + FOUND_CACHE_TTL_MS,
      lyricsLrc: result.lyricsLrc,
      synced: result.synced,
      usedSource: result.usedSource,
      report,
    });
    saveCacheToDisk();
    return result;
  }

  // 4. Gemini Google Search Grounding
  let searchOfficialConfirmed = false;
  let searchVersionConfirmed = false;
  let candidateUrlsForContext: string[] = [];

  if (input.ai) {
    const searchRes = await runGeminiSearchGrounding({
      ai: input.ai,
      title: queryTitle,
      artist: queryArtist,
      album: input.album,
      detectedVersion,
      getAvailableModels: input.getAvailableModels,
      onModelQuotaError: input.onModelQuotaError,
      isQuotaError: input.isQuotaError,
      signal: input.signal,
    });
    checks.push(searchRes.check);
    groundedSources = searchRes.groundedSources;
    searchOfficialConfirmed = searchRes.officialConfirmed;
    searchVersionConfirmed = searchRes.versionConfirmed;
    candidateUrlsForContext = searchRes.candidateUrlsForContext;
  } else {
    checks.push({
      source: 'google_search',
      status: 'skipped',
      detail: 'Cliente Gemini não configurado para Google Search Grounding.',
    });
  }

  // 5. Gemini URL Context (strictly on authorized open public URLs)
  if (input.ai && candidateUrlsForContext.length > 0) {
    const urlRes = await runGeminiUrlContextAnalysis({
      ai: input.ai,
      urls: candidateUrlsForContext,
      title: queryTitle,
      artist: queryArtist,
      detectedVersion,
      getAvailableModels: input.getAvailableModels,
      onModelQuotaError: input.onModelQuotaError,
      isQuotaError: input.isQuotaError,
      signal: input.signal,
    });
    checks.push(urlRes.check);

    if (urlRes.lyricsLrc) {
      const report: LyricsResearchReport = {
        trackKey,
        queryTitle,
        queryArtist,
        detectedVersion,
        phase: urlRes.synced ? 'found' : 'fallback_transcription',
        chosenSource: 'url_context',
        hasSyncedLyrics: urlRes.synced,
        checkedAt: Date.now(),
        checks,
        groundedSources,
        validation: {
          titleMatch: true,
          artistMatch: true,
          versionMatch: searchVersionConfirmed,
          durationCompatible: null,
          officialStatus: searchOfficialConfirmed ? 'confirmed' : 'unconfirmed',
          licenseStatus: 'open_authorized',
          reason:
            'Correspondência validada em página pública aberta e autorizada via URL Context.',
        },
      };

      const result: ResearchLyricsResult = {
        lyricsLrc: urlRes.lyricsLrc,
        synced: urlRes.synced,
        usedSource: 'url_context',
        report,
      };

      memoryCache.set(trackKey, {
        expiresAt: Date.now() + FOUND_CACHE_TTL_MS,
        lyricsLrc: result.lyricsLrc,
        synced: result.synced,
        usedSource: result.usedSource,
        report,
      });
      saveCacheToDisk();
      return result;
    }
  } else {
    checks.push({
      source: 'url_context',
      status: groundedSources.length > 0 ? 'restricted_license' : 'skipped',
      detail:
        groundedSources.length > 0
          ? 'As referências públicas encontradas têm direitos autorais restritos; usadas apenas como fonte de referência, sem copiar texto.'
          : 'Nenhuma URL compatível encontrada para análise via URL Context.',
    });
  }

  // Fallback report — caller proceeds with Gemini audio transcription
  const report: LyricsResearchReport = {
    trackKey,
    queryTitle,
    queryArtist,
    detectedVersion,
    phase: 'fallback_transcription',
    chosenSource: 'gemini_transcription',
    hasSyncedLyrics: false,
    checkedAt: Date.now(),
    checks,
    groundedSources,
    validation: {
      titleMatch: false,
      artistMatch: false,
      versionMatch: false,
      durationCompatible: null,
      officialStatus: 'unconfirmed',
      licenseStatus: groundedSources.length > 0 ? 'reference_only' : 'none',
      reason:
        groundedSources.length > 0
          ? 'Fontes externas encontradas são apenas referência ou não puderam ser copiadas legalmente; seguindo para transcrição sincronizada do áudio.'
          : 'Nenhuma letra autorizada encontrada nas fontes pesquisadas; seguindo para transcrição sincronizada do áudio.',
    },
  };

  const result: ResearchLyricsResult = {
    synced: false,
    report,
  };

  memoryCache.set(trackKey, {
    expiresAt: Date.now() + MISS_CACHE_TTL_MS,
    synced: false,
    report,
  });
  saveCacheToDisk();

  return result;
}
