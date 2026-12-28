import { MusicTrack } from '../types/music';

const RECENT_PLAYS_KEY = 'veloce_recent_plays_v1';
const MAX_RECENT_ITEMS = 32;

export interface RecentPlayEntry {
  track: MusicTrack;
  playedAt: number;
  localPlays: number;
}

export function loadRecentPlays(): RecentPlayEntry[] {
  try {
    const raw = window.localStorage.getItem(RECENT_PLAYS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is RecentPlayEntry =>
        Boolean(item && item.track && typeof item.track.id === 'string' && typeof item.playedAt === 'number')
    );
  } catch {
    return [];
  }
}

export function recordRecentPlayLocal(track: MusicTrack): RecentPlayEntry[] {
  const current = loadRecentPlays();
  const now = Date.now();
  const existing = current.find((e) => e.track.id === track.id);
  const nextPlays = Math.max(track.playCount || 0, (existing?.localPlays || 0) + 1);

  const nextEntry: RecentPlayEntry = {
    track: {
      ...track,
      playCount: nextPlays,
      lastPlayedAt: now,
    },
    playedAt: now,
    localPlays: nextPlays,
  };

  const merged = [nextEntry, ...current.filter((e) => e.track.id !== track.id)].slice(
    0,
    MAX_RECENT_ITEMS
  );

  try {
    window.localStorage.setItem(RECENT_PLAYS_KEY, JSON.stringify(merged));
  } catch {
    // ignore storage quota errors
  }

  return merged;
}

export function removeRecentPlayLocal(trackId: string): RecentPlayEntry[] {
  const current = loadRecentPlays();
  const next = current.filter((e) => e.track.id !== trackId);
  try {
    window.localStorage.setItem(RECENT_PLAYS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

