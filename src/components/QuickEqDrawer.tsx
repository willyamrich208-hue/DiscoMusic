import React, { useEffect, useRef } from 'react';
import { RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { EqPresetId, PlayerSettings } from '../types/music';
import { DEFAULT_SETTINGS, EQ_PRESETS } from '../utils/settingsStorage';

interface QuickEqDrawerProps {
  isOpen: boolean;
  settings: PlayerSettings;
  onUpdate: (next: PlayerSettings) => void;
  onClose: () => void;
}

export const QuickEqDrawer: React.FC<QuickEqDrawerProps> = ({
  isOpen,
  settings,
  onUpdate,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const dialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (dialogs.length > 0 && dialogs[dialogs.length - 1] !== dialogRef.current) {
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const applyPreset = (presetId: EqPresetId) => {
    const preset = EQ_PRESETS[presetId];
    onUpdate({
      ...settings,
      eqPreset: presetId,
      bassGain: preset.bass,
      midGain: preset.mid,
      trebleGain: preset.treble,
    });
  };

  const resetAudio = () => {
    onUpdate({
      ...settings,
      eqPreset: DEFAULT_SETTINGS.eqPreset,
      bassGain: DEFAULT_SETTINGS.bassGain,
      midGain: DEFAULT_SETTINGS.midGain,
      trebleGain: DEFAULT_SETTINGS.trebleGain,
      playbackRate: DEFAULT_SETTINGS.playbackRate,
    });
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Equalizador rápido"
      onClick={onClose}
      className="fixed inset-0 z-[72] flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4 animate-view-enter"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-[28px] sm:rounded-[28px] bg-[#121216] border border-white/[0.1] shadow-[0_28px_80px_rgba(0,0,0,0.9)] overflow-hidden animate-modal-pop pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-0"
      >
        <div className="sm:hidden w-10 h-1 bg-zinc-700 rounded-full mx-auto mt-3" />

        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.07]">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-[#EFF266]">
              <SlidersHorizontal className="w-4 h-4" />
            </span>
            <div>
              <h2 className="font-display text-sm font-bold text-white leading-tight">
                Equalizador ao Vivo
              </h2>
              <p className="text-[11px] font-mono text-zinc-400">
                {EQ_PRESETS[settings.eqPreset].label}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={resetAudio}
              title="Restaurar som padrão"
              aria-label="Restaurar equalizador padrão"
              className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar equalizador"
              className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {/* Presets */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(Object.keys(EQ_PRESETS) as EqPresetId[]).map((presetId) => {
              const active = settings.eqPreset === presetId;
              return (
                <button
                  key={presetId}
                  type="button"
                  onClick={() => applyPreset(presetId)}
                  className={`h-9 px-2.5 rounded-xl text-[11px] font-semibold transition-colors truncate ${
                    active
                      ? 'bg-[#EFF266] text-[#0B0B0E]'
                      : 'bg-white/[0.05] hover:bg-white/[0.09] text-zinc-300 border border-white/[0.05]'
                  }`}
                >
                  {EQ_PRESETS[presetId].label}
                </button>
              );
            })}
          </div>

          {/* 3-Band EQ Sliders */}
          <div className="space-y-4">
            {(
              [
                { key: 'bassGain', label: 'Graves', freq: '80 Hz', val: settings.bassGain },
                { key: 'midGain', label: 'Médios', freq: '1 kHz', val: settings.midGain },
                { key: 'trebleGain', label: 'Agudos', freq: '8 kHz', val: settings.trebleGain },
              ] as const
            ).map((band) => {
              const pct = ((band.val + 10) / 20) * 100;
              return (
                <div key={band.key} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-200 font-medium">
                      {band.label}{' '}
                      <span className="text-zinc-500 font-mono text-[10px]">
                        {band.freq}
                      </span>
                    </span>
                    <span className="font-mono text-[#EFF266] tabular-nums text-[11px]">
                      {band.val > 0 ? `+${band.val}` : band.val} dB
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-10}
                    max={10}
                    step={1}
                    value={band.val}
                    aria-label={`${band.label} (${band.freq})`}
                    onChange={(e) =>
                      onUpdate({
                        ...settings,
                        [band.key]: Number(e.target.value),
                      })
                    }
                    className="player-range w-full h-5"
                    style={{
                      backgroundImage: `linear-gradient(to right, #EFF266 ${pct}%, rgba(255,255,255,0.14) ${pct}%)`,
                      backgroundSize: '100% 4px',
                      backgroundRepeat: 'no-repeat',
                      backgroundPosition: 'center',
                    }}
                  />
                </div>
              );
            })}
          </div>

          {/* Playback Speed */}
          <div className="pt-4 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-zinc-300 font-medium">Velocidade</span>
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-black/45 border border-white/[0.07]">
              {[0.85, 1, 1.15, 1.25].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => onUpdate({ ...settings, playbackRate: rate })}
                  className={`h-8 px-2.5 rounded-lg font-mono text-[11px] font-semibold transition-colors tabular-nums ${
                    settings.playbackRate === rate
                      ? 'bg-[#EFF266] text-[#0B0B0E]'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {rate}x
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
