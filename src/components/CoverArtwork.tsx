import React, { useEffect, useState } from 'react';
import { Disc3 } from 'lucide-react';

interface CoverArtworkProps {
  src: string;
  alt: string;
  className?: string;
  accentColor?: string;
}

export const CoverArtwork: React.FC<CoverArtworkProps> = React.memo(
  ({ src, alt, className = '' }) => {
    const [failed, setFailed] = useState(false);

    useEffect(() => {
      setFailed(false);
    }, [src]);

    if (failed || !src) {
      return (
        <div
          className={`flex items-center justify-center bg-[#121318] text-zinc-500 ${className}`}
          aria-label={alt}
        >
          <Disc3 className="w-7 h-7 opacity-70" />
        </div>
      );
    }

    return (
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={className}
      />
    );
  }
);

CoverArtwork.displayName = 'CoverArtwork';
