import { EqPresetId, PlayerSettings } from '../types/music';

const STORAGE_KEY = 'veloce_player_settings_v1';

export const EQ_PRESETS: Record<
  EqPresetId,
  { label: string; bass: number; mid: number; treble: number }
> = {
  flat: { label: 'Natural', bass: 0, mid: 0, treble: 0 },
  bass: { label: 'Grave Profundo', bass: 6, mid: -1, treble: 1 },
  vocal: { label: 'Voz Cristalina', bass: -2, mid: 5, treble: 3 },
  night: { label: 'Noturno', bass: 3, mid: 1, treble: -2 },
};

export const DEFAULT_SETTINGS: PlayerSettings = {
  eqPreset: 'flat',
  bassGain: 0,
  midGain: 0,
  trebleGain: 0,
  playbackRate: 1,
  showHeroLyrics: true,
  karaokeSweep: true,
  lyricsSize: 'standard',
};

export function loadPlayerSettings(): PlayerSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PlayerSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function savePlayerSettings(settings: PlayerSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota issues
  }
}
