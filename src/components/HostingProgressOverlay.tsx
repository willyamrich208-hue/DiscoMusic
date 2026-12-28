import React, { useEffect, useRef } from 'react';
import {
  AlertCircle,
  Check,
  Disc3,
  DownloadCloud,
  Globe,
  Loader2,
  Minimize2,
  RotateCcw,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { HostingTaskItem } from '../types/music';

interface HostingProgressOverlayProps {
  tasks: HostingTaskItem[];
  minimized: boolean;
  onMinimize: () => void;
  onExpand: () => void;
  onDismissTask: (taskId: string) => void;
  onRetryTask: (taskId: string) => void;
  onClearFinished: () => void;
}

function getPhaseFraction(task: HostingTaskItem): number {
  if (task.status === 'done') return 1;
  if (task.status === 'queued') return 0.04;
  if (task.status === 'error') return 1;
  if (task.phase === 'reading') return 0.14;
  if (task.phase === 'transferring') {
    return 0.22 + ((task.transferPercent ?? 25) / 100) * 0.44;
  }
  if (task.phase === 'syncing') return 0.82;
  return 0.96;
}

function getPhaseLabel(task: HostingTaskItem): string {
  if (task.status === 'queued') return 'Na fila';
  if (task.status === 'done') return 'Adicionada à coleção';
  if (task.status === 'error') return task.error || 'Falha na transferência';
  switch (task.phase) {
    case 'reading':
      return task.source === 'upload'
        ? 'Lendo áudio e capa'
        : 'Conectando à fonte';
    case 'transferring':
      return task.source === 'upload'
        ? `Enviando${typeof task.transferPercent === 'number' ? ` · ${task.transferPercent}%` : ''}`
        : `Baixando${typeof task.transferPercent === 'number' ? ` · ${task.transferPercent}%` : ''}`;
    case 'syncing':
      return 'Sincronizando letra';
    case 'finalizing':
      return 'Finalizando';
    default:
      return 'Em andamento';
  }
}

function getSourceIcon(source: HostingTaskItem['source']) {
  if (source === 'upload') return UploadCloud;
  if (source === 'url') return Globe;
  return DownloadCloud;
}

function getSourceLabel(source: HostingTaskItem['source']) {
  if (source === 'upload') return 'Upload';
  if (source === 'url') return 'Link';
  return 'Plataforma';
}

export const HostingProgressOverlay: React.FC<HostingProgressOverlayProps> = ({
  tasks,
  minimized,
  onMinimize,
  onExpand,
  onDismissTask,
  onRetryTask,
  onClearFinished,
}) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (tasks.length === 0 || minimized) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const dialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (dialogs.length > 0 && dialogs[dialogs.length - 1] !== dialogRef.current) {
        return;
      }
      onMinimize();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tasks.length, minimized, onMinimize]);

  if (tasks.length === 0) return null;

  const activeTasks = tasks.filter((t) => t.status === 'active');
  const queuedTasks = tasks.filter((t) => t.status === 'queued');
  const doneTasks = tasks.filter((t) => t.status === 'done');
  const errorTasks = tasks.filter((t) => t.status === 'error');
  const pendingCount = activeTasks.length + queuedTasks.length;

  const aggregateFraction =
    tasks.reduce((sum, t) => sum + getPhaseFraction(t), 0) / Math.max(1, tasks.length);

  const primaryTask =
    activeTasks[0] || queuedTasks[0] || errorTasks[0] || doneTasks[doneTasks.length - 1];

  const statusSummary =
    pendingCount > 0
      ? [
          `${pendingCount} ${pendingCount === 1 ? 'em andamento' : 'em andamento'}`,
          doneTasks.length > 0 ? `${doneTasks.length} pronta${doneTasks.length === 1 ? '' : 's'}` : '',
          errorTasks.length > 0 ? `${errorTasks.length} erro${errorTasks.length === 1 ? '' : 's'}` : '',
        ]
          .filter(Boolean)
          .join(' · ')
      : errorTasks.length > 0
        ? `${doneTasks.length} pronta${doneTasks.length === 1 ? '' : 's'} · ${errorTasks.length} erro${errorTasks.length === 1 ? '' : 's'}`
        : `${doneTasks.length} ${doneTasks.length === 1 ? 'música concluída' : 'músicas concluídas'}`;

  if (minimized) {
    return (
      <div className="fixed bottom-[calc(190px+env(safe-area-inset-bottom))] lg:bottom-32 right-4 lg:right-auto lg:left-[280px] z-[75] animate-modal-pop">
        <button
          type="button"
          onClick={onExpand}
          className={`flex items-center gap-3 rounded-2xl bg-[#151519]/97 hover:bg-[#1C1C22] border px-3.5 py-2.5 shadow-[0_10px_28px_rgba(0,0,0,0.65)] max-w-[310px] text-left transition-colors ${
            errorTasks.length > 0 && pendingCount === 0
              ? 'border-rose-500/45'
              : 'border-[#EFF266]/45'
          }`}
        >
          <span
            className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
              pendingCount > 0
                ? 'bg-[#EFF266]/15 text-[#EFF266]'
                : errorTasks.length > 0
                  ? 'bg-rose-500/15 text-rose-300'
                  : 'bg-[#EFF266]/15 text-[#EFF266]'
            }`}
          >
            {pendingCount > 0 ? (
              <Disc3 className="w-4 h-4 animate-[spin_2s_linear_infinite]" />
            ) : errorTasks.length > 0 ? (
              <AlertCircle className="w-4 h-4" />
            ) : (
              <Check className="w-4 h-4 stroke-[2.5]" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white truncate">
              {pendingCount > 1
                ? `${activeTasks.length || 1} transferindo simultaneamente`
                : primaryTask?.trackTitle || 'Transferências'}
            </p>
            <p className="text-[11px] text-zinc-400 truncate mt-0.5">{statusSummary}</p>
            <div className="mt-1.5 h-1 w-full rounded-full bg-white/10 overflow-hidden">
              <div
                className={`h-full origin-left transition-transform duration-300 ${
                  errorTasks.length > 0 && pendingCount === 0
                    ? 'bg-rose-400'
                    : 'bg-[#EFF266]'
                }`}
                style={{ transform: `scaleX(${aggregateFraction})` }}
              />
            </div>
          </div>
          <span
            className={`font-mono text-[11px] font-semibold tabular-nums shrink-0 ${
              errorTasks.length > 0 && pendingCount === 0
                ? 'text-rose-300'
                : 'text-[#EFF266]'
            }`}
          >
            {Math.round(aggregateFraction * 100)}%
          </span>
        </button>
      </div>
    );
  }

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-[80] bg-[#0B0B0E]/88 flex items-end sm:items-center justify-center p-0 sm:p-5 animate-view-enter"
      role="dialog"
      aria-modal="true"
      aria-label="Fila de transferências"
      onClick={onMinimize}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full sm:max-w-lg max-h-[88dvh] flex flex-col rounded-t-[28px] sm:rounded-[28px] bg-[#131317] border border-white/[0.12] shadow-[0_32px_90px_rgba(0,0,0,0.85)] animate-modal-pop overflow-hidden pb-[env(safe-area-inset-bottom)] sm:pb-0"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3.5 border-b border-white/[0.08] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-[#1C1C22] border border-white/12 flex items-center justify-center shrink-0">
              {pendingCount > 0 ? (
                <Disc3 className="w-5 h-5 text-[#EFF266] animate-[spin_2.4s_linear_infinite]" />
              ) : errorTasks.length > 0 ? (
                <AlertCircle className="w-5 h-5 text-rose-400" />
              ) : (
                <Check className="w-5 h-5 text-[#EFF266] stroke-[2.5]" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-white truncate">
                Fila de músicas
              </h2>
              <p className="text-xs text-zinc-400 truncate">{statusSummary}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {(doneTasks.length > 0 || errorTasks.length > 0) && (
              <button
                type="button"
                onClick={onClearFinished}
                className="h-9 px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-medium text-zinc-300 hover:text-white inline-flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Limpar</span>
              </button>
            )}
            <button
              type="button"
              onClick={onMinimize}
              aria-label="Minimizar fila e continuar usando o app"
              className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300 hover:text-white flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Aggregate progress bar */}
        <div className="px-5 pt-3 pb-1 shrink-0">
          <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
            <div
              className={`h-full w-full rounded-full origin-left transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                errorTasks.length > 0 && pendingCount === 0
                  ? 'bg-rose-400'
                  : 'bg-[#EFF266]'
              }`}
              style={{ transform: `scaleX(${aggregateFraction})` }}
            />
          </div>
        </div>

        {/* Scrollable task list */}
        <ul className="flex-1 overflow-y-auto studio-scroll px-5 py-3 space-y-2">
          {tasks.map((task) => {
            const SourceIcon = getSourceIcon(task.source);
            const frac = getPhaseFraction(task);
            const isActive = task.status === 'active';
            const isDone = task.status === 'done';
            const isError = task.status === 'error';

            return (
              <li
                key={task.id}
                className={`rounded-2xl border px-3.5 py-2.5 transition-colors ${
                  isActive
                    ? 'bg-[#EFF266]/[0.07] border-[#EFF266]/35'
                    : isError
                      ? 'bg-rose-500/[0.08] border-rose-500/30'
                      : isDone
                        ? 'bg-white/[0.03] border-white/[0.07]'
                        : 'bg-white/[0.02] border-white/[0.06]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                      isDone
                        ? 'bg-[#EFF266] text-[#0B0B0E]'
                        : isError
                          ? 'bg-rose-500/20 text-rose-300'
                          : isActive
                            ? 'bg-[#EFF266]/20 text-[#EFF266]'
                            : 'bg-white/[0.06] text-zinc-400'
                    }`}
                  >
                    {isDone ? (
                      <Check className="w-4 h-4 stroke-[2.5]" />
                    ) : isError ? (
                      <AlertCircle className="w-4 h-4" />
                    ) : isActive ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <SourceIcon className="w-4 h-4" />
                    )}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <p className="text-xs sm:text-[13px] font-semibold text-white truncate">
                        {task.trackTitle}
                      </p>
                      <span className="text-[10px] font-medium text-zinc-500 shrink-0">
                        {getSourceLabel(task.source)}
                      </span>
                    </div>
                    <p
                      className={`text-[11px] truncate mt-0.5 ${
                        isError ? 'text-rose-300' : 'text-zinc-400'
                      }`}
                    >
                      {task.trackArtist && !isError
                        ? `${task.trackArtist} · ${getPhaseLabel(task)}`
                        : getPhaseLabel(task)}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isActive && (
                      <span className="font-mono text-[11px] font-semibold text-[#EFF266] tabular-nums">
                        {Math.round(frac * 100)}%
                      </span>
                    )}
                    {isError && (
                      <button
                        type="button"
                        onClick={() => onRetryTask(task.id)}
                        aria-label={`Tentar novamente ${task.trackTitle}`}
                        className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white flex items-center justify-center transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {(isDone || isError) && (
                      <button
                        type="button"
                        onClick={() => onDismissTask(task.id)}
                        aria-label={`Remover ${task.trackTitle} da lista`}
                        className="w-8 h-8 rounded-full hover:bg-white/[0.1] text-zinc-400 hover:text-white flex items-center justify-center transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {isActive && (
                  <div className="mt-2 h-1 w-full rounded-full bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full w-full rounded-full bg-[#EFF266] origin-left transition-transform duration-300"
                      style={{ transform: `scaleX(${frac})` }}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-white/[0.08] shrink-0">
          <button
            type="button"
            onClick={onMinimize}
            className="w-full h-10 rounded-full bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.08] text-xs font-medium text-zinc-200 inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Minimize2 className="w-3.5 h-3.5" />
            <span>Continuar usando em segundo plano</span>
          </button>
        </div>
      </div>
    </div>
  );
};
