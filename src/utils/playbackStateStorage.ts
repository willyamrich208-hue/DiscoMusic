import { RepeatMode } from '../types/music';

const PLAYBACK_STORAGE_KEY = 'melodify_playback_state_v1';

export interface PersistedPlaybackState {
  activeTrackId: string;
  positionSeconds: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  isMuted: boolean;
  updatedAt: number;
}

const DEFAULT_PLAYBACK_STATE: PersistedPlaybackState = {
  activeTrackId: '',
  positionSeconds: 0,
  shuffle: false,
  repeatMode: 'all',
  isMuted: false,
  updatedAt: 0,
};

export function loadPlaybackState(): PersistedPlaybackState {
  try {
    const raw = window.localStorage.getItem(PLAYBACK_STORAGE_KEY);
    if (!raw) return DEFAULT_PLAYBACK_STATE;
    const parsed = JSON.parse(raw) as Partial<PersistedPlaybackState>;
    const repeatMode: RepeatMode =
      parsed.repeatMode === 'off' ||
      parsed.repeatMode === 'one' ||
      parsed.repeatMode === 'all'
        ? parsed.repeatMode
        : 'all';
    const positionSeconds =
      typeof parsed.positionSeconds === 'number' &&
      Number.isFinite(parsed.positionSeconds) &&
      parsed.positionSeconds >= 0
        ? parsed.positionSeconds
        : 0;

    return {
      activeTrackId:
        typeof parsed.activeTrackId === 'string' ? parsed.activeTrackId : '',
      positionSeconds,
      shuffle: Boolean(parsed.shuffle),
      repeatMode,
      isMuted: Boolean(parsed.isMuted),
      updatedAt:
        typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
    };
  } catch {
    return DEFAULT_PLAYBACK_STATE;
  }
}

export function savePlaybackState(state: PersistedPlaybackState): void {
  try {
    window.localStorage.setItem(
      PLAYBACK_STORAGE_KEY,
      JSON.stringify({
        ...state,
        updatedAt: Date.now(),
      })
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}
