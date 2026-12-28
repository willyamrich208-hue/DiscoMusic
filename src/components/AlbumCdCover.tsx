import React from 'react';
import { CoverArtwork } from './CoverArtwork';

interface AlbumCdCoverProps {
  src: string;
  alt: string;
  /** True when this exact track/album/playlist is actively playing right now */
  isPlaying?: boolean;
  /** True when this track is selected (even if paused), peeks slightly further */
  isActive?: boolean;
  /** Shows subtle stacked layers behind the front cover for pile/album cards */
  stacked?: boolean;
  /** Layout preset */
  variant?: 'card' | 'row' | 'hero';
  /** Optional overlay rendered inside the front cover (e.g. play button) */
  children?: React.ReactNode;
  className?: string;
}

/**
 * Displays a square front cover sleeve with a circular CD stamped with the
 * same cover artwork peeking behind it. When `isPlaying` is true, the CD
 * slides smoothly outward and spins continuously.
 */
export const AlbumCdCover: React.FC<AlbumCdCoverProps> = React.memo(
  ({
    src,
    alt,
    isPlaying = false,
    isActive = false,
    stacked = false,
    variant = 'card',
    children,
    className = '',
  }) => {
    const isRow = variant === 'row';
    const isHero = variant === 'hero';

    const containerClass = isRow
      ? 'relative w-[68px] h-12 shrink-0 select-none'
      : isHero
        ? 'relative w-full aspect-[1.42/1] select-none'
        : 'relative w-full aspect-[1.42/1] select-none';

    const discSlideClass = isPlaying
      ? 'translate-x-[15%]'
      : isActive
        ? 'translate-x-[8%]'
        : 'translate-x-0 group-hover:translate-x-[10%]';

    return (
      <div className={`${containerClass} ${className}`}>
        {/* Subtle stacked pile backing edges for albums/collections */}
        {stacked && !isRow && (
          <>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-[4%] right-[33%] -top-2 h-2.5 rounded-t-lg bg-white/[0.06] border border-b-0 border-white/[0.07]"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-[2%] right-[31%] -top-1 h-2 rounded-t-lg bg-white/[0.1] border border-b-0 border-white/[0.09]"
            />
          </>
        )}

        {/* Sliding CD carrier (separated from spin transform for smooth pause) */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute top-[4%] bottom-[4%] left-[25%] aspect-square z-0 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${discSlideClass}`}
        >
          <div
            className={`relative w-full h-full rounded-full overflow-hidden shadow-[0_8px_22px_rgba(0,0,0,0.72)] ring-1 ring-white/25 bg-[#121216] cd-disc-spin ${
              isPlaying ? '' : 'cd-disc-paused'
            }`}
          >
            {/* Cover artwork stamped across the spinning CD face */}
            <CoverArtwork
              src={src}
              alt=""
              className="absolute inset-0 w-full h-full object-cover scale-[1.06]"
            />

            {/* Subtle optical disc sheen and radial micro-grooves */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  'conic-gradient(from 15deg, rgba(255,255,255,0.22) 0deg, rgba(255,255,255,0.02) 48deg, rgba(239,242,102,0.10) 95deg, rgba(255,255,255,0.04) 150deg, rgba(255,255,255,0.24) 205deg, rgba(255,255,255,0.02) 260deg, rgba(160,210,255,0.12) 315deg, rgba(255,255,255,0.22) 360deg)',
              }}
            />
            <div
              className="absolute inset-0 rounded-full"
              style={{
                boxShadow:
                  'inset 0 0 0 1px rgba(255,255,255,0.22), inset 0 0 18px rgba(0,0,0,0.35)',
              }}
            />

            {/* Inner translucent polycarbonate hub ring */}
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[30%] h-[30%] rounded-full bg-black/35 ring-1 ring-white/40 flex items-center justify-center">
              {/* Outer shiny collar */}
              <div className="w-[62%] h-[62%] rounded-full bg-white/15 ring-1 ring-white/35 flex items-center justify-center">
                {/* Spindle center hole */}
                <div className="w-[54%] h-[54%] rounded-full bg-[#0B0B0E] ring-1 ring-white/50 shadow-inner" />
              </div>
            </div>
          </div>
        </div>

        {/* Front square cover sleeve */}
        <div
          className={`relative z-10 h-full aspect-square overflow-hidden bg-[#141418] ${
            isRow
              ? 'rounded-lg shadow-[4px_0_12px_rgba(0,0,0,0.68)] ring-1 ring-white/[0.1]'
              : 'rounded-xl shadow-[8px_0_24px_rgba(0,0,0,0.72)] ring-1 ring-white/[0.1]'
          }`}
        >
          <CoverArtwork
            src={src}
            alt={alt}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
          {/* Subtle sleeve edge shine */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-black/20 via-transparent to-white/[0.08]"
          />
          {children}
        </div>
      </div>
    );
  }
);

AlbumCdCover.displayName = 'AlbumCdCover';
