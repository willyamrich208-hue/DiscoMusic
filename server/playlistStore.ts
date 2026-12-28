import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STORAGE_ROOT = path.resolve(__dirname, '..', 'storage');
const PLAYLISTS_FILE = path.resolve(STORAGE_ROOT, 'playlists.json');

fs.mkdirSync(STORAGE_ROOT, { recursive: true });

export interface PlaylistTrackItem {
  id: string;
  sourcePlatform: 'local' | 'youtube';
  sourceId: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  coverUrl: string;
  audioUrl: string;
  permalink?: string;
  note?: string;
}

export interface SavedPlaylistRecord {
  id: string;
  kind: 'playlist' | 'album';
  title: string;
  subtitle: string;
  artistFocus?: string;
  description: string;
  coverUrl: string;
  accentColor: string;
  tracks: PlaylistTrackItem[];
  createdAt: number;
  updatedAt: number;
}

function sanitizeShortText(val: unknown, fallback: string, maxLen = 140): string {
  if (typeof val !== 'string') return fallback;
  const cleaned = val.replace(/[\r\n\t]+/g, ' ').trim();
  return cleaned ? cleaned.slice(0, maxLen) : fallback;
}

export function sanitizePlaylistTracks(raw: unknown): PlaylistTrackItem[] {
  if (!Array.isArray(raw)) return [];
  const out: PlaylistTrackItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const t = item as Record<string, unknown>;
    if (t['sourcePlatform'] === 'deezer' || t['sourcePlatform'] === 'audius') {
      continue;
    }
    const sourcePlatform: 'local' | 'youtube' =
      t['sourcePlatform'] === 'youtube' ? 'youtube' : 'local';
    const sourceId = sanitizeShortText(t['sourceId'], '', 80);
    const id = sanitizeShortText(
      t['id'],
      sourcePlatform === 'local' ? sourceId : `${sourcePlatform}_${sourceId}`,
      100
    );
    const title = sanitizeShortText(t['title'], '', 160);
    const audioUrl = sanitizeShortText(t['audioUrl'], '', 400);
    if (!id || !sourceId || !title || !audioUrl.startsWith('/api/')) continue;

    const note =
      typeof t['note'] === 'string' && t['note'].trim()
        ? sanitizeShortText(t['note'], '', 160)
        : undefined;

    out.push({
      id,
      sourcePlatform,
      sourceId,
      title,
      artist: sanitizeShortText(t['artist'], 'Artista', 120),
      album: sanitizeShortText(t['album'], 'Coletânea', 140),
      duration:
        typeof t['duration'] === 'number' && Number.isFinite(t['duration']) && t['duration'] >= 0
          ? Math.round(t['duration'])
          : 0,
      coverUrl:
        typeof t['coverUrl'] === 'string' &&
        (t['coverUrl'].startsWith('https://') || t['coverUrl'].startsWith('/api/'))
          ? t['coverUrl'].slice(0, 500)
          : '',
      audioUrl,
      permalink:
        typeof t['permalink'] === 'string' && t['permalink'].startsWith('https://')
          ? t['permalink'].slice(0, 400)
          : undefined,
      note,
    });
  }
  return out.slice(0, 120);
}

export function readPlaylistsIndex(): SavedPlaylistRecord[] {
  try {
    if (!fs.existsSync(PLAYLISTS_FILE)) return [];
    const raw = fs.readFileSync(PLAYLISTS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedPlaylistRecord[]) : [];
  } catch {
    return [];
  }
}

