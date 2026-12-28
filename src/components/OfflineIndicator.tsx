import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-[max(0.75rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[75] inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-500 text-[#0B0B0E] text-[11px] font-bold shadow-[0_6px_18px_rgba(0,0,0,0.4)]"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Modo offline — usando cache local</span>
    </div>
  );
};
