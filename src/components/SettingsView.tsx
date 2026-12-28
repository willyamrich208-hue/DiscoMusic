import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FolderDown,
  Globe,
  HardDrive,
  Link2,
  Loader2,
  Mic2,
  PlaySquare,
  RotateCcw,
  SlidersHorizontal,
  Smartphone,
  X,
} from 'lucide-react';
import { EqPresetId, MusicTrack, PlayerSettings } from '../types/music';
import { YouTubeStatus } from '../types/youtube';
import { formatFileSize } from '../utils/audioMetadata';
import { DEFAULT_SETTINGS, EQ_PRESETS } from '../utils/settingsStorage';
import { fetchYouTubeStatus } from '../utils/youtubeApi';

export type SettingsSectionTab = 'sound' | 'lyrics' | 'accounts' | 'storage';

interface SettingsViewProps {
  settings: PlayerSettings;
  tracks: MusicTrack[];
  requestedSection?: { tab: SettingsSectionTab; nonce: number } | null;
  onUpdate: (next: PlayerSettings) => void;
  onExportCatalog: () => void;
  onOpenDownloadModal: () => void;
  onOpenExternalImport: (input: string) => void;
  onNotify: (text: string, tone?: 'ok' | 'error') => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  tracks,
  requestedSection,
  onUpdate,
  onExportCatalog,
  onOpenDownloadModal,
  onOpenExternalImport,
  onNotify,
}) => {
  const [section, setSection] = useState<SettingsSectionTab>(
    requestedSection?.tab || 'sound'
  );
  const [youtubeStatus, setYoutubeStatus] = useState<YouTubeStatus | null>(null);
  const [youtubeInput, setYoutubeInput] = useState('');
  const [checkingApk, setCheckingApk] = useState(false);
  const [apkAvailable, setApkAvailable] = useState(false);
  const [apkSizeBytes, setApkSizeBytes] = useState(0);
  const [showApkInfo, setShowApkInfo] = useState(false);
  const [apkInfoMessage, setApkInfoMessage] = useState(
    'O APK nativo ainda não foi compilado neste servidor.'
  );

  useEffect(() => {
    if (requestedSection?.tab) {
      setSection(requestedSection.tab);
    }
  }, [requestedSection]);

  useEffect(() => {
    let active = true;
    fetch('/api/android/apk/status', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { available?: boolean; sizeBytes?: number; message?: string } | null) => {
        if (!active || !data) return;
        setApkAvailable(Boolean(data.available));
        setApkSizeBytes(typeof data.sizeBytes === 'number' ? data.sizeBytes : 0);
        if (data.message) setApkInfoMessage(data.message);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!showApkInfo) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowApkInfo(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showApkInfo]);

  const triggerFileDownload = (href: string, fileName: string) => {
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  const handleInstallApk = async () => {
    if (checkingApk) return;
    setCheckingApk(true);
    try {
      const response = await fetch('/api/android/apk/status', { cache: 'no-store' });
      const data = (await response.json()) as {
        available?: boolean;
        sizeBytes?: number;
        message?: string;
      };

      const isReady = Boolean(response.ok && data.available);
      setApkAvailable(isReady);
      setApkSizeBytes(typeof data.sizeBytes === 'number' ? data.sizeBytes : 0);

      if (isReady) {
        triggerFileDownload('/api/android/apk', 'melodify-android.apk');
        onNotify('Download do APK iniciado.');
        return;
      }

      setApkInfoMessage(
        data.message || 'O APK nativo ainda não foi compilado neste servidor.'
      );
      setShowApkInfo(true);
    } catch {
      onNotify('Não foi possível verificar o APK agora.', 'error');
    } finally {
      setCheckingApk(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetchYouTubeStatus()
      .then((status) => {
        if (active) setYoutubeStatus(status);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const totalSize = tracks.reduce((acc, t) => acc + (t.fileSize || 0), 0);
  const syncedCount = tracks.filter((t) => Boolean(t.lyricsLrc)).length;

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

  const subTabs: Array<{
    id: SettingsSectionTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'sound', label: 'Som e Equalizador', icon: SlidersHorizontal },
    { id: 'lyrics', label: 'Letras na Voz', icon: Mic2 },
    { id: 'accounts', label: 'Catálogo YouTube', icon: Globe },
    { id: 'storage', label: 'Importar e Disco', icon: HardDrive },
  ];

  return (
    <div className="space-y-6 animate-view-enter max-w-4xl">
      <header className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Ajustes
          </h1>
          <button
            type="button"
            onClick={handleInstallApk}
            disabled={checkingApk}
            title={
              apkAvailable && apkSizeBytes > 0
                ? `Baixar APK nativo (${formatFileSize(apkSizeBytes)})`
                : 'Instalar app Android nativo em APK'
            }
            className="h-9 px-3.5 rounded-full bg-[#EFF266]/14 hover:bg-[#EFF266]/24 border border-[#EFF266]/45 text-xs font-semibold text-[#EFF266] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-60"
          >
            {checkingApk ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : apkAvailable ? (
              <Download className="w-3.5 h-3.5" />
            ) : (
              <Smartphone className="w-3.5 h-3.5" />
            )}
            <span>{apkAvailable ? 'Baixar APK' : 'Instalar APK'}</span>
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Seções de ajustes"
          className="flex items-center gap-1 p-1 rounded-2xl bg-[#141418] border border-white/[0.07] overflow-x-auto no-scrollbar"
        >
          {subTabs.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSection(item.id)}
                className={`h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#EFF266] text-[#0B0B0E]'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 ${
                    active ? 'text-[#0B0B0E]' : 'text-[#EFF266]'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* SECTION 1: SOUND & EQUALIZER */}
      {section === 'sound' && (
        <div className="rounded-3xl bg-[#141418] border border-white/[0.07] p-5 sm:p-6 space-y-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-base font-bold text-white">
              Equalizador e Áudio
            </h2>
            <span className="font-mono text-xs text-[#EFF266]">
              {EQ_PRESETS[settings.eqPreset].label}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(Object.keys(EQ_PRESETS) as EqPresetId[]).map((presetId) => {
              const active = settings.eqPreset === presetId;
              return (
                <button
                  key={presetId}
                  type="button"
                  onClick={() => applyPreset(presetId)}
                  className={`h-10 px-3 rounded-xl text-xs font-medium transition-colors truncate ${
                    active
                      ? 'bg-[#EFF266] text-black font-semibold'
                      : 'bg-white/[0.05] hover:bg-white/[0.09] text-zinc-300'
                  }`}
                >
                  {EQ_PRESETS[presetId].label}
                </button>
              );
            })}
          </div>

          <div className="space-y-4 pt-1">
            {(
              [
                { key: 'bassGain', label: 'Graves (80 Hz)', val: settings.bassGain },
                { key: 'midGain', label: 'Médios (1 kHz)', val: settings.midGain },
                { key: 'trebleGain', label: 'Agudos (8 kHz)', val: settings.trebleGain },
              ] as const
            ).map((band) => (
              <div key={band.key} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-200 font-medium">{band.label}</span>
                  <span className="font-mono text-zinc-400 tabular-nums">
                    {band.val > 0 ? `+${band.val}` : band.val} dB
                  </span>
                </div>
                <input
                  type="range"
                  min={-10}
                  max={10}
                  step={1}
                  value={band.val}
                  onChange={(e) =>
                    onUpdate({
                      ...settings,
                      [band.key]: Number(e.target.value),
                    })
                  }
                  className="player-range w-full h-4"
                  style={{
                    backgroundImage: `linear-gradient(to right, #EFF266 ${
                      ((band.val + 10) / 20) * 100
                    }%, rgba(255,255,255,0.14) ${((band.val + 10) / 20) * 100}%)`,
                    backgroundSize: '100% 4px',
                    backgroundRepeat: 'no-repeat',
                    backgroundPosition: 'center',
                  }}
                />
              </div>
            ))}
          </div>

          <div className="pt-4 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-zinc-300 font-medium">
              Velocidade de reprodução
            </span>
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-black/40 border border-white/[0.07]">
              {[0.85, 1, 1.15, 1.25].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => onUpdate({ ...settings, playbackRate: rate })}
                  className={`h-8 px-3 rounded-lg font-mono text-xs font-semibold transition-colors tabular-nums ${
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
      )}

      {/* SECTION 2: LYRICS */}
      {section === 'lyrics' && (
        <div className="rounded-3xl bg-[#141418] border border-white/[0.07] p-5 sm:p-6 space-y-5">
          <h2 className="font-display text-base font-bold text-white">
            Legenda Sincronizada com a Voz
          </h2>

          <div className="divide-y divide-white/[0.06]">
            <label className="flex items-center justify-between gap-4 cursor-pointer py-3.5">
              <div>
                <p className="text-sm font-medium text-white">
                  Mostrar verso atual no player principal
                </p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Exibe a linha cantada no momento sobre a tela inicial
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.showHeroLyrics}
                onChange={(e) =>
                  onUpdate({ ...settings, showHeroLyrics: e.target.checked })
                }
                className="w-5 h-5 accent-[#EFF266] rounded cursor-pointer shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-4 cursor-pointer py-3.5">
              <div>
                <p className="text-sm font-medium text-white">
                  Preenchimento progressivo na voz
                </p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Ilumina cada palavra suavemente acompanhando o tempo da música
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.karaokeSweep}
                onChange={(e) =>
                  onUpdate({ ...settings, karaokeSweep: e.target.checked })
                }
                className="w-5 h-5 accent-[#EFF266] rounded cursor-pointer shrink-0"
              />
            </label>

            <div className="pt-4 flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm font-medium text-white">
                Tamanho do texto no palco de letras
              </span>
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-black/40 border border-white/[0.07]">
                {(
                  [
                    { id: 'compact', label: 'Compacto' },
                    { id: 'standard', label: 'Padrão' },
                    { id: 'stage', label: 'Palco' },
                  ] as const
                ).map((sz) => (
                  <button
                    key={sz.id}
                    type="button"
                    onClick={() => onUpdate({ ...settings, lyricsSize: sz.id })}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors ${
                      settings.lyricsSize === sz.id
                        ? 'bg-[#EFF266] text-[#0B0B0E]'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {sz.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3: YOUTUBE MUSIC CATALOG */}
      {section === 'accounts' && (
        <div className="space-y-4">
          <div className="rounded-3xl bg-[#141418] border border-white/[0.07] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-[#EFF266] shrink-0">
                  <PlaySquare className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-base font-bold text-white">
                      YouTube Music
                    </h2>
                    {youtubeStatus?.configured && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#EFF266]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        API Oficial Ativa
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-400 truncate mt-0.5">
                    Curadoria de faixas oficiais com filtro de qualidade e importação por link
                  </p>
                </div>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const clean = youtubeInput.trim();
                if (!clean) return;
                onOpenExternalImport(clean);
                setYoutubeInput('');
              }}
              className="flex flex-col sm:flex-row gap-2.5 pt-2 border-t border-white/[0.06]"
            >
              <div className="relative flex-1">
                <Link2 className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={youtubeInput}
                  onChange={(e) => setYoutubeInput(e.target.value)}
                  placeholder="Link do YouTube (vídeo ou playlist) ou busca por artista..."
                  className="w-full h-10 pl-10 pr-3 rounded-xl bg-black/45 border border-white/[0.08] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#EFF266]"
                />
              </div>
              <button
                type="submit"
                disabled={!youtubeInput.trim()}
                className="h-10 px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white transition-colors disabled:opacity-45 shrink-0"
              >
                Abrir em Explorar
              </button>
            </form>

            {youtubeStatus && !youtubeStatus.configured && (
              <p className="text-xs text-zinc-500">
                Defina a variável YOUTUBE_API_KEY nas configurações de segredos do servidor para habilitar buscas completas pela API oficial.
              </p>
            )}
          </div>
        </div>
      )}

      {/* SECTION 4: IMPORT & STORAGE */}
      {section === 'storage' && (
        <div className="rounded-3xl bg-[#141418] border border-white/[0.07] p-5 sm:p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="font-display text-base font-bold text-white">
              Importação e Armazenamento
            </h2>
            <button
              type="button"
              onClick={onOpenDownloadModal}
              className="h-10 px-5 rounded-full bg-[#EFF266] text-[#0B0B0E] hover:bg-[#F5F782] text-xs font-bold inline-flex items-center gap-2 transition-colors"
            >
              <FolderDown className="w-4 h-4" />
              <span>Adicionar música ou link</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-center">
            <div className="rounded-2xl bg-black/35 border border-white/[0.06] p-4">
              <p className="font-mono text-xl font-bold text-white tabular-nums">
                {tracks.length}
              </p>
              <p className="text-xs text-zinc-400 mt-1">Faixas salvas</p>
            </div>
            <div className="rounded-2xl bg-black/35 border border-white/[0.06] p-4">
              <p className="font-mono text-xl font-bold text-white tabular-nums">
                {formatFileSize(totalSize)}
              </p>
              <p className="text-xs text-zinc-400 mt-1">Espaço em disco</p>
            </div>
            <div className="rounded-2xl bg-black/35 border border-white/[0.06] p-4">
              <p className="font-mono text-xl font-bold text-white tabular-nums">
                {syncedCount}
              </p>
              <p className="text-xs text-zinc-400 mt-1">Com letra na voz</p>
            </div>
          </div>

          <div className="pt-2 border-t border-white/[0.06] flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onExportCatalog}
              className="h-10 px-4 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-medium text-white inline-flex items-center gap-2 transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Exportar catálogo</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onUpdate(DEFAULT_SETTINGS);
                onNotify('Padrões de áudio e legenda restaurados.');
              }}
              className="h-10 px-4 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] text-xs font-medium text-zinc-300 inline-flex items-center gap-2 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restaurar padrões</span>
            </button>
          </div>
        </div>
      )}

      {showApkInfo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
          onClick={() => setShowApkInfo(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="apk-info-title"
            className="w-full max-w-sm rounded-3xl bg-[#121216] border border-white/[0.1] p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-2xl bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-[#EFF266] shrink-0">
                  <Smartphone className="w-4 h-4" />
                </div>
                <h2
                  id="apk-info-title"
                  className="font-display text-base font-bold text-white leading-tight"
                >
                  APK Android Nativo
                </h2>
              </div>
              <button
                type="button"
                aria-label="Fechar"
                onClick={() => setShowApkInfo(false)}
                className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-zinc-400 hover:text-white transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-zinc-300">
              {apkInfoMessage} O projeto nativo em Kotlin e Jetpack Compose está em{' '}
              <span className="font-mono text-white">android-native/</span> (sem WebView e sem PWA).
            </p>

            <div className="rounded-2xl bg-black/40 border border-white/[0.06] p-3.5 space-y-2 text-xs text-zinc-300 leading-relaxed">
              <p>
                <span className="text-white font-semibold">1.</span> No GitHub Actions (
                <span className="font-mono text-[#EFF266]">.github/workflows/build-android-apk.yml</span>
                ), o APK é gerado na nuvem e pode ser baixado direto no celular (sem precisar de PC).
              </p>
              <p>
                <span className="text-white font-semibold">2.</span> Para liberar o download direto por este botão, salve o arquivo em{' '}
                <span className="font-mono text-white">android-release/melodify.apk</span>.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowApkInfo(false)}
                className="h-9 px-4 rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-zinc-200 text-xs font-semibold transition-colors"
              >
                Fechar
              </button>
              <a
                href="/api/android/project"
                download="melodify-android-native.tar.gz"
                onClick={() => onNotify('Download do projeto Android iniciado.')}
                className="h-9 px-4 rounded-full bg-[#EFF266] hover:bg-[#F5F782] text-[#0B0B0E] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Baixar projeto Android</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
