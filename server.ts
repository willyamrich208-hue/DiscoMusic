import 'dotenv/config';
import { GoogleGenAI } from '@google/genai';
import { spawn } from 'node:child_process';
import cookieParser from 'cookie-parser';
import dns from 'node:dns/promises';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  fetchExploreYouTubeCatalog,
  fetchYouTubePlaylistTracks,
  fetchYouTubeTrackById,
  getYoutubeApiKey,
  isValidYoutubePlaylistId,
  isValidYoutubeVideoId,
  resolveYouTubeByInput,
} from './server/youtubeService.ts';
import {
  createPlaylistRecord,
  deletePlaylistRecord,
  readPlaylistsIndex,
  sanitizePlaylistTracks,
  updatePlaylistRecord,
} from './server/playlistStore.ts';
import {
  runMusicAiAssistant,
  type ExternalAiConfig,
  type NowPlayingContext,
} from './server/aiMusicCurator.ts';
import {
  evictResolvedAudioCache,
  resolveFullAudioForTrack,
} from './server/fullAudioResolver.ts';
import {
  configureLyricsResearchCache,
  investigateTrackLyrics,
  type LyricsResearchReport,
} from './server/lyricsResearcher.ts';

let sharedAiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  if (!sharedAiClient) {
    sharedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return sharedAiClient;
}

function getExternalMusicAiConfig(): ExternalAiConfig | null {
  const apiKey = (
    process.env.MUSIC_AI_API_KEY ||
    process.env.OPENAI_API_KEY ||
    ''
  ).trim();
  if (!apiKey) return null;
  const baseUrl = (
    process.env.MUSIC_AI_BASE_URL ||
    process.env.OPENAI_BASE_URL ||
    'https://api.xkiro.com/v1'
  ).trim();
  const model = (process.env.MUSIC_AI_MODEL || 'openai/gpt-6.2-sol').trim();
  return { apiKey, baseUrl, model };
}

function formatLrcLineTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const hundredths = Math.floor((safe - Math.floor(safe)) * 100);
  return `[${mins.toString().padStart(2, '0')}:${secs
    .toString()
    .padStart(2, '0')}.${hundredths.toString().padStart(2, '0')}]`;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const STORAGE_ROOT = path.resolve(__dirname, 'storage');
const AUDIO_DIR = path.resolve(STORAGE_ROOT, 'audio');
const COVERS_DIR = path.resolve(STORAGE_ROOT, 'covers');
const STREAM_CACHE_DIR = path.resolve(STORAGE_ROOT, 'stream_cache');
const METADATA_FILE = path.resolve(STORAGE_ROOT, 'tracks.json');

const MAX_UPLOAD_BYTES = 75 * 1024 * 1024; // 75 MB
const MAX_REMOTE_DOWNLOAD_BYTES = 50 * 1024 * 1024; // 50 MB

fs.mkdirSync(AUDIO_DIR, { recursive: true });
fs.mkdirSync(COVERS_DIR, { recursive: true });
fs.mkdirSync(STREAM_CACHE_DIR, { recursive: true });
configureLyricsResearchCache(STORAGE_ROOT);

function pipeFileSafely(filePath: string, res: Response, options?: { start?: number; end?: number }): void {
  const stream = options ? fs.createReadStream(filePath, options) : fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) {
      res.status(404).end();
    } else if (!res.destroyed) {
      res.destroy();
    }
  });
  res.on('close', () => {
    if (!stream.destroyed) {
      stream.destroy();
    }
  });
  stream.pipe(res);
}

function serveAudioFileRange(
  filePath: string,
  mimeType: string,
  req: Request,
  res: Response
): void {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
  } catch {
    res.status(404).json({ error: 'Arquivo de áudio indisponível.' });
    return;
  }
  const totalSize = stat.size;
  const rangeHeader = req.headers.range;

  res.setHeader('Content-Type', mimeType || 'audio/mpeg');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'public, max-age=3600');

  if (rangeHeader) {
    const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
    if (!match) {
      res.status(416).end();
      return;
    }
    const start = Number(match[1]);
    const end = match[2] ? Math.min(Number(match[2]), totalSize - 1) : totalSize - 1;
    if (start >= totalSize || start > end) {
      res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
      return;
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
    res.setHeader('Content-Length', String(end - start + 1));
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    pipeFileSafely(filePath, res, { start, end });
    return;
  }

  res.setHeader('Content-Length', String(totalSize));
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  pipeFileSafely(filePath, res);
}

export interface StoredTrackRecord {
  id: string;
  title: string;
  artist: string;
  album: string;
  subtitle: string;
  duration: number;
  fileSize: number;
  format: string;
  mimeType: string;
  audioFilename: string;
  coverFilename?: string;
  isSaved: boolean;
  downloadedAt: number;
  playCount: number;
  lastPlayedAt?: number;
  accentColor: string;
  sourceUrl?: string;
  sourcePlatform?: 'youtube' | 'url' | 'upload';
  youtubeId?: string;
  lyricsLrc?: string;
  lyricsSource?: string;
  lyricsStatus?: 'synced' | 'instrumental' | 'error';
  lyricsResearch?: LyricsResearchReport;
}

const MIME_BY_EXT: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg; codecs=opus',
  '.flac': 'audio/flac',
  '.webm': 'audio/webm',
};

const EXT_BY_MIME: Record<string, string> = {
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'audio/wave': '.wav',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/aac': '.aac',
  'audio/ogg': '.ogg',
  'audio/opus': '.opus',
  'audio/flac': '.flac',
  'audio/x-flac': '.flac',
  'audio/webm': '.webm',
};

const ALLOWED_IMAGE_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

function safeJoin(baseDir: string, filename: string): string {
  const cleanName = path.basename(filename);
  const resolved = path.resolve(baseDir, cleanName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Caminho de arquivo inválido.');
  }
  return resolved;
}

function readTracksIndex(): StoredTrackRecord[] {
  try {
    if (!fs.existsSync(METADATA_FILE)) return [];
    const raw = fs.readFileSync(METADATA_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredTrackRecord[]) : [];
  } catch {
    return [];
  }
}

