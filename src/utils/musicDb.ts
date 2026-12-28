import { HostingPhaseId, MusicTrack } from '../types/music';
import { extractAudioMetadata, generateFallbackCover } from './audioMetadata';

export interface PhaseUpdatePayload {
  phase: HostingPhaseId;
  transferPercent?: number;
  trackTitle?: string;
  trackArtist?: string;
}

function normalizeServerTrack(raw: MusicTrack): MusicTrack {
  let coverUrl = raw.coverUrl;
  if (!coverUrl) {
    coverUrl = generateFallbackCover(raw.title, raw.artist).coverUrl;
  }
  return {
    ...raw,
    coverUrl,
    isStarter: false,
  };
}

export async function fetchAllTracks(): Promise<MusicTrack[]> {
  const res = await fetch('/api/tracks', { cache: 'no-store' });
  if (!res.ok) {
    throw new Error('Não foi possível carregar suas músicas do servidor.');
  }
  const data = (await res.json()) as { tracks?: MusicTrack[] };
  const list = Array.isArray(data.tracks) ? data.tracks : [];
  return list.map(normalizeServerTrack);
}

interface StreamEvent {
  phase?: 'downloading' | 'hosted' | 'syncing' | 'ready' | 'error';
  percent?: number;
  track?: MusicTrack;
  error?: string;
}

export async function uploadTrackToBackend(
  file: File,
  onPhase?: (update: PhaseUpdatePayload) => void
): Promise<MusicTrack> {
  onPhase?.({
    phase: 'reading',
    trackTitle: file.name.replace(/\.[^.]+$/, ''),
  });

  const meta = await extractAudioMetadata(file, file.name);
  onPhase?.({
    phase: 'transferring',
    transferPercent: 0,
    trackTitle: meta.title,
    trackArtist: meta.artist,
  });

  const headerPayload = encodeURIComponent(
    JSON.stringify({
      filename: file.name,
      mimeType: file.type,
      title: meta.title,
      artist: meta.artist,
      album: meta.album,
      duration: meta.duration,
      accentColor: meta.accentColor,
    })
  );

  const serverTrack = await new Promise<MusicTrack>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/tracks/upload?stream=1', true);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.setRequestHeader('X-Track-Meta', headerPayload);

    let processedLen = 0;
    let readyTrack: MusicTrack | null = null;
    let streamError: string | null = null;

    const parseStreamChunks = () => {
      const text = xhr.responseText || '';
      const fresh = text.slice(processedLen);
      if (!fresh) return;
      const lastNewline = fresh.lastIndexOf('\n');
      if (lastNewline === -1) return;

      const completeBlock = fresh.slice(0, lastNewline);
      processedLen += lastNewline + 1;

      for (const rawLine of completeBlock.split('\n')) {
        const line = rawLine.trim();
        if (!line) continue;
        try {
          const evt = JSON.parse(line) as StreamEvent;
          if (evt.phase === 'hosted') {
            onPhase?.({ phase: 'transferring', transferPercent: 100 });
          } else if (evt.phase === 'syncing') {
            onPhase?.({ phase: 'syncing' });
          } else if (evt.phase === 'ready' && evt.track) {
            readyTrack = evt.track;
            onPhase?.({ phase: 'finalizing' });
          } else if (evt.phase === 'error' && evt.error) {
            streamError = evt.error;
          }
        } catch {
          // Ignore malformed partial chunk
        }
      }
    };

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        const pct = Math.min(99, Math.round((ev.loaded / ev.total) * 100));
        onPhase?.({ phase: 'transferring', transferPercent: pct });
      }
    };

    xhr.upload.onload = () => {
      onPhase?.({ phase: 'transferring', transferPercent: 100 });
    };

    xhr.onprogress = () => {
      parseStreamChunks();
    };

    xhr.onload = () => {
      parseStreamChunks();
      // Handle trailing line if any
      const remaining = (xhr.responseText || '').slice(processedLen).trim();
      if (remaining) {
        try {
          const parsed = JSON.parse(remaining) as StreamEvent;
          if (parsed.phase === 'ready' && parsed.track) {
            readyTrack = parsed.track;
            onPhase?.({ phase: 'finalizing' });
          } else if (parsed.error) {
            streamError = parsed.error;
          }
        } catch {
          // ignore
        }
      }

      if (xhr.status >= 400) {
        try {
          const errJson = JSON.parse(xhr.responseText || '{}') as { error?: string };
          reject(new Error(errJson.error || `Falha ao enviar "${file.name}".`));
          return;
        } catch {
          reject(new Error(`Falha ao enviar "${file.name}".`));
          return;
        }
      }

      if (streamError) {
        reject(new Error(streamError));
        return;
      }

      if (readyTrack) {
        resolve(readyTrack);
        return;
      }

      reject(new Error(`Resposta inesperada ao hospedar "${file.name}".`));
    };

    xhr.onerror = () => {
      reject(new Error(`Erro de conexão ao enviar "${file.name}".`));
    };

    xhr.send(file);
  });

  const patchPayload: { coverDataUrl?: string; lyricsLrc?: string } = {};
  if (meta.coverDataUrl.startsWith('data:image/')) {
    patchPayload.coverDataUrl = meta.coverDataUrl;
  }
  if (
    meta.lyricsLrc &&
    /\[\d{1,2}:\d{2}/.test(meta.lyricsLrc) &&
    !serverTrack.lyricsLrc
  ) {
    patchPayload.lyricsLrc = meta.lyricsLrc;
  }

  if (patchPayload.coverDataUrl || patchPayload.lyricsLrc) {
    const patchRes = await fetch(`/api/tracks/${encodeURIComponent(serverTrack.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patchPayload),
    });
    if (patchRes.ok) {
      const patched = (await patchRes.json()) as { track: MusicTrack };
      return normalizeServerTrack(patched.track);
    }
  }

  return normalizeServerTrack(serverTrack);
}

export async function importTrackFromUrlBackend(
  url: string,
  title?: string,
  artist?: string,
  onPhase?: (update: PhaseUpdatePayload) => void
): Promise<MusicTrack> {
  onPhase?.({
    phase: 'reading',
    trackTitle: title || 'Áudio de link externo',
    trackArtist: artist,
  });

  const res = await fetch('/api/tracks/import-url?stream=1', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, title, artist }),
  });

  const contentType = (res.headers.get('content-type') || '').toLowerCase();

  if (!res.ok || !contentType.includes('application/x-ndjson')) {
    const data = (await res.json().catch(() => ({}))) as {
      track?: MusicTrack;
      error?: string;
    };
    if (!res.ok || !data.track) {
      throw new Error(data.error || 'Não foi possível baixar o áudio deste link.');
    }
    onPhase?.({ phase: 'finalizing' });
    return normalizeServerTrack(data.track);
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error('Não foi possível ler o fluxo de download.');
  }

  const decoder = new TextDecoder();
  let buffer = '';
  let finalTrack: MusicTrack | null = null;

  const processEventLine = (rawLine: string): MusicTrack | null => {
    const line = rawLine.trim();
    if (!line) return null;
    let evt: StreamEvent;
    try {
      evt = JSON.parse(line) as StreamEvent;
    } catch {
      return null;
    }
    if (evt.phase === 'downloading') {
      onPhase?.({
        phase: 'transferring',
        transferPercent: typeof evt.percent === 'number' ? evt.percent : undefined,
      });
    } else if (evt.phase === 'hosted') {
      onPhase?.({ phase: 'transferring', transferPercent: 100 });
    } else if (evt.phase === 'syncing') {
      onPhase?.({ phase: 'syncing' });
    } else if (evt.phase === 'ready' && evt.track) {
      onPhase?.({
        phase: 'finalizing',
        trackTitle: evt.track.title,
        trackArtist: evt.track.artist,
      });
      return evt.track;
    } else if (evt.phase === 'error') {
      throw new Error(evt.error || 'Falha ao baixar áudio deste link.');
    }
    return null;
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const rawLine of lines) {
      const ready = processEventLine(rawLine);
      if (ready) finalTrack = ready;
    }
  }

  if (buffer.trim()) {
    const ready = processEventLine(buffer);
    if (ready) finalTrack = ready;
  }

  if (!finalTrack) {
    throw new Error('Download interrompido antes da conclusão.');
  }

  if (!finalTrack.coverUrl) {
    const fallback = generateFallbackCover(finalTrack.title, finalTrack.artist);
    const patchRes = await fetch(`/api/tracks/${encodeURIComponent(finalTrack.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ coverDataUrl: fallback.coverUrl }),
    }).catch(() => null);

    if (patchRes?.ok) {
      const patched = (await patchRes.json()) as { track: MusicTrack };
      return normalizeServerTrack(patched.track);
    }
  }

  return normalizeServerTrack(finalTrack);
}

