import React, { useEffect, useState } from 'react';
import {
  AudioLines,
  Check,
  Home,
  LayoutGrid,
  Pause,
  Play,
  Plus,
  Radio,
  SlidersHorizontal,
} from 'lucide-react';
import { MusicTrack } from '../types/music';
import {
  extractCoverAccentColor,
  getInitialCoverAccent,
} from '../utils/coverAccent';
import { CoverArtwork } from './CoverArtwork';
import { NavTab } from './DownloadedLibrary';

interface BottomNavBarProps {
  activeTab: NavTab;
  activeTrack: MusicTrack | null;
  isPlaying: boolean;
  progressPct: number;
  onTabChange: (tab: NavTab) => void;
  onTogglePlay: () => void;
  onToggleSave: (trackId: string) => void;
  onFocusPlayer: () => void;
}

export const BottomNavBar: React.FC<BottomNavBarProps> = ({
  activeTab,
  activeTrack,
  isPlaying,
  progressPct,
  onTabChange,
  onTogglePlay,
  onToggleSave,
  onFocusPlayer,
}) => {
  const [accentHex, setAccentHex] = useState<string>(() =>
    getInitialCoverAccent(activeTrack?.coverUrl, activeTrack?.accentColor)
  );

  useEffect(() => {
    if (!activeTrack) return;
    let active = true;
    setAccentHex(
      getInitialCoverAccent(activeTrack.coverUrl, activeTrack.accentColor)
    );
    extractCoverAccentColor(activeTrack.coverUrl, activeTrack.accentColor).then(
      (color) => {
        if (active) setAccentHex(color);
      }
    );
    return () => {
      active = false;
    };
  }, [activeTrack?.id, activeTrack?.coverUrl, activeTrack?.accentColor]);

  const tabs: {
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'home', label: 'Início', icon: Home },
    { id: 'discover', label: 'Explorar', icon: Radio },
    { id: 'ai', label: 'IA', icon: AudioLines },
    { id: 'collection', label: 'Coleção', icon: LayoutGrid },
    { id: 'settings', label: 'Ajustes', icon: SlidersHorizontal },
  ];

  return (
    <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 pointer-events-none px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      <div className="max-w-md mx-auto space-y-1.5">
        {activeTrack && (
          <div className="pointer-events-auto">
            <div className="relative h-12 overflow-hidden rounded-[22px] bg-[#121215]/98 px-2.5 flex items-center justify-between gap-2 shadow-[0_10px_24px_rgba(0,0,0,0.72)] border border-white/[0.07]">
              {/* Subtle Cover-Accent Progress Rail */}
              <div className="absolute bottom-0 inset-x-3 h-[2px] bg-white/[0.1] rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-150"
                  style={{
                    width: `${Math.max(0, Math.min(100, progressPct))}%`,
                    backgroundColor: accentHex,
                  }}
                />
              </div>

              <button
                type="button"
                onClick={onFocusPlayer}
                className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
              >
                <CoverArtwork
                  src={activeTrack.coverUrl}
                  alt={activeTrack.title}
                  accentColor={accentHex}
                  className="w-8.5 h-8.5 rounded-xl object-cover shrink-0"
                />
                <div className="min-w-0">
                  <p className="font-display text-xs font-bold text-white truncate leading-tight">
                    {activeTrack.title}
                  </p>
                  <p className="text-[11px] text-zinc-400 truncate leading-tight mt-0.5">
                    {activeTrack.artist}
                  </p>
                </div>
              </button>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onToggleSave(activeTrack.id)}
                  aria-label={
                    activeTrack.isSaved
                      ? 'Remover das curtidas'
                      : 'Salvar na coleção'
                  }
                  className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/[0.08] active:scale-90 transition-all"
                >
                  <span
                    className="relative w-5.5 h-5.5 rounded-full border-[1.5px] flex items-center justify-center transition-colors"
                    style={{
                      borderColor: activeTrack.isSaved
                        ? accentHex
                        : 'rgba(255,255,255,0.68)',
                      color: activeTrack.isSaved ? accentHex : '#ffffff',
                    }}
                  >
                    {activeTrack.isSaved ? (
                      <Check className="w-2.5 h-2.5 stroke-[2.5]" />
                    ) : (
                      <>
                        <Play className="w-2 h-2 fill-current ml-0.5" />
                        <span className="absolute -bottom-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#121214] flex items-center justify-center">
                          <Plus className="w-2 h-2 text-white stroke-[2.8]" />
                        </span>
                      </>
                    )}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onTogglePlay}
                  aria-label={isPlaying ? 'Pausar' : 'Tocar'}
                  className="w-11 h-8 rounded-full bg-[#26262A] hover:bg-[#323237] text-white flex items-center justify-center active:scale-90 transition-all"
                >
                  {isPlaying ? (
                    <Pause className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Floating Frosted Pill Dock */}
        <nav
          aria-label="Navegação principal"
          className="pointer-events-auto rounded-[26px] bg-[#121215]/98 border border-white/[0.08] grid grid-cols-5 items-center h-[54px] px-2 shadow-[0_12px_28px_rgba(0,0,0,0.72)]"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                aria-label={tab.label}
                aria-current={isActive ? 'page' : undefined}
                title={tab.label}
                className="flex flex-col items-center justify-center gap-0.5 h-full focus-visible:outline-none active:scale-95 transition-transform"
              >
                <span
                  className={`flex items-center justify-center transition-all duration-200 ${
                    isActive
                      ? 'w-9 h-9 rounded-full bg-[#EFF266] text-[#0B0B0E] shadow-[0_6px_18px_rgba(239,242,102,0.3)]'
                      : 'w-9 h-6 text-zinc-300'
                  }`}
                >
                  <Icon className="w-[17px] h-[17px]" />
                </span>
                {!isActive && (
                  <span className="text-[9px] font-medium tracking-tight text-zinc-400 leading-none">
                    {tab.label}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
};
