import { HostingPhaseId, MusicTrack } from '../types/music';
import {
  YouTubeExploreResult,
  YouTubeResolvedResult,
  YouTubeStatus,
  YouTubeTrackItem,
} from '../types/youtube';
import { generateFallbackCover } from './audioMetadata';

export function youtubeTrackToPreviewTrack(item: YouTubeTrackItem): MusicTrack {
  const coverUrl =
    item.coverUrl || generateFallbackCover(item.title, item.artist).coverUrl;
  return {
    id: `youtube_${item.id}`,
    title: item.title,
    artist: item.artist,
    album: item.album || 'YouTube Music',
    subtitle: `${item.artist} · YouTube`,
    duration: item.duration || 0,
    fileSize: 0,
    format: 'YOUTUBE',
    coverUrl,
    audioUrl:
      item.streamUrl || `/api/youtube/tracks/${encodeURIComponent(item.id)}/stream`,
    isStarter: false,
    isSaved: false,
    downloadedAt: Date.now(),
    playCount: 0,
    accentColor: '#EFF266',
    sourceUrl: item.link,
    sourcePlatform: 'youtube',
    youtubeId: item.id,
  };
}

export async function fetchYouTubeStatus(): Promise<YouTubeStatus> {
  const res = await fetch('/api/youtube/status', { cache: 'no-store' });
  if (!res.ok) {
    return { configured: false };
  }
  const data = (await res.json().catch(() => ({}))) as Partial<YouTubeStatus>;
  return { configured: Boolean(data.configured) };
}

export async function fetchYouTubeExplore(params?: {
  query?: string;
  genreId?: string;
  limit?: number;
}): Promise<YouTubeExploreResult> {
  const sp = new URLSearchParams();
  if (params?.query?.trim()) sp.set('q', params.query.trim());
  if (params?.genreId && params.genreId !== 'all') {
    sp.set('genreId', params.genreId);
  }
  if (params?.limit) sp.set('limit', String(params.limit));

  const res = await fetch(`/api/youtube/explore?${sp.toString()}`, {
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => ({}))) as Partial<YouTubeExploreResult> & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(
      data.error || 'Não foi possível carregar as músicas do YouTube.'
    );
  }
  return {
    tracks: Array.isArray(data.tracks) ? data.tracks : [],
    playlists: Array.isArray(data.playlists) ? data.playlists : [],
    albums: Array.isArray(data.albums) ? data.albums : [],
    genres: Array.isArray(data.genres) ? data.genres : [],
    mode: data.mode === 'search' ? 'search' : 'charts',
    apiKeyConfigured: Boolean(data.apiKeyConfigured),
  };
}

export async function fetchYouTubeCollectionTracks(
  playlistId: string
): Promise<YouTubeTrackItem[]> {
  const res = await fetch(
    `/api/youtube/collections/${encodeURIComponent(playlistId)}/tracks`,
    { cache: 'no-store' }
  );
  const data = (await res.json().catch(() => ({}))) as {
    tracks?: YouTubeTrackItem[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Não foi possível abrir esta seleção.');
  }
  return Array.isArray(data.tracks) ? data.tracks : [];
}

export async function resolveYouTubeInput(
  input: string
): Promise<YouTubeResolvedResult> {
  const res = await fetch(
    `/api/youtube/resolve?input=${encodeURIComponent(input.trim())}`,
    { cache: 'no-store' }
  );
  const data = (await res.json().catch(() => ({}))) as Partial<YouTubeResolvedResult> & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(
      data.error || 'Não foi possível localizar esse link no YouTube.'
    );
  }
  return {
    kind: data.kind === 'track' || data.kind === 'playlist' ? data.kind : 'search',
    title: data.title || 'Seleção YouTube',
    subtitle: data.subtitle || 'YouTube Music',
    coverUrl: data.coverUrl || '',
    tracks: Array.isArray(data.tracks) ? data.tracks : [],
    playlists: Array.isArray(data.playlists) ? data.playlists : [],
    albums: Array.isArray(data.albums) ? data.albums : [],
  };
}

export interface YouTubeImportProgressUpdate {
  phase: HostingPhaseId;
  transferPercent?: number;
  trackTitle?: string;
  trackArtist?: string;
}

export async function importYouTubeTrackToBackend(
  item: YouTubeTrackItem,
  onProgress?: (update: YouTubeImportProgressUpdate) => void
): Promise<MusicTrack> {
  onProgress?.({
    phase: 'reading',
    trackTitle: item.title,
    trackArtist: item.artist,
  });

  const res = await fetch('/api/youtube/import-track?stream=1', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      youtubeId: item.id,
      title: item.title,
      artist: item.artist,
      album: item.album,
      duration: item.duration,
      coverUrl: item.coverUrl,
      link: item.link,
    }),
  });

  if (!res.ok && !res.body) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(
      (errBody as { error?: string }).error ||
        'Não foi possível puxar a música do YouTube.'
    );
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('ndjson') || !res.body) {
    const data = (await res.json()) as { track?: MusicTrack; error?: string };
    if (!res.ok || !data.track) {
      throw new Error(data.error || 'Erro ao importar faixa do YouTube.');
    }
    return data.track;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalTrack: MusicTrack | null = null;

  const processEventLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line) return;

    let event: Record<string, unknown>;
    try {
      event = JSON.parse(line) as Record<string, unknown>;
    } catch {
      return;
    }

    const phase = typeof event.phase === 'string' ? event.phase : '';
    const type = typeof event.type === 'string' ? event.type : '';

    if (phase === 'downloading' || (type === 'progress' && event.phase === 'downloading')) {
      onProgress?.({
        phase: 'transferring',
        transferPercent:
          typeof event.percent === 'number' ? event.percent : undefined,
        trackTitle:
          typeof event.title === 'string' ? event.title : item.title,
        trackArtist: item.artist,
      });
    } else if (phase === 'hosted' || (type === 'progress' && event.phase === 'hosted')) {
      onProgress?.({
        phase: 'transferring',
        transferPercent: 100,
        trackTitle: item.title,
        trackArtist: item.artist,
      });
    } else if (phase === 'syncing' || (type === 'progress' && event.phase === 'syncing')) {
      onProgress?.({
        phase: 'syncing',
        trackTitle: item.title,
        trackArtist: item.artist,
      });
    } else if ((phase === 'ready' || type === 'ready') && event.track) {
      finalTrack = event.track as MusicTrack;
      onProgress?.({
        phase: 'finalizing',
        trackTitle: finalTrack.title || item.title,
        trackArtist: finalTrack.artist || item.artist,
      });
    } else if (phase === 'error' || type === 'error') {
      throw new Error(
        typeof event.error === 'string'
          ? event.error
          : 'Falha ao importar música do YouTube.'
      );
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newlineIndex: number;
    while ((newlineIndex = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, newlineIndex);
      buffer = buffer.slice(newlineIndex + 1);
      processEventLine(line);
    }
  }

  if (buffer.trim()) {
    processEventLine(buffer);
  }

  if (!finalTrack) {
    throw new Error('Conexão encerrada antes de concluir a hospedagem.');
  }
  return finalTrack;
}
