import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const ALTERED_VERSION_TERMS = [
  'slowed',
  'reverb',
  'speed up',
  'sped up',
  'nightcore',
  '8d',
  'bass boosted',
  'earrape',
  'karaoke',
  'instrumental',
  'acapella',
  'a capella',
  'bootleg',
  'mashup',
  'tribute',
  'ringtone',
  'teaser',
  'snippet',
  'preview',
  'album completo',
  'full album',
  'mixtape',
  'remix',
];

export type ResolvedAudioSource =
  | {
      kind: 'file';
      filePath: string;
      mimeType: string;
      ext: string;
      format: string;
      duration: number;
      isFullTrack: boolean;
    }
  | {
      kind: 'remote';
      url: string;
      mimeType: string;
      ext: string;
      format: string;
      duration: number;
      isFullTrack: boolean;
    };

interface CachedRemoteEntry {
  source: ResolvedAudioSource;
  expiresAt: number;
}

const MAX_STREAM_CACHE_FILES = 60;
const MAX_STREAM_CACHE_BYTES = 400 * 1024 * 1024;
const REMOTE_CACHE_TTL_MS = 12 * 60 * 1000;
const MAX_REMOTE_CACHE_ENTRIES = 250;

const remoteResultCache = new Map<string, CachedRemoteEntry>();
const inFlightResolutions = new Map<string, Promise<ResolvedAudioSource | null>>();

function pruneRemoteResultCache(): void {
  const now = Date.now();
  for (const [key, entry] of remoteResultCache.entries()) {
    if (entry.expiresAt <= now) {
      remoteResultCache.delete(key);
    }
  }
  while (remoteResultCache.size > MAX_REMOTE_CACHE_ENTRIES) {
    const oldestKey = remoteResultCache.keys().next().value;
    if (!oldestKey) break;
    remoteResultCache.delete(oldestKey);
  }
}

export function evictResolvedAudioCache(trackKey: string, cacheDir?: string): void {
  remoteResultCache.delete(trackKey);
  if (!cacheDir) return;
  const safeId = trackKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
  if (!safeId) return;
  const resolvedBase = path.resolve(cacheDir);
  for (const ext of ['.m4a', '.mp3']) {
    const candidate = path.resolve(resolvedBase, `yt_${safeId}${ext}`);
    if (!candidate.startsWith(resolvedBase + path.sep)) continue;
    try {
      if (fs.existsSync(candidate)) fs.unlinkSync(candidate);
    } catch {
      // ignore cleanup error
    }
  }
}

let cachedSoundCloudClientId = '';
let soundCloudClientIdExpiresAt = 0;

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/@[^\s,;]+/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\b(feat\.?|ft\.?|part\.?|prod\.?|official|oficial|video|audio|dvd|live session|ao vivo|clipe|visualizer)\b/gi, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function squashText(input: string): string {
  return normalizeText(input).replace(/\s+/g, '');
}

function extractCoreTitle(title: string): string {
  const withoutBrackets = title
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const base = withoutBrackets.split(/\s*(?:[-–—|\/])\s*/)[0]?.trim() || withoutBrackets;
  return base || title.trim();
}