export function writePlaylistsIndex(records: SavedPlaylistRecord[]): void {
  const tmpFile = `${PLAYLISTS_FILE}.${process.pid}.${Date.now()}.${Math.random()
    .toString(36)
    .slice(2, 8)}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(records, null, 2), 'utf-8');
  fs.renameSync(tmpFile, PLAYLISTS_FILE);
}

export function createPlaylistRecord(input: {
  kind?: unknown;
  title?: unknown;
  subtitle?: unknown;
  artistFocus?: unknown;
  description?: unknown;
  coverUrl?: unknown;
  accentColor?: unknown;
  tracks?: unknown;
}): SavedPlaylistRecord {
  const tracks = sanitizePlaylistTracks(input.tracks);
  if (tracks.length === 0) {
    throw new Error('A playlist precisa ter pelo menos uma faixa válida.');
  }

  const kind: 'playlist' | 'album' = input.kind === 'album' ? 'album' : 'playlist';
  const now = Date.now();
  const id = `pl_${now}_${Math.random().toString(36).slice(2, 8)}`;
  const rawCover =
    typeof input.coverUrl === 'string' &&
    (input.coverUrl.startsWith('https://') || input.coverUrl.startsWith('/api/'))
      ? input.coverUrl.slice(0, 500)
      : '';
  const coverUrl = rawCover || tracks.find((t) => t.coverUrl)?.coverUrl || '';

  const title = sanitizeShortText(
    input.title,
    kind === 'album' ? 'Álbum Salvo' : 'Minha Playlist',
    140
  );
  const trackSignature = tracks
    .map((t) => `${t.sourcePlatform}:${t.sourceId}`)
    .join('|');

  const all = readPlaylistsIndex();
  const existing = all.find(
    (p) =>
      p.kind === kind &&
      p.title.trim().toLowerCase() === title.trim().toLowerCase() &&
      p.tracks.map((t) => `${t.sourcePlatform}:${t.sourceId}`).join('|') ===
        trackSignature
  );
  if (existing) {
    return existing;
  }

  const record: SavedPlaylistRecord = {
    id,
    kind,
    title,
    subtitle: sanitizeShortText(
      input.subtitle,
      `${tracks.length} ${tracks.length === 1 ? 'faixa' : 'faixas'}`,
      160
    ),
    artistFocus:
      typeof input.artistFocus === 'string' && input.artistFocus.trim()
        ? sanitizeShortText(input.artistFocus, '', 120)
        : undefined,
    description: sanitizeShortText(input.description, '', 500),
    coverUrl,
    accentColor: sanitizeShortText(input.accentColor, '#3898FF', 24),
    tracks,
    createdAt: now,
    updatedAt: now,
  };

  all.unshift(record);
  writePlaylistsIndex(all);
  return record;
}

export function updatePlaylistRecord(
  id: string,
  updates: {
    title?: unknown;
    subtitle?: unknown;
    description?: unknown;
    tracks?: unknown;
  }
): SavedPlaylistRecord | null {
  const all = readPlaylistsIndex();
  const idx = all.findIndex((p) => p.id === id);
  if (idx === -1) return null;

  const current = all[idx];
  const nextTracks =
    updates.tracks !== undefined ? sanitizePlaylistTracks(updates.tracks) : current.tracks;

  const next: SavedPlaylistRecord = {
    ...current,
    title:
      updates.title !== undefined
        ? sanitizeShortText(updates.title, current.title, 140)
        : current.title,
    subtitle:
      updates.subtitle !== undefined
        ? sanitizeShortText(updates.subtitle, current.subtitle, 160)
        : current.subtitle,
    description:
      updates.description !== undefined
        ? sanitizeShortText(updates.description, current.description, 500)
        : current.description,
    tracks: nextTracks,
    coverUrl:
      current.coverUrl || nextTracks.find((t) => t.coverUrl)?.coverUrl || '',
    updatedAt: Date.now(),
  };

  all[idx] = next;
  writePlaylistsIndex(all);
  return next;
}

export function deletePlaylistRecord(id: string): boolean {
  const all = readPlaylistsIndex();
  const filtered = all.filter((p) => p.id !== id);
  if (filtered.length === all.length) return false;
  writePlaylistsIndex(filtered);
  return true;
}
