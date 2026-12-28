import { useEffect, useState } from 'react';

/**
 * Lightweight passive scroll threshold hook.
 * Only triggers a state update when crossing the sticky-header threshold.
 */
export function useScrollProgress(threshold = 56) {
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    let lastScrolled = false;

    const onScroll = () => {
      const nextScrolled = (window.scrollY || 0) > threshold;
      if (nextScrolled !== lastScrolled) {
        lastScrolled = nextScrolled;
        setIsScrolled(nextScrolled);
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    return () => {
      window.removeEventListener('scroll', onScroll);
    };
  }, [threshold]);

  return { isScrolled };
}