function writeTracksIndex(records: StoredTrackRecord[]): void {
  const tmpFile = `${METADATA_FILE}.${process.pid}.${Date.now()}.${Math.random()
    .toString(36)
    .slice(2, 8)}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(records, null, 2), 'utf-8');
  fs.renameSync(tmpFile, METADATA_FILE);
}

function toClientTrack(record: StoredTrackRecord) {
  return {
    id: record.id,
    title: record.title,
    artist: record.artist,
    album: record.album,
    subtitle: record.subtitle,
    duration: record.duration,
    fileSize: record.fileSize,
    format: record.format,
    coverUrl: record.coverFilename
      ? `/api/tracks/${encodeURIComponent(record.id)}/cover?v=${encodeURIComponent(record.coverFilename)}`
      : '',
    audioUrl: `/api/tracks/${encodeURIComponent(record.id)}/audio`,
    isStarter: false,
    isSaved: record.isSaved,
    downloadedAt: record.downloadedAt,
    playCount: record.playCount,
    lastPlayedAt: record.lastPlayedAt,
    accentColor: record.accentColor,
    sourceUrl: record.sourceUrl,
    sourcePlatform: record.sourcePlatform,
    youtubeId: record.youtubeId,
    lyricsLrc: record.lyricsLrc,
    lyricsSource: record.lyricsSource,
    isSyncingLyrics: syncingTrackIds.has(record.id),
    isResearchingLyrics: researchingTrackIds.has(record.id),
    lyricsResearch:
      record.lyricsResearch || latestResearchByTrackId.get(record.id),
  };
}

const syncingTrackIds = new Set<string>();
const researchingTrackIds = new Set<string>();
const activeResearchControllers = new Map<string, AbortController>();
const latestResearchByTrackId = new Map<string, LyricsResearchReport>();
const attemptedAutoSyncIds = new Set<string>();
const LYRICS_SYNC_MODELS = [
  'gemini-helium',
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
] as const;
const modelCooldownUntil = new Map<string, number>();

function isQuotaOrRateLimitError(msg: string): boolean {
  return /429|quota|RESOURCE_EXHAUSTED|rate limit/i.test(msg);
}

function isAbortError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.name === 'AbortError' || /aborted|cancelada/i.test(err.message))
  );
}

function parseRetryAfterMs(msg: string): number {
  const match = msg.match(
    /retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/i
  );
  if (match && (match[1] || match[2] || match[3])) {
    const hours = Number(match[1] || 0);
    const mins = Number(match[2] || 0);
    const secs = Number(match[3] || 0);
    const totalMs = Math.round((hours * 3600 + mins * 60 + secs) * 1000);
    if (totalMs > 0) return Math.min(totalMs, 24 * 60 * 60 * 1000);
  }
  return 60 * 60 * 1000;
}

function recordModelQuotaCooldown(model: string, errMsg: string): void {
  const cooldownMs = parseRetryAfterMs(errMsg);
  const alreadyCooling = (modelCooldownUntil.get(model) || 0) > Date.now();
  modelCooldownUntil.set(model, Date.now() + cooldownMs);
  if (!alreadyCooling) {
    console.warn(
      `AI lyrics quota reached for ${model}; switching fallback (cooldown ${Math.ceil(cooldownMs / 60000)}m).`
    );
  }
}

function getAvailableSyncModels(): string[] {
  const now = Date.now();
  return LYRICS_SYNC_MODELS.filter(
    (model) => (modelCooldownUntil.get(model) || 0) <= now
  );
}

function hasSyncedTimestamps(lrc?: string): boolean {
  return typeof lrc === 'string' && /\[\d{1,2}:\d{2}/.test(lrc);
}

function cancelResearchForTrack(trackId?: string): number {
  if (trackId) {
    const controller = activeResearchControllers.get(trackId);
    if (controller) {
      controller.abort();
      activeResearchControllers.delete(trackId);
      researchingTrackIds.delete(trackId);
      return 1;
    }
    researchingTrackIds.delete(trackId);
    return 0;
  }

  let cancelled = 0;
  for (const [id, controller] of activeResearchControllers.entries()) {
    controller.abort();
    activeResearchControllers.delete(id);
    researchingTrackIds.delete(id);
    cancelled += 1;
  }
  return cancelled;
}

function updateHostedTrackLyricsFields(
  trackId: string,
  patch: Partial<Pick<StoredTrackRecord, 'lyricsLrc' | 'lyricsSource' | 'lyricsStatus' | 'lyricsResearch'>>
): StoredTrackRecord | null {
  const records = readTracksIndex();
  const idx = records.findIndex((t) => t.id === trackId);
  if (idx === -1) return null;
  const updated: StoredTrackRecord = {
    ...records[idx],
    ...patch,
  };
  records[idx] = updated;
  writeTracksIndex(records);
  return updated;
}

async function runAiSyncForTrack(
  trackId: string,
  existingLyrics?: string,
  signal?: AbortSignal,
  sourceOverride?: string
): Promise<{ status: 'synced' | 'instrumental' | 'skipped' | 'error'; track?: StoredTrackRecord; message?: string }> {
  if (signal?.aborted) {
    return { status: 'skipped' };
  }

  const ai = getGeminiClient();
  if (!ai) {
    return {
      status: 'error',
      message: 'Sincronização automática indisponível no momento.',
    };
  }

  if (syncingTrackIds.has(trackId)) {
    return { status: 'skipped' };
  }

  const initialRecords = readTracksIndex();
  const initialTrack = initialRecords.find((t) => t.id === trackId);
  if (!initialTrack) {
    return { status: 'error', message: 'Faixa não encontrada.' };
  }

  let audioPath: string;
  try {
    audioPath = safeJoin(AUDIO_DIR, initialTrack.audioFilename);
  } catch {
    return { status: 'error', message: 'Caminho de áudio inválido.' };
  }

  if (!fs.existsSync(audioPath)) {
    return { status: 'error', message: 'Arquivo de áudio não encontrado.' };
  }

  const stat = fs.statSync(audioPath);
  if (stat.size > 20 * 1024 * 1024) {
    return {
      status: 'skipped',
      message: 'Arquivo maior que 20 MB para análise direta por IA.',
    };
  }

  syncingTrackIds.add(trackId);
  attemptedAutoSyncIds.add(trackId);

  try {
    const audioBuffer = fs.readFileSync(audioPath);
    const base64Audio = audioBuffer.toString('base64');
    const rawMime = (initialTrack.mimeType || '').split(';')[0].trim().toLowerCase();
    const mime =
      rawMime === 'audio/mpeg'
        ? 'audio/mp3'
        : rawMime === 'audio/opus' || initialTrack.audioFilename.toLowerCase().endsWith('.opus')
          ? 'audio/ogg'
          : rawMime || 'audio/mp3';

    const cleanExisting = typeof existingLyrics === 'string' ? existingLyrics.trim().slice(0, 12000) : '';
    const instructionPrompt = cleanExisting
      ? `Listen carefully to the singer's vocals in this audio track ("${initialTrack.title}" by "${initialTrack.artist}"). Align EVERY lyric line provided below to the exact timestamp in seconds (decimal, e.g. 12.45) when the singer begins singing that line. Keep the original wording and language of the provided lyrics:\n\n${cleanExisting}`
      : `Listen carefully to the singer's vocals in this audio track ("${initialTrack.title}" by "${initialTrack.artist}"). Transcribe the sung lyrics accurately in their original language, split into natural vocal lines/phrases, and provide the exact start timestamp in seconds (decimal, e.g. 14.20) when the singer starts singing each line. If the track is purely instrumental with no sung vocals, return an empty lines array.`;

    const availableModels = getAvailableSyncModels();
    if (availableModels.length === 0) {
      return {
        status: 'error',
        message:
          'Limite diário gratuito da IA de letras atingido temporariamente. Tente mais tarde ou selecione uma chave com faturamento ativo em Configurações > Secrets.',
      };
    }

    let rawJson = '';
    let lastErrorMsg = '';
    for (const model of availableModels) {
      if (signal?.aborted) {
        return { status: 'skipped' };
      }
      try {
        const interaction = await ai.interactions.create({
          model,
          system_instruction:
            'You are a precision vocal-to-lyric alignment engine. Output strictly valid JSON matching the requested schema with accurate timestamps in seconds synchronized to the singer voice.',
          input: [
            {
              type: 'audio',
              mime_type: mime,
              data: base64Audio,
            },
            {
              type: 'text',
              text: instructionPrompt,
            },
          ],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                lines: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      timeSeconds: {
                        type: 'number',
                        description: 'Start timestamp in seconds when the singer sings this line.',
                      },
                      text: {
                        type: 'string',
                        description: 'The sung lyric line.',
                      },
                    },
                    required: ['timeSeconds', 'text'],
                  },
                },
              },
              required: ['lines'],
            },
          },
          store: false,
        });
        rawJson = interaction.output_text?.trim() || '{"lines":[]}';
        lastErrorMsg = '';
        break;
      } catch (modelErr) {
        if (signal?.aborted || isAbortError(modelErr)) {
          return { status: 'skipped' };
        }
        const errMsg =
          modelErr instanceof Error ? modelErr.message : String(modelErr || 'Erro na IA');
        lastErrorMsg = errMsg;
        if (isQuotaOrRateLimitError(errMsg)) {
          recordModelQuotaCooldown(model, errMsg);
          continue;
        }
        throw modelErr;
      }
    }

    if (signal?.aborted) {
      return { status: 'skipped' };
    }

    if (!rawJson) {
      return {
        status: 'error',
        message: isQuotaOrRateLimitError(lastErrorMsg)
          ? 'Limite diário gratuito da IA de letras atingido temporariamente. Tente mais tarde ou selecione uma chave com faturamento ativo em Configurações > Secrets.'
          : `Falha na sincronização por IA: ${lastErrorMsg || 'resposta vazia'}`,
      };
    }
    const parsed = JSON.parse(rawJson) as {
      lines?: Array<{ timeSeconds?: number; text?: string }>;
    };
    const rawLines = Array.isArray(parsed.lines) ? parsed.lines : [];

    const validLines = rawLines
      .filter(
        (item) =>
          typeof item?.text === 'string' &&
          item.text.trim().length > 0 &&
          typeof item?.timeSeconds === 'number' &&
          Number.isFinite(item.timeSeconds)
      )
      .sort((a, b) => (a.timeSeconds ?? 0) - (b.timeSeconds ?? 0));

    if (signal?.aborted) {
      return { status: 'skipped' };
    }

    // Re-read latest index so concurrent updates (e.g. cover or duration) are preserved
    const latestRecords = readTracksIndex();
    const latestIdx = latestRecords.findIndex((t) => t.id === trackId);
    if (latestIdx === -1) {
      return { status: 'error', message: 'Faixa removida durante a sincronização.' };
    }

    if (validLines.length === 0) {
      const updated: StoredTrackRecord = {
        ...latestRecords[latestIdx],
        lyricsStatus: 'instrumental',
      };
      latestRecords[latestIdx] = updated;
      writeTracksIndex(latestRecords);
      return {
        status: 'instrumental',
        track: updated,
        message: 'Nenhuma voz cantada identificada neste áudio.',
      };
    }

    const lrcContent = validLines
      .map(
        (item) =>
          `${formatLrcLineTime(item.timeSeconds ?? 0)} ${(item.text ?? '').trim()}`
      )
      .join('\n');

    const updated: StoredTrackRecord = {
      ...latestRecords[latestIdx],
      lyricsLrc: lrcContent,
      lyricsStatus: 'synced',
      lyricsSource:
        sourceOverride ||
        latestRecords[latestIdx].lyricsSource ||
        (cleanExisting ? 'user_provided' : 'gemini_transcription'),
    };
    latestRecords[latestIdx] = updated;
    writeTracksIndex(latestRecords);
    return { status: 'synced', track: updated };
  } catch (err) {
    if (signal?.aborted || isAbortError(err)) {
      return { status: 'skipped' };
    }
    const msg =
      err instanceof Error ? err.message : 'Erro ao processar áudio com IA.';
    if (!isQuotaOrRateLimitError(msg)) {
      console.warn(`AI lyrics sync error for ${trackId}:`, msg);
    }
    return { status: 'error', message: `Falha na sincronização por IA: ${msg}` };
  } finally {
    syncingTrackIds.delete(trackId);
  }
}

interface ResearchThenSyncParams {
  trackId: string;
  hostedTrack?: StoredTrackRecord;
  title: string;
  artist: string;
  album?: string;
  duration?: number;
  forceRefresh?: boolean;
  cancelPreviousTrackId?: string;
}

interface ResearchThenSyncOutcome {
  status: 'already_synced' | 'found_synced' | 'found_plain' | 'fallback_transcription' | 'cancelled' | 'error';
  track?: StoredTrackRecord;
  lyricsLrc?: string;
  synced?: boolean;
  lyricsSource?: string;
  research?: LyricsResearchReport;
  message?: string;
}

