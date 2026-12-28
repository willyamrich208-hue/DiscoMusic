import { MusicTrack } from './music';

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

export interface CuratedCollectionPayload {
  kind: 'playlist' | 'album';
  title: string;
  subtitle: string;
  artistFocus?: string;
  description: string;
  coverUrl: string;
  accentColor: string;
  autoplay: boolean;
  tracks: PlaylistTrackItem[];
}

export type PlayerActionType =
  | 'play'
  | 'pause'
  | 'next'
  | 'previous'
  | 'shuffle_on'
  | 'shuffle_off'
  | 'repeat_all'
  | 'repeat_one'
  | 'repeat_off'
  | 'reorder_queue';

export interface PlayerActionPayload {
  action: PlayerActionType;
  orderedQueueTracks?: PlaylistTrackItem[];
}

export interface MusicAiResponse {
  reply: string;
  interactionId?: string;
  curatedCollection: CuratedCollectionPayload | null;
  playerActions: PlayerActionPayload[];
  sources: Array<{ url: string; title?: string }>;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: number;
  curatedCollection?: CuratedCollectionPayload | null;
  sources?: Array<{ url: string; title?: string }>;
  savedPlaylistId?: string;
  isError?: boolean;
}

export interface ActivePlaybackQueue {
  title: string;
  kind: 'playlist' | 'album' | 'custom';
  playlistId?: string;
  items: PlaylistTrackItem[];
  tracks: MusicTrack[];
}