export async function updateTrackInBackend(
  id: string,
  updates: {
    title?: string;
    artist?: string;
    album?: string;
    isSaved?: boolean;
    duration?: number;
    lyricsLrc?: string;
    coverDataUrl?: string;
    recordPlay?: boolean;
  }
): Promise<MusicTrack> {
  const res = await fetch(`/api/tracks/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  });
  const data = (await res.json().catch(() => ({}))) as {
    track?: MusicTrack;
    error?: string;
  };
  if (!res.ok || !data.track) {
    throw new Error(data.error || 'Falha ao atualizar faixa.');
  }
  return normalizeServerTrack(data.track);
}

export async function recordTrackPlayInBackend(id: string): Promise<MusicTrack | null> {
  try {
    return await updateTrackInBackend(id, { recordPlay: true });
  } catch {
    return null;
  }
}

export async function deleteTrackInBackend(id: string): Promise<void> {
  const res = await fetch(`/api/tracks/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    throw new Error('Falha ao remover faixa do servidor.');
  }
}

export interface ResearchLyricsResponse {
  status: 'already_synced' | 'found_synced' | 'found_plain' | 'researching' | 'fallback_transcription' | 'cancelled' | 'error';
  track?: MusicTrack;
  lyricsLrc?: string;
  synced?: boolean;
  lyricsSource?: string;
  research?: MusicTrack['lyricsResearch'];
  message?: string;
}

export async function researchTrackLyrics(
  id: string,
  payload?: {
    cancelPreviousTrackId?: string;
    force?: boolean;
    title?: string;
    artist?: string;
    album?: string;
    duration?: number;
  },
  signal?: AbortSignal
): Promise<ResearchLyricsResponse> {
  const res = await fetch(`/api/tracks/${encodeURIComponent(id)}/research-lyrics`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload || {}),
    signal,
  });
  const data = (await res.json().catch(() => ({}))) as ResearchLyricsResponse & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Não foi possível pesquisar a letra desta faixa.');
  }
  return {
    ...data,
    track: data.track ? normalizeServerTrack(data.track) : undefined,
  };
}

export function cancelLyricsResearch(trackId?: string): void {
  try {
    void fetch('/api/lyrics/research/cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(trackId ? { trackId } : {}),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // ignore background cancellation errors
  }
}

