import {
  AiChatMessage,
  CuratedCollectionPayload,
  MusicAiResponse,
  PlaylistTrackItem,
  SavedPlaylistRecord,
} from '../types/aiPlaylist';
import { MusicTrack } from '../types/music';
import { YouTubeTrackItem } from '../types/youtube';
import { generateFallbackCover } from './audioMetadata';

export function playlistTrackToMusicTrack(
  item: PlaylistTrackItem,
  localTracks: MusicTrack[]
): MusicTrack {
  const localMatch = localTracks.find(
    (t) =>
      t.id === item.sourceId ||
      (item.sourcePlatform === 'youtube' && t.youtubeId === item.sourceId)
  );
  if (localMatch) return localMatch;

  const coverUrl =
    item.coverUrl || generateFallbackCover(item.title, item.artist).coverUrl;
  const isYoutube = item.sourcePlatform === 'youtube';

  return {
    id: item.id,
    title: item.title,
    artist: item.artist,
    album: item.album || (isYoutube ? 'YouTube Music' : 'Fila'),
    subtitle: `${item.artist} · ${isYoutube ? 'YouTube' : 'Veloce'}`,
    duration: item.duration || 0,
    fileSize: 0,
    format: isYoutube ? 'YOUTUBE' : 'AUDIO',
    coverUrl,
    audioUrl: item.audioUrl,
    isStarter: false,
    isSaved: false,
    downloadedAt: Date.now(),
    playCount: 0,
    accentColor: '#EFF266',
    sourceUrl: item.permalink,
    sourcePlatform: isYoutube ? 'youtube' : 'upload',
    youtubeId: isYoutube ? item.sourceId : undefined,
  };
}

export function musicTrackToPlaylistItem(track: MusicTrack): PlaylistTrackItem {
  const isYoutube = Boolean(track.youtubeId && track.id.startsWith('youtube_'));
  return {
    id: track.id,
    sourcePlatform: isYoutube ? 'youtube' : 'local',
    sourceId: isYoutube ? track.youtubeId! : track.id,
    title: track.title,
    artist: track.artist,
    album: track.album,
    duration: Math.round(track.duration || 0),
    coverUrl: track.coverUrl,
    audioUrl: track.audioUrl || `/api/tracks/${encodeURIComponent(track.id)}/audio`,
    permalink: track.sourceUrl,
  };
}

export function collectPullableItems(
  items: PlaylistTrackItem[],
  localTracks: MusicTrack[]
): {
  youtubeItems: YouTubeTrackItem[];
  alreadyHostedCount: number;
} {
  const hostedYoutubeIds = new Set(
    localTracks.map((t) => t.youtubeId).filter((v): v is string => Boolean(v))
  );
  const hostedLocalIds = new Set(localTracks.map((t) => t.id));

  const youtubeItems: YouTubeTrackItem[] = [];
  let alreadyHostedCount = 0;

  for (const item of items) {
    if (
      item.sourcePlatform === 'local' ||
      hostedLocalIds.has(item.sourceId) ||
      (item.sourcePlatform === 'youtube' && hostedYoutubeIds.has(item.sourceId))
    ) {
      alreadyHostedCount++;
      continue;
    }

    if (item.sourcePlatform === 'youtube') {
      youtubeItems.push({
        id: item.sourceId,
        title: item.title,
        artist: item.artist,
        album: item.album,
        channelTitle: item.artist,
        duration: item.duration,
        viewCount: 0,
        likeCount: 0,
        rank: 0,
        coverUrl: item.coverUrl,
        streamUrl: item.audioUrl,
        link: item.permalink || `https://www.youtube.com/watch?v=${item.sourceId}`,
      });
    }
  }

  return { youtubeItems, alreadyHostedCount };
}

export async function fetchSavedPlaylists(): Promise<SavedPlaylistRecord[]> {
  const res = await fetch('/api/playlists', { cache: 'no-store' });
  if (!res.ok) {
    throw new Error('Não foi possível carregar suas playlists salvas.');
  }
  const data = (await res.json()) as { playlists?: SavedPlaylistRecord[] };
  return Array.isArray(data.playlists) ? data.playlists : [];
}

export async function savePlaylistToBackend(
  collection: CuratedCollectionPayload
): Promise<SavedPlaylistRecord> {
  const res = await fetch('/api/playlists', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      kind: collection.kind,
      title: collection.title,
      subtitle: collection.subtitle,
      artistFocus: collection.artistFocus,
      description: collection.description,
      coverUrl: collection.coverUrl,
      accentColor: collection.accentColor,
      tracks: collection.tracks,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    playlist?: SavedPlaylistRecord;
    error?: string;
  };
  if (!res.ok || !data.playlist) {
    throw new Error(data.error || 'Não foi possível salvar a playlist.');
  }
  return data.playlist;
}

export async function updateSavedPlaylistBackend(
  id: string,
  updates: {
    title?: string;
    subtitle?: string;
    description?: string;
    tracks?: PlaylistTrackItem[];
  }
): Promise<SavedPlaylistRecord> {
  const res = await fetch(`/api/playlists/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  });
  const data = (await res.json().catch(() => ({}))) as {
    playlist?: SavedPlaylistRecord;
    error?: string;
  };
  if (!res.ok || !data.playlist) {
    throw new Error(data.error || 'Não foi possível atualizar a playlist.');
  }
  return data.playlist;
}

export async function deleteSavedPlaylistBackend(id: string): Promise<void> {
  const res = await fetch(`/api/playlists/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    throw new Error('Não foi possível excluir a playlist.');
  }
}

export async function askMusicAiAssistant(params: {
  message: string;
  previousInteractionId?: string;
  activeTrack: MusicTrack | null;
  activeQueueItems?: PlaylistTrackItem[];
}): Promise<MusicAiResponse> {
  const lyricsPreview = params.activeTrack?.lyricsLrc
    ? params.activeTrack.lyricsLrc
        .replace(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/g, '')
        .trim()
        .slice(0, 800)
    : undefined;

  const res = await fetch('/api/ai/music-assistant', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: params.message,
      previousInteractionId: params.previousInteractionId,
      nowPlaying: params.activeTrack
        ? {
            id: params.activeTrack.id,
            title: params.activeTrack.title,
            artist: params.activeTrack.artist,
            album: params.activeTrack.album,
            sourcePlatform: params.activeTrack.sourcePlatform,
            lyricsPreview,
          }
        : null,
      activeQueue: params.activeQueueItems,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as MusicAiResponse & {
    error?: string;
  };
  if (!res.ok || typeof data.reply !== 'string') {
    throw new Error(
      data.error || 'Não foi possível falar com o assistente musical agora.'
    );
  }
  return data;
}

export type _KeepAiMsgRef = AiChatMessage;