async function runResearchThenSyncForTrack(
  params: ResearchThenSyncParams
): Promise<ResearchThenSyncOutcome> {
  const { trackId, hostedTrack, forceRefresh, cancelPreviousTrackId } = params;

  if (cancelPreviousTrackId && cancelPreviousTrackId !== trackId) {
    cancelResearchForTrack(cancelPreviousTrackId);
  }

  // Never replace already synced lyrics (or user-provided synced lyrics) unless forced
  if (!forceRefresh && hostedTrack && hasSyncedTimestamps(hostedTrack.lyricsLrc)) {
    return {
      status: 'already_synced',
      track: hostedTrack,
      lyricsLrc: hostedTrack.lyricsLrc,
      synced: true,
      lyricsSource: hostedTrack.lyricsSource,
      research: hostedTrack.lyricsResearch || latestResearchByTrackId.get(trackId),
    };
  }

  // Cancel any superseded run for the same track
  cancelResearchForTrack(trackId);

  const controller = new AbortController();
  activeResearchControllers.set(trackId, controller);
  researchingTrackIds.add(trackId);

  try {
    const result = await investigateTrackLyrics({
      trackId,
      title: params.title,
      artist: params.artist,
      album: params.album,
      duration: params.duration,
      existingLyrics: hostedTrack?.lyricsLrc,
      ai: getGeminiClient(),
      getAvailableModels: getAvailableSyncModels,
      onModelQuotaError: recordModelQuotaCooldown,
      isQuotaError: isQuotaOrRateLimitError,
      signal: controller.signal,
      forceRefresh,
    });

    if (controller.signal.aborted) {
      return { status: 'cancelled' };
    }

    latestResearchByTrackId.set(trackId, result.report);

    // Case 1: Found validated synced lyrics — save directly and skip transcription!
    if (result.lyricsLrc && result.synced) {
      const updated = hostedTrack
        ? updateHostedTrackLyricsFields(trackId, {
            lyricsLrc: result.lyricsLrc,
            lyricsSource: result.usedSource,
            lyricsStatus: 'synced',
            lyricsResearch: result.report,
          })
        : null;
      return {
        status: 'found_synced',
        track: updated || undefined,
        lyricsLrc: result.lyricsLrc,
        synced: true,
        lyricsSource: result.usedSource,
        research: result.report,
      };
    }

    // Case 2: Found validated plain lyrics — store text and timestamp-align against vocals
    if (result.lyricsLrc && !result.synced) {
      const updatedPlain = hostedTrack
        ? updateHostedTrackLyricsFields(trackId, {
            lyricsLrc: result.lyricsLrc,
            lyricsSource: result.usedSource,
            lyricsResearch: result.report,
          })
        : null;

      if (hostedTrack && !controller.signal.aborted && getGeminiClient() && getAvailableSyncModels().length > 0) {
        const alignRes = await runAiSyncForTrack(
          trackId,
          result.lyricsLrc,
          controller.signal,
          result.usedSource
        );
        if (alignRes.track) {
          return {
            status: alignRes.status === 'synced' ? 'found_synced' : 'found_plain',
            track: alignRes.track,
            lyricsLrc: alignRes.track.lyricsLrc,
            synced: hasSyncedTimestamps(alignRes.track.lyricsLrc),
            lyricsSource: alignRes.track.lyricsSource || result.usedSource,
            research: result.report,
          };
        }
      }

      return {
        status: 'found_plain',
        track: updatedPlain || undefined,
        lyricsLrc: result.lyricsLrc,
        synced: false,
        lyricsSource: result.usedSource,
        research: result.report,
      };
    }

    // Case 3: No authorized lyric text found — store report & fall back to Gemini audio transcription
    const savedReportTrack = hostedTrack
      ? updateHostedTrackLyricsFields(trackId, {
          lyricsResearch: result.report,
        })
      : null;

    if (hostedTrack && !controller.signal.aborted) {
      if (getGeminiClient() && getAvailableSyncModels().length > 0 && hostedTrack.fileSize <= 20 * 1024 * 1024) {
        const syncRes = await runAiSyncForTrack(
          trackId,
          hostedTrack.lyricsLrc && hostedTrack.lyricsSource === 'user_provided'
            ? hostedTrack.lyricsLrc
            : undefined,
          controller.signal,
          'gemini_transcription'
        );
        return {
          status: 'fallback_transcription',
          track: syncRes.track || savedReportTrack || undefined,
          lyricsLrc: syncRes.track?.lyricsLrc,
          synced: hasSyncedTimestamps(syncRes.track?.lyricsLrc),
          lyricsSource: syncRes.track?.lyricsSource || 'gemini_transcription',
          research: result.report,
          message: syncRes.message,
        };
      }
    }

    return {
      status: 'fallback_transcription',
      track: savedReportTrack || undefined,
      synced: false,
      research: result.report,
    };
  } catch (err) {
    if (controller.signal.aborted || isAbortError(err)) {
      return { status: 'cancelled' };
    }
    const msg = err instanceof Error ? err.message : 'Erro ao pesquisar letra.';
    console.warn(`Lyrics research error for ${trackId}:`, msg);
    return { status: 'error', message: msg };
  } finally {
    if (activeResearchControllers.get(trackId) === controller) {
      activeResearchControllers.delete(trackId);
      researchingTrackIds.delete(trackId);
    }
  }
}

function startBackgroundAiSync(trackId: string): void {
  if (researchingTrackIds.has(trackId) || syncingTrackIds.has(trackId)) {
    return;
  }
  const rec = readTracksIndex().find((t) => t.id === trackId);
  if (!rec || hasSyncedTimestamps(rec.lyricsLrc)) {
    return;
  }
  void runResearchThenSyncForTrack({
    trackId: rec.id,
    hostedTrack: rec,
    title: rec.title,
    artist: rec.artist,
    album: rec.album,
    duration: rec.duration,
  }).catch((err) => {
    if (!isAbortError(err)) {
      const msg = err instanceof Error ? err.message : 'unknown';
      if (!isQuotaOrRateLimitError(msg)) {
        console.warn(`Background lyrics research error for ${trackId}:`, msg);
      }
    }
  });
}

function safeWriteNdjson(res: Response, payload: Record<string, unknown>): void {
  if (res.writableEnded || res.destroyed) return;
  try {
    res.write(`${JSON.stringify(payload)}\n`);
  } catch {
    // client disconnected
  }
}

function safeEndResponse(res: Response): void {
  if (res.writableEnded || res.destroyed) return;
  try {
    res.end();
  } catch {
    // client disconnected
  }
}

let bootSyncRunning = false;
async function syncPendingHostedTracks(): Promise<void> {
  if (bootSyncRunning) return;
  bootSyncRunning = true;
  try {
    const records = readTracksIndex();
    for (const rec of records) {
      if (
        !hasSyncedTimestamps(rec.lyricsLrc) &&
        rec.lyricsStatus !== 'instrumental' &&
        !syncingTrackIds.has(rec.id) &&
        !researchingTrackIds.has(rec.id) &&
        !attemptedAutoSyncIds.has(rec.id)
      ) {
        const outcome = await runResearchThenSyncForTrack({
          trackId: rec.id,
          hostedTrack: rec,
          title: rec.title,
          artist: rec.artist,
          album: rec.album,
          duration: rec.duration,
        });
        if (
          outcome.status === 'fallback_transcription' &&
          outcome.message &&
          /429|quota|RESOURCE_EXHAUSTED|limite diário/i.test(outcome.message)
        ) {
          // Stop burning transcription calls when Gemini quota is cooling down;
          // still allow free LRCLIB/Deezer/Audius research on track selection.
          break;
        }
      }
    }
  } finally {
    bootSyncRunning = false;
  }
}

function isPrivateOrBlockedIp(ip: string): boolean {
  if (!net.isIP(ip)) return true;
  if (ip === '127.0.0.1' || ip === '::1' || ip === '0.0.0.0') return true;
  if (ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('169.254.')) return true;
  if (ip.startsWith('127.')) return true;
  if (ip.startsWith('172.')) {
    const second = Number(ip.split('.')[1]);
    if (second >= 16 && second <= 31) return true;
  }
  const lower = ip.toLowerCase();
  if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80') || lower.startsWith('::ffff:127.')) {
    return true;
  }
  return false;
}

async function assertSafeRemoteUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Use apenas links http:// ou https://.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Endereço não permitido.');
  }

  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      throw new Error('Endereço de rede privada não permitido.');
    }
    return parsed;
  }

  const records = await dns.lookup(host, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Não foi possível resolver o domínio informado.');
  }
  for (const rec of records) {
    if (isPrivateOrBlockedIp(rec.address)) {
      throw new Error('Endereço de destino restrito.');
    }
  }
  return parsed;
}

async function fetchWithSafeRedirects(
  rawUrl: string,
  init: RequestInit,
  maxHops = 5
): Promise<{ response: globalThis.Response; finalUrl: URL }> {
  let currentUrl = await assertSafeRemoteUrl(rawUrl);
  for (let hop = 0; hop <= maxHops; hop++) {
    const response = await fetch(currentUrl.toString(), {
      ...init,
      redirect: 'manual',
    });
    if (
      response.status >= 300 &&
      response.status < 400 &&
      response.headers.get('location')
    ) {
      const location = response.headers.get('location')!;
      try {
        await response.body?.cancel();
      } catch {
        // ignore cancel error
      }
      if (hop === maxHops) {
        throw new Error('Muitos redirecionamentos no link informado.');
      }
      const nextUrlStr = new URL(location, currentUrl).toString();
      currentUrl = await assertSafeRemoteUrl(nextUrlStr);
      continue;
    }
    return { response, finalUrl: currentUrl };
  }
  throw new Error('Não foi possível acessar o link informado.');
}

function extractYoutubeVideoIdFromUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (host === 'youtu.be' || host === 'www.youtu.be') {
      const seg = parsed.pathname.split('/').filter(Boolean)[0] || '';
      return isValidYoutubeVideoId(seg) ? seg : null;
    }
    if (
      host === 'youtube.com' ||
      host === 'www.youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com'
    ) {
      const vParam = parsed.searchParams.get('v') || '';
      if (isValidYoutubeVideoId(vParam)) return vParam;
      if (parsed.pathname.startsWith('/shorts/') || parsed.pathname.startsWith('/embed/')) {
        const seg = parsed.pathname.split('/')[2] || '';
        if (isValidYoutubeVideoId(seg)) return seg;
      }
    }
  } catch {
    // ignore non-URL strings
  }
  return null;
}

function safeDecodeFilenameSegment(rawSegment: string): string {
  try {
    return decodeURIComponent(rawSegment);
  } catch {
    return rawSegment;
  }
}

function parseDataUrlImage(dataUrl: string): { buffer: Buffer; ext: string } | null {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const ext = ALLOWED_IMAGE_EXT[mime];
  if (!ext) return null;
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) return null;
  return { buffer, ext };
}

function sanitizeText(val: unknown, fallback: string, maxLen = 140): string {
  if (typeof val !== 'string') return fallback;
  const cleaned = val.replace(/[\r\n\t]+/g, ' ').trim();
  return cleaned ? cleaned.slice(0, maxLen) : fallback;
}