function extractPrimaryArtist(artist: string): string {
  const clean = artist
    .replace(/@[^\s,;]+/g, ' ')
    .replace(/\b(Official|Oficial|Topic|VEVO|Music|Channel)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const first = clean.split(/\s*(?:,|&|\bx\b|\bfeat\.?\b|\bft\.?\b)\s*/i)[0]?.trim() || clean;
  return first || artist.trim();
}

function tokenize(input: string): string[] {
  return normalizeText(input)
    .split(' ')
    .filter((tok) => tok.length >= 2);
}

function hasDisallowedAlteration(
  candidateTitle: string,
  originalTitle: string
): boolean {
  const normCandidate = normalizeText(candidateTitle);
  const normOriginal = normalizeText(originalTitle);
  for (const term of ALTERED_VERSION_TERMS) {
    const escaped = term.replace(/\s+/g, '\\s+');
    const re = new RegExp(`\\b${escaped}\\b`, 'i');
    if (re.test(normCandidate) && !re.test(normOriginal)) {
      return true;
    }
  }
  return false;
}

function isDurationCompatible(
  candidateDurationSec: number,
  expectedDurationSec: number,
  relaxed = false
): boolean {
  if (!Number.isFinite(candidateDurationSec) || candidateDurationSec <= 40) {
    return false;
  }
  if (!expectedDurationSec || expectedDurationSec <= 0) {
    return candidateDurationSec >= 55 && candidateDurationSec <= 900;
  }
  const tolerance = relaxed
    ? Math.max(28, Math.round(expectedDurationSec * 0.25))
    : Math.max(18, Math.round(expectedDurationSec * 0.16));
  return Math.abs(candidateDurationSec - expectedDurationSec) <= tolerance;
}

function scoreCandidateMatch(params: {
  candidateTitle: string;
  candidateArtist: string;
  candidateDurationSec: number;
  expectedTitle: string;
  expectedArtist: string;
  expectedDurationSec: number;
  relaxed?: boolean;
}): number {
  const {
    candidateTitle,
    candidateArtist,
    candidateDurationSec,
    expectedTitle,
    expectedArtist,
    expectedDurationSec,
    relaxed = false,
  } = params;

  if (hasDisallowedAlteration(candidateTitle, expectedTitle)) return -1;
  if (!isDurationCompatible(candidateDurationSec, expectedDurationSec, relaxed)) {
    return -1;
  }

  const coreTitle = extractCoreTitle(expectedTitle);
  const titleTokens = tokenize(coreTitle);
  const fullTitleTokens = tokenize(expectedTitle);
  const tokensToMatch = titleTokens.length > 0 ? titleTokens : fullTitleTokens;
  if (tokensToMatch.length === 0) return -1;

  const fullCleanTitle = expectedTitle
    .replace(/\b(official\s*(music\s*)?video|official\s*audio|clipe\s*oficial|videoclipe\s*oficial|video\s*oficial|visualizer|lyric\s*video|lyrics?|letra|audio\s*oficial|hd|4k|explicit)\b/gi, ' ')
    .replace(/[^a-zA-Z0-9\u00C0-\u017F\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const fullCleanTokens = fullCleanTitle
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(' ')
    .filter((tok) => tok.length >= 2);
  const fullCandSquash = candidateTitle
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');

  const normCandTitle = normalizeText(candidateTitle);
  const normCandCombined = normalizeText(`${candidateArtist} ${candidateTitle}`);
  const squashedCandCombined = squashText(`${candidateArtist} ${candidateTitle}`);
  const rawCandTitleNorm = candidateTitle
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  let matchedTitleTokens = 0;
  for (const tok of tokensToMatch) {
    if (normCandTitle.includes(tok) || normCandCombined.includes(tok)) {
      matchedTitleTokens++;
    }
  }
  const titleRatio = matchedTitleTokens / tokensToMatch.length;
  if (titleRatio < (relaxed ? 0.55 : 0.65)) return -1;

  // Check if full title including parenthesized subtitle (e.g. "DMX (Olivia La Flaka 2)") matches strongly
  let fullTitleMatchedTokens = 0;
  for (const tok of fullCleanTokens) {
    if (rawCandTitleNorm.includes(tok) || fullCandSquash.includes(tok)) {
      fullTitleMatchedTokens++;
    }
  }
  const fullTitleRatio =
    fullCleanTokens.length > 0 ? fullTitleMatchedTokens / fullCleanTokens.length : titleRatio;
  const strongFullTitleMatch = fullCleanTokens.length >= 2 && fullTitleRatio >= 0.85;

  // Match artist flexibly (handles "Hades66" vs "Hades 66" and primary artist)
  const primaryArtist = extractPrimaryArtist(expectedArtist);
  const artistSquash = squashText(primaryArtist);
  const artistTokens = tokenize(expectedArtist);

  let artistMatched = false;
  if (!artistSquash && artistTokens.length === 0) {
    artistMatched = true;
  } else if (artistSquash.length >= 3 && squashedCandCombined.includes(artistSquash)) {
    artistMatched = true;
  } else if (artistTokens.some((tok) => normCandCombined.includes(tok))) {
    artistMatched = true;
  } else if (relaxed && expectedDurationSec > 0) {
    const durDiffForUploader = Math.abs(candidateDurationSec - expectedDurationSec);
    // Allow close duration match when uploader renamed channel or re-uploaded full track
    if (
      (titleRatio >= 0.85 && durDiffForUploader <= 8) ||
      (strongFullTitleMatch && durDiffForUploader <= Math.max(20, Math.round(expectedDurationSec * 0.12)))
    ) {
      artistMatched = true;
    }
  }

  if (!artistMatched) return -1;

  const durDiff =
    expectedDurationSec > 0
      ? Math.abs(candidateDurationSec - expectedDurationSec)
      : 0;

  return (
    titleRatio * 100 -
    durDiff * 0.7 +
    (strongFullTitleMatch ? 18 : 0) +
    (artistSquash.length >= 3 && squashedCandCombined.includes(artistSquash) ? 12 : 0)
  );
}

function pruneStreamCacheDir(cacheDir: string): void {
  try {
    if (!fs.existsSync(cacheDir)) return;
    const entries = fs
      .readdirSync(cacheDir)
      .filter((name) => name.endsWith('.m4a') || name.endsWith('.mp3'))
      .map((name) => {
        const full = path.join(cacheDir, name);
        const stat = fs.statSync(full);
        return { full, size: stat.size, mtimeMs: stat.mtimeMs };
      })
      .sort((a, b) => a.mtimeMs - b.mtimeMs);

    let totalBytes = entries.reduce((sum, e) => sum + e.size, 0);
    while (
      entries.length > MAX_STREAM_CACHE_FILES ||
      totalBytes > MAX_STREAM_CACHE_BYTES
    ) {
      const oldest = entries.shift();
      if (!oldest) break;
      try {
        fs.unlinkSync(oldest.full);
        totalBytes -= oldest.size;
      } catch {
        break;
      }
    }
  } catch {
    // ignore cleanup errors
  }
}

async function getSoundCloudClientId(): Promise<string> {
  if (
    cachedSoundCloudClientId &&
    Date.now() < soundCloudClientIdExpiresAt
  ) {
    return cachedSoundCloudClientId;
  }

  const html = await fetch('https://soundcloud.com/', {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
    signal: AbortSignal.timeout(7000),
  }).then((r) => r.text());

  const jsUrls = [
    ...html.matchAll(/https:\/\/a-v2\.sndcdn\.com\/assets\/[^"']+\.js/g),
  ].map((m) => m[0]);

  for (const scriptUrl of jsUrls.slice(-5).reverse()) {
    try {
      const js = await fetch(scriptUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(6000),
      }).then((r) => r.text());
      const m = js.match(/client_id:"([a-zA-Z0-9]{20,45})"/);
      if (m?.[1]) {
        cachedSoundCloudClientId = m[1];
        soundCloudClientIdExpiresAt = Date.now() + 6 * 60 * 60 * 1000;
        return cachedSoundCloudClientId;
      }
    } catch {
      // try next bundle
    }
  }

  return '';
}

function getPlayableSoundCloudTranscodings(
  transcodings: Array<{
    url?: string;
    format?: { protocol?: string; mime_type?: string };
  }>
) {
  // Strictly skip cbc-encrypted-hls / ctr-encrypted-hls so ffmpeg never fails on DRM segments
  const unencrypted = transcodings.filter((t) => {
    const proto = (t.format?.protocol || '').toLowerCase();
    return Boolean(t.url) && (proto === 'progressive' || proto === 'hls');
  });

  const progressive = unencrypted.filter(
    (t) => t.format?.protocol === 'progressive'
  );
  const hlsMp4 = unencrypted.filter(
    (t) =>
      t.format?.protocol === 'hls' &&
      (t.format?.mime_type || '').includes('mp4')
  );
  const hlsMpeg = unencrypted.filter(
    (t) =>
      t.format?.protocol === 'hls' &&
      !(t.format?.mime_type || '').includes('mp4')
  );

  return [...progressive, ...hlsMp4, ...hlsMpeg];
}

async function tryResolveFromJioSaavn(params: {
  title: string;
  artist: string;
  expectedDuration: number;
}): Promise<ResolvedAudioSource | null> {
  try {
    const coreTitle = extractCoreTitle(params.title);
    const primaryArtist = extractPrimaryArtist(params.artist);
    const q = `${coreTitle} ${primaryArtist}`.trim();
    const res = await fetch(
      `https://saavn.sumit.co/api/search/songs?query=${encodeURIComponent(q)}&limit=8`,
      {
        headers: { 'User-Agent': 'VeloceMusic/1.0' },
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!res.ok) return null;

    const payload = (await res.json()) as {
      data?: {
        results?: Array<{
          name?: string;
          duration?: string | number;
          primaryArtists?: string;
          artists?: {
            primary?: Array<{ name?: string }>;
          };
          downloadUrl?: Array<{ quality?: string; url?: string; link?: string }>;
        }>;
      };
    };

    const results = Array.isArray(payload?.data?.results)
      ? payload.data!.results!
      : [];

    let best: {
      url: string;
      duration: number;
      score: number;
    } | null = null;

    for (const song of results.slice(0, 8)) {
      const dur = Number(song.duration || 0);
      const links = Array.isArray(song.downloadUrl) ? song.downloadUrl : [];
      const bestEntry =
        links.find((l) => l.quality === '320kbps') ||
        links.find((l) => l.quality === '160kbps') ||
        links.slice(-1)[0];
      const bestLink = bestEntry?.url || bestEntry?.link || '';
      if (!bestLink || !bestLink.startsWith('https://')) continue;

      const artistNames = Array.isArray(song.artists?.primary)
        ? song.artists!.primary!.map((a) => a?.name || '').filter(Boolean).join(', ')
        : String(song.primaryArtists || '');

      const score = scoreCandidateMatch({
        candidateTitle: String(song.name || ''),
        candidateArtist: artistNames,
        candidateDurationSec: dur,
        expectedTitle: params.title,
        expectedArtist: params.artist,
        expectedDurationSec: params.expectedDuration,
      });

      if (score >= 0 && (!best || score > best.score)) {
        best = { url: bestLink, duration: dur, score };
      }
    }

    if (!best) return null;

    return {
      kind: 'remote',
      url: best.url,
      mimeType: 'audio/mp4',
      ext: '.m4a',
      format: 'M4A',
      duration: best.duration,
      isFullTrack: true,
    };
  } catch {
    return null;
  }
}

async function searchSoundCloudCandidates(
  query: string,
  clientId: string
): Promise<
  Array<{
    title?: string;
    duration?: number;
    policy?: string;
    track_authorization?: string;
    user?: { username?: string };
    media?: {
      transcodings?: Array<{
        url?: string;
        format?: { protocol?: string; mime_type?: string };
      }>;
    };
  }>
> {
  try {
    const searchUrl = `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(
      query
    )}&limit=15&client_id=${encodeURIComponent(clientId)}`;
    const searchResp = await fetch(searchUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0',
        Referer: 'https://soundcloud.com/',
      },
      signal: AbortSignal.timeout(6500),
    });

    if (searchResp.status === 401 || searchResp.status === 403) {
      cachedSoundCloudClientId = '';
      return [];
    }
    if (!searchResp.ok) return [];

    const payload = (await searchResp.json()) as {
      collection?: Array<{
        title?: string;
        duration?: number;
        policy?: string;
        track_authorization?: string;
        user?: { username?: string };
        media?: {
          transcodings?: Array<{
            url?: string;
            format?: { protocol?: string; mime_type?: string };
          }>;
        };
      }>;
    };

    return Array.isArray(payload?.collection) ? payload.collection : [];
  } catch {
    return [];
  }
}

async function tryResolveFromSoundCloud(params: {
  trackKey: string;
  title: string;
  artist: string;
  expectedDuration: number;
  cacheDir: string;
}): Promise<ResolvedAudioSource | null> {
  try {
    const clientId = await getSoundCloudClientId();
    if (!clientId) return null;

    const coreTitle = extractCoreTitle(params.title);
    const primaryArtist = extractPrimaryArtist(params.artist);

    const queryVariants = Array.from(
      new Set(
        [
          `${primaryArtist} ${coreTitle}`.trim(),
          `${coreTitle} ${primaryArtist}`.trim(),
          `${params.artist} ${params.title}`.trim(),
          `${coreTitle}`.trim(),
        ].filter((q) => q.length >= 3)
      )
    );

    const seenKeys = new Set<string>();
    const allItems: Array<{
      title?: string;
      duration?: number;
      policy?: string;
      track_authorization?: string;
      user?: { username?: string };
      media?: {
        transcodings?: Array<{
          url?: string;
          format?: { protocol?: string; mime_type?: string };
        }>;
      };
    }> = [];

    let activeClientId = clientId;
    for (let qi = 0; qi < Math.min(queryVariants.length, 3); qi++) {
      let batch = await searchSoundCloudCandidates(queryVariants[qi], activeClientId);
      if (batch.length === 0 && !cachedSoundCloudClientId) {
        const refreshed = await getSoundCloudClientId();
        if (refreshed && refreshed !== activeClientId) {
          activeClientId = refreshed;
          batch = await searchSoundCloudCandidates(queryVariants[qi], activeClientId);
        }
      }
      for (const item of batch) {
        const key = `${item.title || ''}__${item.user?.username || ''}__${item.duration || 0}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          allItems.push(item);
        }
      }
      // Check if we already have a strong unencrypted candidate
      const hasGoodPlayable = allItems.some((item) => {
        if (item.policy === 'SNIP' || item.policy === 'BLOCK') return false;
        const playable = getPlayableSoundCloudTranscodings(item.media?.transcodings || []);
        if (playable.length === 0) return false;
        const durSec = Math.round(Number(item.duration || 0) / 1000);
        return (
          scoreCandidateMatch({
            candidateTitle: String(item.title || ''),
            candidateArtist: String(item.user?.username || ''),
            candidateDurationSec: durSec,
            expectedTitle: params.title,
            expectedArtist: params.artist,
            expectedDurationSec: params.expectedDuration,
          }) >= 75
        );
      });
      if (hasGoodPlayable) break;
    }

    const scorePass = (relaxed: boolean) =>
      allItems
        .map((item) => {
          if (item.policy === 'SNIP' || item.policy === 'BLOCK') return null;
          const playable = getPlayableSoundCloudTranscodings(
            item.media?.transcodings || []
          );
          if (playable.length === 0) return null;

          const durSec = Math.round(Number(item.duration || 0) / 1000);
          let score = scoreCandidateMatch({
            candidateTitle: String(item.title || ''),
            candidateArtist: String(item.user?.username || ''),
            candidateDurationSec: durSec,
            expectedTitle: params.title,
            expectedArtist: params.artist,
            expectedDurationSec: params.expectedDuration,
            relaxed,
          });
          if (score < 0) return null;

          const hasProg = playable.some(
            (t) => t.format?.protocol === 'progressive'
          );
          if (hasProg) score += 6;
          return { item, playable, durSec, score };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
        .sort((a, b) => b.score - a.score);

    let ranked = scorePass(false);
    if (ranked.length === 0) {
      ranked = scorePass(true);
    }

    // Try up to top 5 ranked unencrypted candidates (skipping any failing URL/remux)
    for (const candidate of ranked.slice(0, 5)) {
      const { item: chosen, playable, durSec } = candidate;
      const authParam = chosen.track_authorization
        ? `&track_authorization=${encodeURIComponent(chosen.track_authorization)}`
        : '';

      for (const chosenTranscoding of playable.slice(0, 2)) {
        if (!chosenTranscoding.url) continue;
        try {
          const mediaEndpoint = `${chosenTranscoding.url}?client_id=${encodeURIComponent(
            activeClientId
          )}${authParam}`;

          const mediaRes = await fetch(mediaEndpoint, {
            headers: {
              'User-Agent': 'Mozilla/5.0',
              Referer: 'https://soundcloud.com/',
            },
            signal: AbortSignal.timeout(6500),
          });
          if (!mediaRes.ok) continue;

          const mediaJson = (await mediaRes.json()) as { url?: string };
          if (!mediaJson?.url || !mediaJson.url.startsWith('https://')) continue;

          // Direct progressive MP3 stream needs zero remuxing
          if (chosenTranscoding.format?.protocol === 'progressive') {
            return {
              kind: 'remote',
              url: mediaJson.url,
              mimeType: 'audio/mpeg',
              ext: '.mp3',
              format: 'MP3',
              duration: durSec,
              isFullTrack: true,
            };
          }

          // Lossless remux of unencrypted HLS segments into cache file
          fs.mkdirSync(params.cacheDir, { recursive: true });
          pruneStreamCacheDir(params.cacheDir);

          const isMp4 = (chosenTranscoding.format?.mime_type || '').includes('mp4');
          const ext = isMp4 ? '.m4a' : '.mp3';
          const mimeType = isMp4 ? 'audio/mp4' : 'audio/mpeg';
          const format = isMp4 ? 'M4A' : 'MP3';
          const safeId =
            params.trackKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'track';
          const resolvedCacheDir = path.resolve(params.cacheDir);
          const outFile = path.resolve(resolvedCacheDir, `yt_${safeId}${ext}`);
          const tmpFile = path.resolve(
            resolvedCacheDir,
            `yt_${safeId}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp${ext}`
          );
          if (
            !outFile.startsWith(resolvedCacheDir + path.sep) ||
            !tmpFile.startsWith(resolvedCacheDir + path.sep)
          ) {
            continue;
          }

          let parsedMediaUrl: URL;
          try {
            parsedMediaUrl = new URL(mediaJson.url);
            if (parsedMediaUrl.protocol !== 'https:') continue;
          } catch {
            continue;
          }

          const ffmpegArgs = isMp4
            ? [
                '-y',
                '-loglevel',
                'error',
                '-protocol_whitelist',
                'file,http,https,httpproxy,tcp,tls,crypto',
                '-i',
                parsedMediaUrl.toString(),
                '-c',
                'copy',
                '-f',
                'ipod',
                '-movflags',
                '+faststart',
                tmpFile,
              ]
            : [
                '-y',
                '-loglevel',
                'error',
                '-protocol_whitelist',
                'file,http,https,httpproxy,tcp,tls,crypto',
                '-i',
                parsedMediaUrl.toString(),
                '-c',
                'copy',
                '-f',
                'mp3',
                tmpFile,
              ];

          try {
            await execFileAsync('ffmpeg', ffmpegArgs, { timeout: 35000 });
            if (fs.existsSync(tmpFile) && fs.statSync(tmpFile).size > 16384) {
              fs.renameSync(tmpFile, outFile);
              return {
                kind: 'file',
                filePath: outFile,
                mimeType,
                ext,
                format,
                duration: durSec,
                isFullTrack: true,
              };
            }
          } finally {
            if (fs.existsSync(tmpFile)) {
              try {
                fs.unlinkSync(tmpFile);
              } catch {
                // ignore
              }
            }
          }
        } catch {
          // Try next transcoding or next candidate
        }
      }
    }

    return null;
  } catch {
    return null;
  }
}

export async function resolveFullAudioForTrack(params: {
  trackKey: string;
  title: string;
  artist: string;
  expectedDuration?: number;
  cacheDir: string;
}): Promise<ResolvedAudioSource | null> {
  const { trackKey, title, artist, cacheDir } = params;
  const expectedDuration = Number(params.expectedDuration || 0);

  // 1. Check existing disk cache first
  const safeId = trackKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
  if (safeId) {
    for (const [ext, mimeType, format] of [
      ['.m4a', 'audio/mp4', 'M4A'],
      ['.mp3', 'audio/mpeg', 'MP3'],
    ] as const) {
      const candidatePath = path.join(cacheDir, `yt_${safeId}${ext}`);
      if (fs.existsSync(candidatePath) && fs.statSync(candidatePath).size > 16384) {
        return {
          kind: 'file',
          filePath: candidatePath,
          mimeType,
          ext,
          format,
          duration: expectedDuration,
          isFullTrack: true,
        };
      }
    }
  }

  // 2. Check short-lived in-memory remote URL cache
  const cachedRemote = remoteResultCache.get(trackKey);
  if (cachedRemote && Date.now() < cachedRemote.expiresAt) {
    return cachedRemote.source;
  }
  if (cachedRemote) {
    remoteResultCache.delete(trackKey);
  }

  // 3. Deduplicate concurrent resolution requests for the same track
  const pending = inFlightResolutions.get(trackKey);
  if (pending) return pending;

  const job = (async (): Promise<ResolvedAudioSource | null> => {
    const cleanTitle = extractCoreTitle(title);
    const cleanArtist = extractPrimaryArtist(artist);

    // Try SoundCloud (broadest catalog incl. Brazilian/Latin hits) first, falling back to JioSaavn
    const scRes = await tryResolveFromSoundCloud({
      trackKey,
      title,
      artist,
      expectedDuration,
      cacheDir,
    });
    if (scRes) {
      if (scRes.kind === 'remote') {
        pruneRemoteResultCache();
        remoteResultCache.set(trackKey, {
          source: scRes,
          expiresAt: Date.now() + REMOTE_CACHE_TTL_MS,
        });
      }
      return scRes;
    }

    const saavnRes = await tryResolveFromJioSaavn({
      title: cleanTitle,
      artist: cleanArtist,
      expectedDuration,
    });
    if (saavnRes) {
      pruneRemoteResultCache();
      remoteResultCache.set(trackKey, {
        source: saavnRes,
        expiresAt: Date.now() + REMOTE_CACHE_TTL_MS,
      });
      return saavnRes;
    }

    return null;
  })().finally(() => {
    inFlightResolutions.delete(trackKey);
  });

  inFlightResolutions.set(trackKey, job);
  return job;
}
