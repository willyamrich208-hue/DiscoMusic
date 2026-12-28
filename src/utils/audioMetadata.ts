const PALETTES = [
  ['#1e1b4b', '#312e81', '#f59e0b'],
  ['#09090b', '#18181b', '#38bdf8'],
  ['#1f1215', '#4c1d24', '#fb7185'],
  ['#0b191e', '#11303b', '#2dd4bf'],
  ['#18122b', '#2e235c', '#a78bfa'],
  ['#1c1917', '#44403c', '#e7e5e4'],
];

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function hashText(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export function generateFallbackCover(
  title: string,
  artist: string
): { coverUrl: string; accentColor: string } {
  const seed = hashText(`${title}|${artist}`);
  const palette = PALETTES[seed % PALETTES.length];
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    return {
      coverUrl: '/src/assets/images/album_midnight_synth_1797374562330.jpg',
      accentColor: palette[2],
    };
  }

  const grad = ctx.createLinearGradient(0, 0, 640, 640);
  grad.addColorStop(0, palette[0]);
  grad.addColorStop(0.6, palette[1]);
  grad.addColorStop(1, '#070709');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 640, 640);

  const rad = ctx.createRadialGradient(
    220 + (seed % 200),
    200 + (seed % 140),
    20,
    320,
    320,
    360
  );
  rad.addColorStop(0, `${palette[2]}55`);
  rad.addColorStop(0.55, `${palette[2]}14`);
  rad.addColorStop(1, 'transparent');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 640, 640);

  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.lineWidth = 1.5;
  for (let r = 80; r <= 240; r += 32) {
    ctx.beginPath();
    ctx.arc(320, 320, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(320, 320, 48, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fill();
  ctx.strokeStyle = `${palette[2]}99`;
  ctx.lineWidth = 2;
  ctx.stroke();

  const initials = (title.trim()[0] || 'M').toUpperCase();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = '700 32px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(initials, 320, 322);

  return {
    coverUrl: canvas.toDataURL('image/jpeg', 0.9),
    accentColor: palette[2],
  };
}

function decodeId3Text(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  const encoding = bytes[0];
  const content = bytes.slice(1);
  try {
    if (encoding === 1 || encoding === 2) {
      const decoder = new TextDecoder(encoding === 1 ? 'utf-16' : 'utf-16be');
      return decoder.decode(content).replace(/\0/g, '').trim();
    }
    if (encoding === 3) {
      return new TextDecoder('utf-8').decode(content).replace(/\0/g, '').trim();
    }
    return new TextDecoder('iso-8859-1').decode(content).replace(/\0/g, '').trim();
  } catch {
    return '';
  }
}

function extractEmbeddedPicture(bytes: Uint8Array): string | null {
  try {
    let idx = 1;
    while (idx < bytes.length && bytes[idx] !== 0) idx++;
    const mimeRaw = new TextDecoder('iso-8859-1').decode(bytes.slice(1, idx)).trim();
    const mime = mimeRaw.startsWith('image/') ? mimeRaw : 'image/jpeg';
    idx += 2;
    const encoding = bytes[0];
    if (encoding === 1 || encoding === 2) {
      while (idx + 1 < bytes.length && !(bytes[idx] === 0 && bytes[idx + 1] === 0)) {
        idx += 2;
      }
      idx += 2;
    } else {
      while (idx < bytes.length && bytes[idx] !== 0) idx++;
      idx += 1;
    }
    if (idx >= bytes.length) return null;
    const imgBytes = bytes.slice(idx);
    if (imgBytes.length < 32) return null;

    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < imgBytes.length; i += chunkSize) {
      binary += String.fromCharCode(...imgBytes.subarray(i, i + chunkSize));
    }
    return `data:${mime};base64,${btoa(binary)}`;
  } catch {
    return null;
  }
}

async function parseId3Tags(blob: Blob): Promise<{
  title?: string;
  artist?: string;
  album?: string;
  coverUrl?: string;
  lyricsLrc?: string;
}> {
  try {
    const headerBuf = await blob.slice(0, 512 * 1024).arrayBuffer();
    const bytes = new Uint8Array(headerBuf);
    if (bytes.length < 10) return {};
    if (bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) {
      return {};
    }

    const version = bytes[3];
    if (version !== 3 && version !== 4) return {};

    const tagSize =
      ((bytes[6] & 0x7f) << 21) |
      ((bytes[7] & 0x7f) << 14) |
      ((bytes[8] & 0x7f) << 7) |
      (bytes[9] & 0x7f);

    const limit = Math.min(bytes.length, 10 + tagSize);
    let pos = 10;
    const out: {
      title?: string;
      artist?: string;
      album?: string;
      coverUrl?: string;
      lyricsLrc?: string;
    } = {};

    while (pos + 10 < limit) {
      const frameId = String.fromCharCode(
        bytes[pos],
        bytes[pos + 1],
        bytes[pos + 2],
        bytes[pos + 3]
      );
      if (!/^[A-Z0-9]{4}$/.test(frameId)) break;

      const frameSize =
        version === 4
          ? ((bytes[pos + 4] & 0x7f) << 21) |
            ((bytes[pos + 5] & 0x7f) << 14) |
            ((bytes[pos + 6] & 0x7f) << 7) |
            (bytes[pos + 7] & 0x7f)
          : (bytes[pos + 4] << 24) |
            (bytes[pos + 5] << 16) |
            (bytes[pos + 6] << 8) |
            bytes[pos + 7];

      if (frameSize <= 0 || pos + 10 + frameSize > limit) break;
      const frameData = bytes.slice(pos + 10, pos + 10 + frameSize);

      if (frameId === 'TIT2') out.title = decodeId3Text(frameData);
      else if (frameId === 'TPE1') out.artist = decodeId3Text(frameData);
      else if (frameId === 'TALB') out.album = decodeId3Text(frameData);
      else if (frameId === 'APIC' && !out.coverUrl) {
        const pic = extractEmbeddedPicture(frameData);
        if (pic) out.coverUrl = pic;
      } else if (frameId === 'USLT' && frameData.length > 5 && !out.lyricsLrc) {
        const encoding = frameData[0];
        let idx = 4; // skip encoding + 3-byte language code
        if (encoding === 1 || encoding === 2) {
          while (idx + 1 < frameData.length && !(frameData[idx] === 0 && frameData[idx + 1] === 0)) {
            idx += 2;
          }
          idx += 2;
        } else {
          while (idx < frameData.length && frameData[idx] !== 0) idx++;
          idx += 1;
        }
        if (idx < frameData.length) {
          const textBytes = new Uint8Array(frameData.length - idx + 1);
          textBytes[0] = encoding;
          textBytes.set(frameData.slice(idx), 1);
          const decoded = decodeId3Text(textBytes);
          if (decoded) out.lyricsLrc = decoded;
        }
      }

      pos += 10 + frameSize;
    }

    return out;
  } catch {
    return {};
  }
}

export function parseFilenameMetadata(filename: string): {
  title: string;
  artist: string;
  format: string;
} {
  const extMatch = filename.match(/\.([a-zA-Z0-9]{2,5})$/);
  const format = extMatch ? extMatch[1].toUpperCase() : 'AUDIO';
  let base = filename.replace(/\.[^/.]+$/, '').replace(/_/g, ' ').trim();
  base = base.replace(/^\d{1,2}\s*[-.]\s*/, '').trim();

  const splitMatch = base.split(/\s+[-–—]\s+/);
  if (splitMatch.length >= 2) {
    return {
      artist: splitMatch[0].trim() || 'Artista Desconhecido',
      title: splitMatch.slice(1).join(' - ').trim() || base,
      format,
    };
  }

  return {
    title: base || 'Música Baixada',
    artist: 'Minha Biblioteca',
    format,
  };
}

export function readAudioDuration(blob: Blob): Promise<number> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(blob);
    const audio = new Audio();
    let settled = false;

    const finish = (dur: number) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(objectUrl);
      audio.removeAttribute('src');
      resolve(Number.isFinite(dur) && dur > 0 ? dur : 0);
    };

    const timer = window.setTimeout(() => finish(0), 3500);

    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      window.clearTimeout(timer);
      finish(audio.duration);
    };
    audio.onerror = () => {
      window.clearTimeout(timer);
      finish(0);
    };
    audio.src = objectUrl;
  });
}

export async function extractAudioMetadata(
  file: File | Blob,
  originalName: string
): Promise<{
  title: string;
  artist: string;
  album: string;
  duration: number;
  format: string;
  coverDataUrl: string;
  accentColor: string;
  lyricsLrc?: string;
}> {
  const parsed = parseFilenameMetadata(originalName);
  const [id3, duration] = await Promise.all([
    parseId3Tags(file),
    readAudioDuration(file),
  ]);

  const title = id3.title || parsed.title;
  const artist = id3.artist || parsed.artist;
  const album = id3.album || 'Minha Biblioteca';
  const fallback = generateFallbackCover(title, artist);
  const coverDataUrl = id3.coverUrl || fallback.coverUrl;
  const format =
    parsed.format === 'AUDIO' && file.type.includes('wav') ? 'WAV' : parsed.format;

  return {
    title,
    artist,
    album,
    duration,
    format,
    coverDataUrl,
    accentColor: fallback.accentColor,
    lyricsLrc: id3.lyricsLrc,
  };
}
