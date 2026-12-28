const accentCache = new Map<string, string>();

const FALLBACK_ACCENT = '#F06A35';

export function parseHexRgb(
  hex: string,
  fallbackRgb: { r: number; g: number; b: number } = { r: 239, g: 242, b: 102 }
): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return fallbackRgb;
  }
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export function hexToRgba(
  hex: string,
  alpha: number,
  fallbackRgb?: { r: number; g: number; b: number }
): string {
  const { r, g, b } = parseHexRgb(hex, fallbackRgb);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;

  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

  let h = 0;
  if (max === rn) {
    h = (gn - bn) / d + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / d + 2;
  } else {
    h = (rn - gn) / d + 4;
  }
  return [h / 6, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const hue2rgb = (p: number, q: number, t: number) => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };

  let r: number;
  let g: number;
  let b: number;

  if (s === 0) {
    r = g = b = l;
  } else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }

  const toHex = (c: number) =>
    clamp(Math.round(c * 255), 0, 255)
      .toString(16)
      .padStart(2, '0');

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function getInitialCoverAccent(
  coverUrl?: string,
  trackAccent?: string
): string {
  if (coverUrl && accentCache.has(coverUrl)) {
    return accentCache.get(coverUrl)!;
  }
  if (
    trackAccent &&
    /^#[0-9a-f]{6}$/i.test(trackAccent) &&
    trackAccent.toLowerCase() !== '#eff266'
  ) {
    return trackAccent;
  }
  return FALLBACK_ACCENT;
}

export function extractCoverAccentColor(
  coverUrl: string | undefined,
  trackAccent?: string
): Promise<string> {
  const fallback = getInitialCoverAccent(coverUrl, trackAccent);
  if (!coverUrl) return Promise.resolve(fallback);
  if (accentCache.has(coverUrl)) {
    return Promise.resolve(accentCache.get(coverUrl)!);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';

    let settled = false;
    const finish = (color: string) => {
      if (settled) return;
      settled = true;
      resolve(color);
    };

    const timer = window.setTimeout(() => finish(fallback), 1600);

    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const size = 28;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          finish(fallback);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        let bestScore = -1;
        let bestH = 0;
        let bestS = 0;
        let bestL = 0;

        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let count = 0;

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 180) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];

          sumR += r;
          sumG += g;
          sumB += b;
          count += 1;

          const [h, s, l] = rgbToHsl(r, g, b);
          // Favor vivid mid-bright tones that pop on dark matte #121214
          if (l < 0.14 || l > 0.9 || s < 0.22) continue;
          const lightBias = 1 - Math.abs(l - 0.54) * 1.4;
          const score = s * 1.6 + lightBias * 0.8;
          if (score > bestScore) {
            bestScore = score;
            bestH = h;
            bestS = s;
            bestL = l;
          }
        }

        let hex = fallback;
        if (bestScore > 0) {
          hex = hslToHex(
            bestH,
            clamp(bestS * 1.05, 0.58, 0.9),
            clamp(bestL, 0.5, 0.62)
          );
        } else if (count > 0) {
          const [h, s, l] = rgbToHsl(sumR / count, sumG / count, sumB / count);
          if (s > 0.15) {
            hex = hslToHex(h, clamp(s, 0.45, 0.8), clamp(l, 0.52, 0.64));
          }
        }

        accentCache.set(coverUrl, hex);
        finish(hex);
      } catch {
        // Cross-origin canvas read blocked; keep clean fallback
        finish(fallback);
      }
    };

    img.onerror = () => {
      window.clearTimeout(timer);
      finish(fallback);
    };

    img.src = coverUrl;
  });
}