function inferFormatAndExt(filename: string, mimeType: string): { ext: string; format: string; mime: string } {
  const lowerMime = (mimeType || '').split(';')[0].trim().toLowerCase();
  const rawExtMatch = filename.toLowerCase().match(/\.(mp3|wav|m4a|mp4|aac|ogg|opus|flac|webm)$/);
  const extFromName = rawExtMatch ? `.${rawExtMatch[1]}` : '';
  const ext = extFromName || EXT_BY_MIME[lowerMime] || '.mp3';
  const format = ext.replace('.', '').toUpperCase();
  const mime = MIME_BY_EXT[ext] || (lowerMime.startsWith('audio/') ? lowerMime : 'audio/mpeg');
  return { ext, format, mime };
}

function parseFilenameParts(filename: string): { title: string; artist: string } {
  let base = path.basename(filename, path.extname(filename)).replace(/_/g, ' ').trim();
  base = base.replace(/^\d{1,2}\s*[-.]\s*/, '').trim();
  const split = base.split(/\s+[-–—]\s+/);
  if (split.length >= 2) {
    return {
      artist: sanitizeText(split[0], 'Artista Desconhecido', 100),
      title: sanitizeText(split.slice(1).join(' - '), base, 140),
    };
  }
  return {
    title: sanitizeText(base, 'Música Baixada', 140),
    artist: 'Minha Biblioteca',
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(cookieParser());

  // Compatibility: allow the installed native Android APK to toggle favorites using X-HTTP-Method-Override: PATCH
  app.use((req: Request, _res: Response, next: NextFunction) => {
    const override = String(req.headers['x-http-method-override'] || '').trim().toUpperCase();
    if (
      req.method === 'POST' &&
      override === 'PATCH' &&
      /^\/api\/tracks\/[^/]+$/.test(req.path)
    ) {
      req.method = 'PATCH';
    }
    next();
  });

  // ============================================================================
  // YouTube Music Catalog (Best Music Curation, Search, Streaming & Import)
  // ============================================================================
  app.get('/api/youtube/status', (_req: Request, res: Response) => {
    res.json({
      configured: Boolean(getYoutubeApiKey()),
    });
  });

  app.get('/api/youtube/explore', async (req: Request, res: Response) => {
    const query = typeof req.query['q'] === 'string' ? req.query['q'] : '';
    const genreId =
      typeof req.query['genreId'] === 'string' ? req.query['genreId'] : 'all';
    const limit = Number(req.query['limit'] || 24);

    try {
      const catalog = await fetchExploreYouTubeCatalog({
        query,
        genreId,
        limit,
      });
      res.json(catalog);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Não foi possível carregar as músicas do YouTube agora.',
      });
    }
  });

  app.get('/api/youtube/resolve', async (req: Request, res: Response) => {
    const input =
      typeof req.query['input'] === 'string' ? req.query['input'] : '';
    try {
      const resolved = await resolveYouTubeByInput(input);
      res.json(resolved);
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Não foi possível abrir este link ou busca do YouTube.',
      });
    }
  });

  app.get(
    '/api/youtube/collections/:playlistId/tracks',
    async (req: Request, res: Response) => {
      const playlistId = String(req.params.playlistId || '').trim();
      if (!isValidYoutubePlaylistId(playlistId)) {
        res.status(400).json({ error: 'ID de coleção do YouTube inválido.' });
        return;
      }

      try {
        const tracks = await fetchYouTubePlaylistTracks(playlistId, 40);
        res.json({ tracks });
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error
              ? err.message
              : 'Erro ao carregar faixas desta seleção do YouTube.',
        });
      }
    }
  );

  // Live proxy full-length unaltered audio stream for YouTube music tracks with Range support
  app.get(
    '/api/youtube/tracks/:videoId/stream',
    async (req: Request, res: Response) => {
      const videoId = String(req.params.videoId || '').trim();
      if (!isValidYoutubeVideoId(videoId)) {
        res.status(400).json({ error: 'ID de música do YouTube inválido.' });
        return;
      }

      const controller = new AbortController();
      res.on('close', () => {
        if (!res.writableEnded) {
          controller.abort();
        }
      });

      try {
        const detail = await fetchYouTubeTrackById(videoId);
        if (!detail) {
          res.status(404).json({
            error: 'Esta música não foi encontrada no YouTube.',
          });
          return;
        }

        let resolved = await resolveFullAudioForTrack({
          trackKey: videoId,
          title: detail.title,
          artist: detail.artist,
          expectedDuration: detail.duration,
          cacheDir: STREAM_CACHE_DIR,
        });

        if (!resolved) {
          res.status(404).json({
            error: 'Esta faixa não possui fluxo de áudio disponível no momento.',
          });
          return;
        }

        if (resolved.kind === 'file') {
          if (!fs.existsSync(resolved.filePath)) {
            evictResolvedAudioCache(videoId, STREAM_CACHE_DIR);
            res.status(404).json({ error: 'Arquivo de áudio indisponível.' });
            return;
          }
          serveAudioFileRange(resolved.filePath, resolved.mimeType, req, res);
          return;
        }

        const upstreamHeaders: Record<string, string> = {
          'User-Agent': 'VeloceMusic/1.0',
        };
        if (typeof req.headers.range === 'string') {
          upstreamHeaders['Range'] = req.headers.range;
        }

        const upstreamMethod = req.method === 'HEAD' ? 'HEAD' : 'GET';
        let { response: upstream } = await fetchWithSafeRedirects(resolved.url, {
          method: upstreamMethod,
          headers: upstreamHeaders,
          signal: controller.signal,
        });

        // Retry once with fresh resolution if a cached remote URL expired (403/404/410)
        if (upstream.status === 403 || upstream.status === 404 || upstream.status === 410) {
          try {
            await upstream.body?.cancel();
          } catch {
            // ignore
          }
          evictResolvedAudioCache(videoId, STREAM_CACHE_DIR);
          resolved = await resolveFullAudioForTrack({
            trackKey: videoId,
            title: detail.title,
            artist: detail.artist,
            expectedDuration: detail.duration,
            cacheDir: STREAM_CACHE_DIR,
          });
          if (!resolved) {
            res.status(404).json({ error: 'Áudio indisponível no momento.' });
            return;
          }
          if (resolved.kind === 'file') {
            serveAudioFileRange(resolved.filePath, resolved.mimeType, req, res);
            return;
          }
          ({ response: upstream } = await fetchWithSafeRedirects(resolved.url, {
            method: upstreamMethod,
            headers: upstreamHeaders,
            signal: controller.signal,
          }));
        }

        if (!upstream.ok && upstream.status !== 206) {
          try {
            await upstream.body?.cancel();
          } catch {
            // ignore
          }
          res.status(404).json({ error: 'Áudio indisponível.' });
          return;
        }

        res.status(upstream.status);
        for (const h of [
          'content-type',
          'content-length',
          'content-range',
          'accept-ranges',
        ]) {
          const val = upstream.headers.get(h);
          if (val) res.setHeader(h, val);
        }
        if (!upstream.headers.get('content-type')) {
          res.setHeader('Content-Type', resolved.mimeType || 'audio/mpeg');
        }

        if (req.method === 'HEAD' || !upstream.body) {
          try {
            await upstream.body?.cancel();
          } catch {
            // ignore
          }
          res.end();
          return;
        }

        const reader = upstream.body.getReader();
        try {
          while (true) {
            if (res.writableEnded || res.destroyed || controller.signal.aborted) {
              await reader.cancel().catch(() => {});
              break;
            }
            const { done, value } = await reader.read();
            if (done) break;
            if (value && !res.writableEnded && !res.destroyed) {
              const ok = res.write(Buffer.from(value));
              if (!ok && !res.destroyed) {
                await new Promise<void>((resolveDrain) => {
                  const doneDrain = () => {
                    res.off('drain', doneDrain);
                    res.off('close', doneDrain);
                    resolveDrain();
                  };
                  res.once('drain', doneDrain);
                  res.once('close', doneDrain);
                });
              }
            }
          }
        } finally {
          reader.releaseLock();
        }
        safeEndResponse(res);
      } catch {
        if (!res.headersSent) {
          res
            .status(500)
            .json({ error: 'Falha ao transmitir áudio desta música.' });
        } else {
          safeEndResponse(res);
        }
      }
    }
  );

  const importYoutubeTrackInternal = async (params: {
    youtubeId: string;
    title?: unknown;
    artist?: unknown;
    album?: unknown;
    duration?: unknown;
    coverUrl?: unknown;
    wantsStream: boolean;
    res: Response;
  }): Promise<void> => {
    const { youtubeId, wantsStream, res } = params;
    const existingRecord = readTracksIndex().find((t) => t.youtubeId === youtubeId);
    let existing: StoredTrackRecord | undefined;
    if (existingRecord) {
      try {
        const existingPath = safeJoin(AUDIO_DIR, existingRecord.audioFilename);
        if (fs.existsSync(existingPath) && fs.statSync(existingPath).size > 1024) {
          existing = existingRecord;
        }
      } catch {
        existing = undefined;
      }
    }
    if (existing) {
      if (wantsStream) {
        res.status(200);
        res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.flushHeaders();
        safeWriteNdjson(res, { phase: 'hosted' });
        safeWriteNdjson(res, { phase: 'ready', track: toClientTrack(existing) });
        safeEndResponse(res);
        return;
      }
      res.json({ track: toClientTrack(existing) });
      return;
    }

    let streamStarted = false;
    const beginStream = () => {
      if (!wantsStream || streamStarted || res.writableEnded || res.destroyed) return;
      streamStarted = true;
      res.status(200);
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.flushHeaders();
      safeWriteNdjson(res, { phase: 'downloading', percent: 0 });
    };

    let createdAudioPath: string | null = null;
    let createdCoverPath: string | null = null;

    try {
      if (wantsStream) beginStream();

      const detail = await fetchYouTubeTrackById(youtubeId);
      const title = sanitizeText(params.title || detail?.title, 'Música YouTube', 140);
      const artist = sanitizeText(params.artist || detail?.artist, 'Artista', 100);
      const album = sanitizeText(
        params.album || detail?.album || 'YouTube Music',
        'YouTube Music',
        120
      );
      const expectedDuration =
        typeof params.duration === 'number' && params.duration > 0
          ? params.duration
          : detail?.duration || 0;
      const coverSourceUrl =
        typeof params.coverUrl === 'string' && params.coverUrl.startsWith('https://')
          ? params.coverUrl
          : detail?.coverUrl || `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`;

      let resolved = await resolveFullAudioForTrack({
        trackKey: youtubeId,
        title,
        artist,
        expectedDuration,
        cacheDir: STREAM_CACHE_DIR,
      });

      if (!resolved) {
        throw new Error(
          'Esta música não possui fluxo de áudio disponível para importação.'
        );
      }

      const id = `trk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      let audioFilename = `${id}${resolved.ext}`;
      let fileSize = 0;

      if (resolved.kind === 'file') {
        const destPath = safeJoin(AUDIO_DIR, audioFilename);
        const srcStat = fs.statSync(resolved.filePath);
        if (srcStat.size < 1024) {
          throw new Error('O áudio recebido está vazio.');
        }
        fs.copyFileSync(resolved.filePath, destPath);
        createdAudioPath = destPath;
        fileSize = srcStat.size;
        if (streamStarted) {
          safeWriteNdjson(res, { phase: 'downloading', percent: 100 });
        }
      } else {
        let { response: audioResp } = await fetchWithSafeRedirects(resolved.url, {
          headers: { 'User-Agent': 'VeloceMusic/1.0' },
          signal: AbortSignal.timeout(45000),
        });
        if (audioResp.status === 403 || audioResp.status === 404 || audioResp.status === 410) {
          try {
            await audioResp.body?.cancel();
          } catch {
            // ignore
          }
          evictResolvedAudioCache(youtubeId, STREAM_CACHE_DIR);
          const retried = await resolveFullAudioForTrack({
            trackKey: youtubeId,
            title,
            artist,
            expectedDuration,
            cacheDir: STREAM_CACHE_DIR,
          });
          if (!retried) {
            throw new Error('O áudio desta música não está disponível no momento.');
          }
          resolved = retried;
          audioFilename = `${id}${resolved.ext}`;
          if (resolved.kind === 'file') {
            const destPath = safeJoin(AUDIO_DIR, audioFilename);
            const srcStat = fs.statSync(resolved.filePath);
            if (srcStat.size < 1024) {
              throw new Error('O áudio recebido está vazio.');
            }
            fs.copyFileSync(resolved.filePath, destPath);
            createdAudioPath = destPath;
            fileSize = srcStat.size;
            if (streamStarted) {
              safeWriteNdjson(res, { phase: 'downloading', percent: 100 });
            }
            audioResp = new globalThis.Response(null, { status: 204 });
          } else {
            ({ response: audioResp } = await fetchWithSafeRedirects(resolved.url, {
              headers: { 'User-Agent': 'VeloceMusic/1.0' },
              signal: AbortSignal.timeout(45000),
            }));
          }
        }

        if (audioResp.status !== 204) {
          if (!audioResp.ok || !audioResp.body) {
            throw new Error(`Servidor de áudio respondeu com status ${audioResp.status}.`);
          }
          const remoteCt = (audioResp.headers.get('content-type') || '').toLowerCase();
          if (
            remoteCt.includes('text/html') ||
            remoteCt.includes('application/json') ||
            remoteCt.includes('mpegurl')
          ) {
            throw new Error('O servidor externo não retornou um arquivo de áudio válido.');
          }

          const contentLen = Number(audioResp.headers.get('content-length') || 0);
          const reader = audioResp.body.getReader();
          const chunks: Uint8Array[] = [];
          let total = 0;
          let lastSentPct = -1;

          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (value) {
                total += value.byteLength;
                if (total > MAX_REMOTE_DOWNLOAD_BYTES) {
                  await reader.cancel();
                  throw new Error('O arquivo excede o limite permitido.');
                }
                chunks.push(value);
                if (streamStarted && contentLen > 0) {
                  const pct = Math.min(99, Math.round((total / contentLen) * 100));
                  if (pct - lastSentPct >= 5) {
                    lastSentPct = pct;
                    safeWriteNdjson(res, { phase: 'downloading', percent: pct });
                  }
                }
              }
            }
          } finally {
            reader.releaseLock();
          }

          const audioBuffer = Buffer.concat(chunks);
          if (audioBuffer.length < 1024) {
            throw new Error('O áudio recebido está vazio.');
          }
          fileSize = audioBuffer.length;
          const destPath = safeJoin(AUDIO_DIR, audioFilename);
          fs.writeFileSync(destPath, audioBuffer);
          createdAudioPath = destPath;
        }
      }

      let coverFilename: string | undefined;
      if (coverSourceUrl) {
        try {
          const { response: coverResp } = await fetchWithSafeRedirects(coverSourceUrl, {
            headers: { 'User-Agent': 'VeloceMusic/1.0' },
            signal: AbortSignal.timeout(8000),
          });
          if (coverResp.ok) {
            const imgMime = (
              coverResp.headers.get('content-type') || 'image/jpeg'
            )
              .split(';')[0]
              .trim()
              .toLowerCase();
            const imgExt = ALLOWED_IMAGE_EXT[imgMime] || '.jpg';
            const imgBuf = Buffer.from(await coverResp.arrayBuffer());
            if (imgBuf.length > 0 && imgBuf.length <= 5 * 1024 * 1024) {
              coverFilename = `${id}_cover${imgExt}`;
              const destCover = safeJoin(COVERS_DIR, coverFilename);
              fs.writeFileSync(destCover, imgBuf);
              createdCoverPath = destCover;
            }
          }
        } catch {
          coverFilename = undefined;
        }
      }

      const newRecord: StoredTrackRecord = {
        id,
        title,
        artist,
        album,
        subtitle: `${artist} · ${resolved.format}`,
        duration: resolved.duration || expectedDuration || 0,
        fileSize,
        format: resolved.format,
        mimeType: resolved.mimeType,
        audioFilename,
        coverFilename,
        isSaved: true,
        downloadedAt: Date.now(),
        playCount: 0,
        accentColor: '#EFF266',
        sourceUrl: detail?.link || `https://www.youtube.com/watch?v=${youtubeId}`,
        sourcePlatform: 'youtube',
        youtubeId,
      };

      const records = readTracksIndex();
      const duplicateExisting = records.find((t) => t.youtubeId === youtubeId);
      if (duplicateExisting) {
        if (createdAudioPath) {
          try {
            fs.unlinkSync(createdAudioPath);
          } catch {
            // ignore cleanup failure
          }
        }
        if (createdCoverPath) {
          try {
            fs.unlinkSync(createdCoverPath);
          } catch {
            // ignore cleanup failure
          }
        }
        if (streamStarted) {
          safeWriteNdjson(res, { phase: 'hosted' });
          safeWriteNdjson(res, { phase: 'ready', track: toClientTrack(duplicateExisting) });
          safeEndResponse(res);
          return;
        }
        res.json({ track: toClientTrack(duplicateExisting) });
        return;
      }
      records.unshift(newRecord);
      writeTracksIndex(records);

      if (fileSize <= 20 * 1024 * 1024) {
        startBackgroundAiSync(id);
      }

      if (streamStarted) {
        safeWriteNdjson(res, { phase: 'hosted' });
        safeWriteNdjson(res, { phase: 'ready', track: toClientTrack(newRecord) });
        safeEndResponse(res);
        return;
      }

      res.status(201).json({ track: toClientTrack(newRecord) });
    } catch (err) {
      if (createdAudioPath) {
        try {
          if (fs.existsSync(createdAudioPath)) fs.unlinkSync(createdAudioPath);
        } catch {
          // ignore
        }
      }
      if (createdCoverPath) {
        try {
          if (fs.existsSync(createdCoverPath)) fs.unlinkSync(createdCoverPath);
        } catch {
          // ignore
        }
      }
      const message =
        err instanceof Error
          ? err.message
          : 'Erro ao importar música do YouTube.';
      if (streamStarted) {
        safeWriteNdjson(res, { phase: 'error', error: message });
        safeEndResponse(res);
      } else if (!res.headersSent) {
        res.status(400).json({ error: message });
      }
    }
  };

  // Pull full-length track audio + YouTube artwork + metadata permanently into platform storage + AI sync
  app.post(
    '/api/youtube/import-track',
    express.json({ limit: '128kb' }),
    async (req: Request, res: Response) => {
      const youtubeId =
        typeof req.body?.youtubeId === 'string' ? req.body.youtubeId.trim() : '';
      if (!isValidYoutubeVideoId(youtubeId)) {
        res.status(400).json({ error: 'ID de música do YouTube inválido.' });
        return;
      }

      await importYoutubeTrackInternal({
        youtubeId,
        title: req.body?.title,
        artist: req.body?.artist,
        album: req.body?.album,
        duration: req.body?.duration,
        coverUrl: req.body?.coverUrl,
        wantsStream: req.query.stream === '1',
        res,
      });
    }
  );

  app.get('/api/tracks', (_req: Request, res: Response) => {
    const records = readTracksIndex().sort((a, b) => b.downloadedAt - a.downloadedAt);
    res.json({ tracks: records.map(toClientTrack) });
  });

  // Stream stored audio with full HTTP Range support for smooth seeking
  app.get('/api/tracks/:id/audio', (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    const records = readTracksIndex();
    const track = records.find((t) => t.id === id);
    if (!track) {
      res.status(404).json({ error: 'Faixa não encontrada.' });
      return;
    }

    let filePath: string;
    try {
      filePath = safeJoin(AUDIO_DIR, track.audioFilename);
    } catch {
      res.status(400).json({ error: 'Arquivo inválido.' });
      return;
    }

    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Arquivo de áudio não encontrado no storage.' });
      return;
    }

    const rawServedMime = (track.mimeType || '').trim();
    const servedMime =
      rawServedMime.toLowerCase() === 'audio/opus' ||
      track.audioFilename.toLowerCase().endsWith('.opus')
        ? 'audio/ogg; codecs=opus'
        : rawServedMime || 'audio/mpeg';
    serveAudioFileRange(filePath, servedMime, req, res);
  });

  // Serve stored cover art
  app.get('/api/tracks/:id/cover', (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    const records = readTracksIndex();
    const track = records.find((t) => t.id === id);
    if (!track || !track.coverFilename) {
      res.status(404).end();
      return;
    }

    try {
      const coverPath = safeJoin(COVERS_DIR, track.coverFilename);
      if (!fs.existsSync(coverPath)) {
        res.status(404).end();
        return;
      }
      const ext = path.extname(coverPath).toLowerCase();
      const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      res.setHeader('Content-Type', mime);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      pipeFileSafely(coverPath, res);
    } catch {
      res.status(400).end();
    }
  });

  // Upload raw binary audio file directly to server storage
  app.post(
    '/api/tracks/upload',
    express.raw({ type: '*/*', limit: MAX_UPLOAD_BYTES }),
    async (req: Request, res: Response) => {
      const body = req.body;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        res.status(400).json({ error: 'Arquivo de áudio vazio ou inválido.' });
        return;
      }

      let meta: Record<string, unknown> = {};
      const rawMeta = req.headers['x-track-meta'];
      if (typeof rawMeta === 'string' && rawMeta.length > 0) {
        try {
          meta = JSON.parse(decodeURIComponent(rawMeta)) as Record<string, unknown>;
        } catch {
          meta = {};
        }
      }

      const originalName = sanitizeText(meta.filename, 'musica.mp3', 200);
      const mimeHeader = sanitizeText(meta.mimeType, req.headers['content-type'] || '', 80);
      const { ext, format, mime } = inferFormatAndExt(originalName, mimeHeader);

      const id = `trk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const audioFilename = `${id}${ext}`;

      try {
        const audioPath = safeJoin(AUDIO_DIR, audioFilename);
        fs.writeFileSync(audioPath, body);
      } catch {
        res.status(500).json({ error: 'Falha ao gravar arquivo no armazenamento.' });
        return;
      }

      const parsedParts = parseFilenameParts(originalName);
      const title = sanitizeText(meta.title, parsedParts.title, 140);
      const artist = sanitizeText(meta.artist, parsedParts.artist, 100);
      const album = sanitizeText(meta.album, 'Minha Biblioteca', 120);
      const duration =
        typeof meta.duration === 'number' && Number.isFinite(meta.duration) && meta.duration > 0
          ? meta.duration
          : 0;
      const accentColor = sanitizeText(meta.accentColor, '#38bdf8', 24);

      const newRecord: StoredTrackRecord = {
        id,
        title,
        artist,
        album,
        subtitle: `${artist} · ${format}`,
        duration,
        fileSize: body.length,
        format,
        mimeType: mime,
        audioFilename,
        isSaved: true,
        downloadedAt: Date.now(),
        playCount: 0,
        accentColor,
        sourcePlatform: 'upload',
      };

      const records = readTracksIndex();
      records.unshift(newRecord);
      writeTracksIndex(records);

      // Run Gemini vocal-to-lyrics sync asynchronously so uploads enter the library immediately
      if (body.length <= 20 * 1024 * 1024) {
        startBackgroundAiSync(id);
      }

      const wantsStream = req.query.stream === '1';
      if (wantsStream) {
        res.status(200);
        res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.flushHeaders();
        safeWriteNdjson(res, { phase: 'hosted' });
        safeWriteNdjson(res, { phase: 'ready', track: toClientTrack(newRecord) });
        safeEndResponse(res);
        return;
      }

      res.status(201).json({ track: toClientTrack(newRecord) });
    }
  );

  // Download audio from external platforms / YouTube video links / direct links safely into backend storage
  app.post(
    '/api/tracks/import-url',
    express.json({ limit: '128kb' }),
    async (req: Request, res: Response) => {
      const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
      if (!rawUrl) {
        res.status(400).json({ error: 'Informe o link do áudio para baixar.' });
        return;
      }

      const wantsStream = req.query.stream === '1';

      // Seamlessly import YouTube video links if pasted into the URL downloader
      const ytId = extractYoutubeVideoIdFromUrl(rawUrl);
      if (ytId) {
        await importYoutubeTrackInternal({
          youtubeId: ytId,
          title: req.body?.title,
          artist: req.body?.artist,
          wantsStream,
          res,
        });
        return;
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 55000);
      let streamStarted = false;

      try {
        await assertSafeRemoteUrl(rawUrl);

        const { response: upstream, finalUrl } = await fetchWithSafeRedirects(rawUrl, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'VeloceMusicDownloader/1.0',
            Accept: 'audio/*,application/octet-stream;q=0.9,*/*;q=0.5',
          },
        });

        if (!upstream.ok) {
          try {
            await upstream.body?.cancel();
          } catch {
            // ignore
          }
          res.status(400).json({
            error: `O servidor externo respondeu com erro ${upstream.status}.`,
          });
          return;
        }

        const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
        if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
          try {
            await upstream.body?.cancel();
          } catch {
            // ignore
          }
          res.status(400).json({
            error:
              'Este link aponta para uma página web e não para o arquivo de áudio direto (.mp3, .wav, .m4a). Use um link do YouTube ou envie o arquivo do aparelho.',
          });
          return;
        }

        const contentLen = Number(upstream.headers.get('content-length') || 0);
        if (contentLen > MAX_REMOTE_DOWNLOAD_BYTES) {
          try {
            await upstream.body?.cancel();
          } catch {
            // ignore
          }
          res.status(413).json({ error: 'O arquivo excede o limite de 50 MB.' });
          return;
        }

        if (!upstream.body) {
          res.status(400).json({ error: 'Resposta sem conteúdo de áudio.' });
          return;
        }

        const chunks: Uint8Array[] = [];
        let total = 0;
        let lastSentPct = -1;

        const beginStream = () => {
          if (!wantsStream || streamStarted || res.writableEnded || res.destroyed) return;
          streamStarted = true;
          res.status(200);
          res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache, no-transform');
          res.flushHeaders();
          safeWriteNdjson(res, { phase: 'downloading', percent: 0 });
        };

        if (wantsStream) {
          beginStream();
        }

        const reader = upstream.body.getReader();
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              total += value.byteLength;
              if (total > MAX_REMOTE_DOWNLOAD_BYTES) {
                await reader.cancel();
                if (streamStarted) {
                  safeWriteNdjson(res, { phase: 'error', error: 'O arquivo excede o limite de 50 MB.' });
                  safeEndResponse(res);
                } else {
                  res.status(413).json({ error: 'O arquivo excede o limite de 50 MB.' });
                }
                return;
              }
              chunks.push(value);
              if (streamStarted && contentLen > 0) {
                const pct = Math.min(99, Math.round((total / contentLen) * 100));
                if (pct - lastSentPct >= 5) {
                  lastSentPct = pct;
                  safeWriteNdjson(res, { phase: 'downloading', percent: pct });
                }
              }
            }
          }
        } finally {
          reader.releaseLock();
        }

        const buffer = Buffer.concat(chunks);
        if (buffer.length < 1024) {
          if (streamStarted) {
            safeWriteNdjson(res, { phase: 'error', error: 'O arquivo baixado está vazio ou corrompido.' });
            safeEndResponse(res);
          } else {
            res.status(400).json({ error: 'O arquivo baixado está vazio ou corrompido.' });
          }
          return;
        }

        const rawName = safeDecodeFilenameSegment(
          finalUrl.pathname.split('/').pop() || 'musica_baixada.mp3'
        );
        const { ext, format, mime } = inferFormatAndExt(rawName, contentType);
        const id = `trk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const audioFilename = `${id}${ext}`;
        const audioPath = safeJoin(AUDIO_DIR, audioFilename);
        fs.writeFileSync(audioPath, buffer);

        const parsedParts = parseFilenameParts(rawName);
        const title = sanitizeText(req.body?.title, parsedParts.title, 140);
        const artist = sanitizeText(req.body?.artist, parsedParts.artist, 100);

        const newRecord: StoredTrackRecord = {
          id,
          title,
          artist,
          album: 'Downloads de Outras Plataformas',
          subtitle: `${artist} · ${format}`,
          duration: 0,
          fileSize: buffer.length,
          format,
          mimeType: mime,
          audioFilename,
          isSaved: true,
          downloadedAt: Date.now(),
          playCount: 0,
          accentColor: '#38bdf8',
          sourceUrl: finalUrl.toString(),
          sourcePlatform: 'url',
        };

        const records = readTracksIndex();
        records.unshift(newRecord);
        writeTracksIndex(records);

        if (buffer.length <= 20 * 1024 * 1024) {
          startBackgroundAiSync(id);
        }

        if (streamStarted) {
          safeWriteNdjson(res, { phase: 'hosted' });
          safeWriteNdjson(res, { phase: 'ready', track: toClientTrack(newRecord) });
          safeEndResponse(res);
          return;
        }

        res.status(201).json({ track: toClientTrack(newRecord) });
      } catch (err) {
        const errorMsg =
          err instanceof Error && err.name === 'AbortError'
            ? 'Tempo limite excedido ao baixar o áudio.'
            : err instanceof Error
              ? err.message
              : 'Não foi possível baixar o áudio deste link.';
        if (res.headersSent) {
          safeWriteNdjson(res, { phase: 'error', error: errorMsg });
          safeEndResponse(res);
        } else {
          res.status(400).json({ error: errorMsg });
        }
      } finally {
        clearTimeout(timeout);
      }
    }
  );

  // Update track metadata, saved flag, duration, or cover image
  app.patch(
    '/api/tracks/:id',
    express.json({ limit: '6mb' }),
    (req: Request, res: Response) => {
      const id = String(req.params.id || '');
      const records = readTracksIndex();
      const idx = records.findIndex((t) => t.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Faixa não encontrada.' });
        return;
      }

      const current = records[idx];
      const nextTitle =
        typeof req.body?.title === 'string'
          ? sanitizeText(req.body.title, current.title, 140)
          : current.title;
      const nextArtist =
        typeof req.body?.artist === 'string'
          ? sanitizeText(req.body.artist, current.artist, 100)
          : current.artist;
      const nextAlbum =
        typeof req.body?.album === 'string'
          ? sanitizeText(req.body.album, current.album, 120)
          : current.album;
      const nextSaved =
        typeof req.body?.isSaved === 'boolean' ? req.body.isSaved : current.isSaved;
      const nextDuration =
        typeof req.body?.duration === 'number' && Number.isFinite(req.body.duration) && req.body.duration > 0
          ? req.body.duration
          : current.duration;
      const nextLyrics =
        typeof req.body?.lyricsLrc === 'string'
          ? req.body.lyricsLrc.slice(0, 60000)
          : current.lyricsLrc;

      let coverFilename = current.coverFilename;
      if (typeof req.body?.coverDataUrl === 'string' && req.body.coverDataUrl.startsWith('data:image/')) {
        const parsedImg = parseDataUrlImage(req.body.coverDataUrl);
        if (parsedImg) {
          if (coverFilename) {
            try {
              const oldPath = safeJoin(COVERS_DIR, coverFilename);
              if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
            } catch {
              // ignore cleanup
            }
          }
          coverFilename = `${id}_${Date.now()}${parsedImg.ext}`;
          const newCoverPath = safeJoin(COVERS_DIR, coverFilename);
          fs.writeFileSync(newCoverPath, parsedImg.buffer);
        }
      }

      const isRecordPlay = req.body?.recordPlay === true;
      const nextPlayCount = isRecordPlay
        ? (typeof current.playCount === 'number' ? current.playCount : 0) + 1
        : current.playCount;
      const nextLastPlayedAt = isRecordPlay ? Date.now() : current.lastPlayedAt;

      const updated: StoredTrackRecord = {
        ...current,
        title: nextTitle,
        artist: nextArtist,
        album: nextAlbum,
        subtitle: `${nextArtist} · ${current.format}`,
        isSaved: nextSaved,
        duration: nextDuration,
        playCount: nextPlayCount,
        lastPlayedAt: nextLastPlayedAt,
        lyricsLrc: nextLyrics,
        lyricsSource:
          typeof req.body?.lyricsLrc === 'string' ? 'user_provided' : current.lyricsSource,
        lyricsStatus: hasSyncedTimestamps(nextLyrics) ? 'synced' : current.lyricsStatus,
        coverFilename,
      };

      records[idx] = updated;
      writeTracksIndex(records);

      // If user edited plain lyrics without timestamps, automatically align them with AI
      if (
        typeof req.body?.lyricsLrc === 'string' &&
        nextLyrics &&
        nextLyrics.trim().length > 0 &&
        !hasSyncedTimestamps(nextLyrics)
      ) {
        void runAiSyncForTrack(id, nextLyrics, undefined, 'user_provided');
      }

      res.json({ track: toClientTrack(updated) });
    }
  );

  // Delete track and its stored files
  app.delete('/api/tracks/:id', (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    const records = readTracksIndex();
    const target = records.find((t) => t.id === id);
    if (!target) {
      res.status(404).json({ error: 'Faixa não encontrada.' });
      return;
    }

    try {
      const audioPath = safeJoin(AUDIO_DIR, target.audioFilename);
      if (fs.existsSync(audioPath)) fs.unlinkSync(audioPath);
      if (target.coverFilename) {
        const coverPath = safeJoin(COVERS_DIR, target.coverFilename);
        if (fs.existsSync(coverPath)) fs.unlinkSync(coverPath);
      }
    } catch {
      // ignore missing file cleanup
    }

    cancelResearchForTrack(id);
    latestResearchByTrackId.delete(id);

    const nextRecords = records.filter((t) => t.id !== id);
    writeTracksIndex(nextRecords);
    res.json({ ok: true });
  });

  // ============================================================================
  // Smart Lyrics Researcher (Deezer -> Audius -> LRCLIB -> Google Search -> URL Context -> Gemini Fallback)
  // ============================================================================
  app.post(
    '/api/tracks/:id/research-lyrics',
    express.json({ limit: '128kb' }),
    async (req: Request, res: Response) => {
      const id = String(req.params.id || '').trim().slice(0, 160);
      if (!id) {
        res.status(400).json({ error: 'ID de faixa inválido.' });
        return;
      }

      const cancelPreviousTrackId =
        typeof req.body?.cancelPreviousTrackId === 'string'
          ? req.body.cancelPreviousTrackId.trim().slice(0, 160)
          : undefined;
      const force = req.body?.force === true;

      const records = readTracksIndex();
      const hostedTrack = records.find((t) => t.id === id);

      if (cancelPreviousTrackId && cancelPreviousTrackId !== id) {
        cancelResearchForTrack(cancelPreviousTrackId);
      }

      // If hosted track already has synced lyrics and not forcing refresh, return immediately
      if (hostedTrack && !force && hasSyncedTimestamps(hostedTrack.lyricsLrc)) {
        res.json({
          status: 'already_synced',
          track: toClientTrack(hostedTrack),
          lyricsLrc: hostedTrack.lyricsLrc,
          synced: true,
          lyricsSource: hostedTrack.lyricsSource,
          research: hostedTrack.lyricsResearch || latestResearchByTrackId.get(id),
        });
        return;
      }

      const title = sanitizeText(
        req.body?.title || hostedTrack?.title,
        '',
        180
      );
      const artist = sanitizeText(
        req.body?.artist || hostedTrack?.artist,
        '',
        140
      );
      const album = sanitizeText(
        req.body?.album || hostedTrack?.album,
        '',
        140
      );
      const duration =
        typeof req.body?.duration === 'number' &&
        Number.isFinite(req.body.duration) &&
        req.body.duration > 0
          ? req.body.duration
          : hostedTrack?.duration;

      if (!title) {
        res.status(400).json({ error: 'Informe o título da música para pesquisar a letra.' });
        return;
      }

      // Cancel research immediately if client closes connection before completion
      let clientDisconnected = false;
      const onClose = () => {
        if (!res.writableEnded) {
          clientDisconnected = true;
          cancelResearchForTrack(id);
        }
      };
      req.on('aborted', onClose);

      try {
        const outcome = await runResearchThenSyncForTrack({
          trackId: id,
          hostedTrack,
          title,
          artist,
          album,
          duration,
          forceRefresh: force,
          cancelPreviousTrackId,
        });

        if (clientDisconnected || res.writableEnded) return;

        res.json({
          status: outcome.status,
          track: outcome.track ? toClientTrack(outcome.track) : undefined,
          lyricsLrc: outcome.lyricsLrc,
          synced: outcome.synced,
          lyricsSource: outcome.lyricsSource,
          research: outcome.research,
          message: outcome.message,
        });
      } catch (err) {
        if (clientDisconnected || res.writableEnded) return;
        res.status(500).json({
          status: 'error',
          error:
            err instanceof Error
              ? err.message
              : 'Erro inesperado ao pesquisar letras.',
        });
      } finally {
        req.off('aborted', onClose);
      }
    }
  );

  app.post(
    '/api/lyrics/research/cancel',
    express.json({ limit: '32kb' }),
    (req: Request, res: Response) => {
      const trackId =
        typeof req.body?.trackId === 'string' && req.body.trackId.trim()
          ? req.body.trackId.trim().slice(0, 160)
          : undefined;
      const cancelled = cancelResearchForTrack(trackId);
      res.json({ ok: true, cancelled });
    }
  );

  app.get('/api/tracks/:id/lyrics-research', (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim().slice(0, 160);
    const hostedTrack = readTracksIndex().find((t) => t.id === id);
    const research =
      hostedTrack?.lyricsResearch || latestResearchByTrackId.get(id) || null;
    res.json({
      trackId: id,
      isResearching: researchingTrackIds.has(id),
      isSyncing: syncingTrackIds.has(id),
      lyricsSource: hostedTrack?.lyricsSource || null,
      hasSyncedLyrics: hasSyncedTimestamps(hostedTrack?.lyricsLrc),
      research,
    });
  });

  // ============================================================================
  // Saved Playlists & Albums + AI Music Curator Assistant
  // ============================================================================
  app.get('/api/playlists', (_req: Request, res: Response) => {
    const playlists = readPlaylistsIndex().sort(
      (a, b) => b.updatedAt - a.updatedAt
    );
    res.json({ playlists });
  });

  app.post(
    '/api/playlists',
    express.json({ limit: '512kb' }),
    (req: Request, res: Response) => {
      try {
        const playlist = createPlaylistRecord({
          kind: req.body?.kind,
          title: req.body?.title,
          subtitle: req.body?.subtitle,
          artistFocus: req.body?.artistFocus,
          description: req.body?.description,
          coverUrl: req.body?.coverUrl,
          accentColor: req.body?.accentColor,
          tracks: req.body?.tracks,
        });
        res.status(201).json({ playlist });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Não foi possível salvar esta playlist.',
        });
      }
    }
  );

  app.patch(
    '/api/playlists/:id',
    express.json({ limit: '512kb' }),
    (req: Request, res: Response) => {
      const id = String(req.params.id || '');
      const updated = updatePlaylistRecord(id, {
        title: req.body?.title,
        subtitle: req.body?.subtitle,
        description: req.body?.description,
        tracks: req.body?.tracks,
      });
      if (!updated) {
        res.status(404).json({ error: 'Playlist não encontrada.' });
        return;
      }
      res.json({ playlist: updated });
    }
  );

  app.delete('/api/playlists/:id', (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    const removed = deletePlaylistRecord(id);
    if (!removed) {
      res.status(404).json({ error: 'Playlist não encontrada.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post(
    '/api/ai/music-assistant',
    express.json({ limit: '512kb' }),
    async (req: Request, res: Response) => {
      const rawMessage =
        typeof req.body?.message === 'string' ? req.body.message.trim() : '';
      if (!rawMessage) {
        res.status(400).json({
          error: 'Digite um pedido musical para o assistente.',
        });
        return;
      }

      const previousInteractionId =
        typeof req.body?.previousInteractionId === 'string' &&
        req.body.previousInteractionId.trim()
          ? req.body.previousInteractionId.trim().slice(0, 200)
          : undefined;

      let nowPlaying: NowPlayingContext | null = null;
      if (req.body?.nowPlaying && typeof req.body.nowPlaying === 'object') {
        const np = req.body.nowPlaying as Record<string, unknown>;
        if (typeof np.title === 'string' && np.title.trim()) {
          nowPlaying = {
            id: typeof np.id === 'string' ? np.id.slice(0, 100) : '',
            title: np.title.slice(0, 140),
            artist:
              typeof np.artist === 'string'
                ? np.artist.slice(0, 120)
                : 'Artista',
            album:
              typeof np.album === 'string' ? np.album.slice(0, 120) : '',
            sourcePlatform:
              typeof np.sourcePlatform === 'string'
                ? np.sourcePlatform.slice(0, 32)
                : undefined,
            lyricsPreview:
              typeof np.lyricsPreview === 'string'
                ? np.lyricsPreview.slice(0, 800)
                : undefined,
          };
        }
      }

      const activeQueue = sanitizePlaylistTracks(req.body?.activeQueue);
      const localTracks = readTracksIndex().map((r) => ({
        id: r.id,
        title: r.title,
        artist: r.artist,
        album: r.album,
        duration: r.duration,
        coverUrl: r.coverFilename
          ? `/api/tracks/${encodeURIComponent(r.id)}/cover?v=${encodeURIComponent(r.coverFilename)}`
          : '',
        audioUrl: `/api/tracks/${encodeURIComponent(r.id)}/audio`,
        isSaved: r.isSaved,
        youtubeId: r.youtubeId,
        lyricsLrc: r.lyricsLrc,
        accentColor: r.accentColor,
      }));
      const savedPlaylists = readPlaylistsIndex();

      try {
        const result = await runMusicAiAssistant({
          ai: getGeminiClient(),
          externalAiConfig: getExternalMusicAiConfig(),
          message: rawMessage.slice(0, 2000),
          previousInteractionId,
          nowPlaying,
          activeQueue,
          localTracks,
          savedPlaylists,
        });
        res.json(result);
      } catch (err) {
        console.error(
          'AI Music Assistant fallback error:',
          err instanceof Error ? err.message : 'unknown'
        );
        res.status(200).json({
          reply:
            'Não consegui completar essa busca agora. Tente pedir pelo nome de um artista, música ou álbum.',
          curatedCollection: null,
          playerActions: [],
          sources: [],
        });
      }
    }
  );

  const findCompiledAndroidApk = (): { filePath: string; baseDir: string } | null => {
    const releaseBundleDir = path.resolve(__dirname, 'android-release');
    const bundledApk = path.resolve(releaseBundleDir, 'melodify.apk');
    const androidStorageDir = path.resolve(STORAGE_ROOT, 'android');
    const explicitApk = path.resolve(androidStorageDir, 'melodify.apk');
    const releaseDir = path.resolve(
      __dirname,
      'android-native',
      'app',
      'build',
      'outputs',
      'apk',
      'release'
    );
    const debugDir = path.resolve(
      __dirname,
      'android-native',
      'app',
      'build',
      'outputs',
      'apk',
      'debug'
    );

    const checkFile = (candidate: string, allowedDir: string): boolean => {
      try {
        const resolvedBase = path.resolve(allowedDir);
        const resolvedCandidate = path.resolve(candidate);
        if (!resolvedCandidate.startsWith(resolvedBase + path.sep)) return false;
        if (!resolvedCandidate.toLowerCase().endsWith('.apk')) return false;
        const stat = fs.statSync(resolvedCandidate);
        if (!stat.isFile() || stat.size <= 0) return false;
        const realBase = fs.realpathSync(resolvedBase);
        const realCandidate = fs.realpathSync(resolvedCandidate);
        return realCandidate.startsWith(realBase + path.sep);
      } catch {
        return false;
      }
    };

    if (checkFile(bundledApk, releaseBundleDir)) {
      return { filePath: bundledApk, baseDir: releaseBundleDir };
    }

    if (checkFile(explicitApk, androidStorageDir)) {
      return { filePath: explicitApk, baseDir: androidStorageDir };
    }

    for (const dir of [releaseDir, debugDir]) {
      try {
        if (!fs.existsSync(dir)) continue;
        const entries = fs.readdirSync(dir).sort();
        for (const entry of entries) {
          const full = path.resolve(dir, entry);
          if (checkFile(full, dir)) {
            return { filePath: full, baseDir: dir };
          }
        }
      } catch {
        // Skip unreadable build directory
      }
    }

    return null;
  };

  app.get('/api/android/apk/status', (_req: Request, res: Response) => {
    const found = findCompiledAndroidApk();
    res.setHeader('Cache-Control', 'no-store');
    if (!found) {
      res.status(200).json({
        available: false,
        message: 'O APK nativo ainda não foi compilado neste servidor.',
        workflowPath: '.github/workflows/build-android-apk.yml',
        projectPath: 'android-native/',
        dropPath: 'android-release/melodify.apk',
      });
      return;
    }

    let sizeBytes = 0;
    try {
      sizeBytes = fs.statSync(found.filePath).size;
    } catch {
      sizeBytes = 0;
    }

    res.status(200).json({
      available: true,
      fileName: 'melodify-android.apk',
      sizeBytes,
    });
  });

  app.get('/api/android/apk', (_req: Request, res: Response) => {
    const found = findCompiledAndroidApk();
    if (!found) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({
        available: false,
        message: 'O APK nativo ainda não foi compilado neste servidor.',
        workflowPath: '.github/workflows/build-android-apk.yml',
        projectPath: 'android-native/',
        dropPath: 'android-release/melodify.apk',
      });
      return;
    }

    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="melodify-android.apk"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(found.filePath, (err) => {
      if (err && !res.headersSent) {
        res.status(500).json({
          available: false,
          message: 'Não foi possível enviar o arquivo APK agora.',
        });
      }
    });
  });

  app.get('/api/android/project', (_req: Request, res: Response) => {
    const androidDir = path.resolve(__dirname, 'android-native');
    const workflowFile = path.resolve(__dirname, '.github', 'workflows', 'build-android-apk.yml');
    if (!fs.existsSync(androidDir)) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(404).json({
        error: 'Projeto Android nativo não encontrado.',
      });
      return;
    }

    const targets = ['android-native'];
    if (fs.existsSync(workflowFile)) {
      targets.push('.github/workflows/build-android-apk.yml');
    }

    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Disposition', 'attachment; filename="melodify-android-native.tar.gz"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');

    const tarProc = spawn('tar', ['-czf', '-', '-C', __dirname, ...targets], {
      shell: false,
      stdio: ['ignore', 'pipe', 'ignore'],
    });

    res.on('close', () => {
      if (!res.writableEnded && !tarProc.killed && tarProc.exitCode === null) {
        tarProc.kill('SIGTERM');
      }
    });

    tarProc.on('error', () => {
      if (!res.headersSent) {
        res.status(500).json({ error: 'Não foi possível empacotar o projeto Android.' });
      } else {
        res.destroy();
      }
    });

    tarProc.on('close', (code) => {
      if (code !== 0 && !res.headersSent) {
        res.status(500).json({ error: 'Falha ao empacotar o projeto Android.' });
      }
    });

    tarProc.stdout.pipe(res);
  });

  // Clean up any orphaned service worker cached in users' browsers from the removed PWA build.
  const swCleanupScript = [
    "self.addEventListener('install', () => { self.skipWaiting(); });",
    "self.addEventListener('activate', (event) => {",
    '  event.waitUntil((async () => {',
    "    if (typeof caches !== 'undefined') {",
    '      const keys = await caches.keys();',
    '      await Promise.all(keys.map((k) => caches.delete(k)));',
    '    }',
    '    await self.registration.unregister();',
    "    const clients = await self.clients.matchAll({ type: 'window' });",
    '    for (const client of clients) {',
    "      if ('navigate' in client) {",
    '        await client.navigate(client.url);',
    '      }',
    '    }',
    '  })());',
    '});',
  ].join('\n');

  app.get('/sw.js', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(swCleanupScript);
  });

  app.get('/registerSW.js', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send('/* Service worker removed */');
  });

  app.get('/manifest.webmanifest', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.status(410).end();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      uptimeSec: Math.round(process.uptime()),
      tracksCount: readTracksIndex().length,
      playlistsCount: readPlaylistsIndex().length,
      apkAvailable: Boolean(findCompiledAndroidApk()),
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    process.env.DISABLE_HMR = 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });

    // Vite 8's /@vite/client unconditionally calls transport.connect(...) on port 24678
    // even when hmr is false in middlewareMode. Stub out only that call while keeping
    // updateStyle / removeStyle / createHotContext / injectQuery / ErrorOverlay intact.
    let patchedViteClient: string | null = null;
    app.get('/@vite/client', async (_req: Request, res: Response, next: NextFunction) => {
      try {
        if (!patchedViteClient) {
          const transformed = await vite.transformRequest('/@vite/client');
          if (!transformed?.code) {
            return next();
          }
          patchedViteClient = transformed.code.replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR disabled */'
          );
        }
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patchedViteClient);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const assetsDir = path.resolve(distDir, 'assets');
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          const resolved = path.resolve(filePath);
          if (resolved.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          } else if (resolved.startsWith(assetsDir + path.sep)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('/{*splat}', (req: Request, res: Response) => {
      if (req.path.startsWith('/assets/')) {
        res.status(404).end();
        return;
      }
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Return clean JSON errors for API routes (e.g. malformed JSON body, payload > limit)
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    if (req.path.startsWith('/api/')) {
      const e = err as { status?: number; type?: string; message?: string };
      if (e?.type === 'entity.too.large' || e?.status === 413) {
        res.status(413).json({ error: 'O arquivo ou requisição excede o limite permitido.' });
        return;
      }
      if (e?.type === 'entity.parse.failed' || e?.status === 400) {
        res.status(400).json({ error: 'Requisição inválida.' });
        return;
      }
      console.error('[API Error]', req.method, req.path, e?.message || 'unknown');
      res.status(500).json({ error: 'Erro interno temporário do servidor. Tente novamente.' });
      return;
    }
    next(err);
  });

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Veloce Music server listening on http://0.0.0.0:${PORT}`);
    // Automatically synchronize all already-hosted tracks that don't have synced lyrics yet
    void syncPendingHostedTracks();
  });

  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;

  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 4000).unref();
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

process.on('unhandledRejection', (reason) => {
  console.error('[UnhandledRejection]', reason instanceof Error ? reason.message : reason);
});

process.on('uncaughtException', (err) => {
  console.error('[UncaughtException]', err.message);
});

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
