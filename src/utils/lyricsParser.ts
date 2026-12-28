import { LyricLine, LyricWord } from '../types/music';

const LRC_TIME_RE = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const ENHANCED_WORD_RE = /<(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?>([^<]*)/g;

function toSeconds(minsStr: string, secsStr: string, fracRaw = '0'): number {
  const mins = Number(minsStr);
  const secs = Number(secsStr);
  const frac =
    fracRaw.length === 3
      ? Number(fracRaw) / 1000
      : Number(fracRaw.padEnd(2, '0')) / 100;
  return mins * 60 + secs + frac;
}

function parseEnhancedWords(rawText: string): {
  cleanText: string;
  words?: LyricWord[];
} {
  const matches = [...rawText.matchAll(ENHANCED_WORD_RE)];
  if (matches.length === 0) {
    return { cleanText: rawText.trim() };
  }

  const rawWords: Array<{ text: string; startTime: number }> = [];
  for (const m of matches) {
    const startTime = toSeconds(m[1], m[2], m[3]);
    const piece = m[4].trim();
    if (!piece) continue;
    const tokens = piece.split(/\s+/).filter(Boolean);
    if (tokens.length === 1) {
      rawWords.push({ text: tokens[0], startTime });
    } else {
      // Handle multi-word chunk under a single enhanced timestamp
      tokens.forEach((tok) => rawWords.push({ text: tok, startTime }));
    }
  }

  if (rawWords.length === 0) {
    return { cleanText: rawText.replace(/<[^>]+>/g, '').trim() };
  }

  const words: LyricWord[] = rawWords.map((w, idx) => {
    const next = rawWords[idx + 1];
    const startTime = w.startTime;
    const fallbackEnd = startTime + Math.max(0.22, w.text.length * 0.08);
    const endTime = next && next.startTime > startTime ? next.startTime : fallbackEnd;
    return { text: w.text, startTime, endTime };
  });

  return {
    cleanText: words.map((w) => w.text).join(' '),
    words,
  };
}

export function formatLrcTimestamp(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const hundredths = Math.floor((safe - Math.floor(safe)) * 100);
  return `[${mins.toString().padStart(2, '0')}:${secs
    .toString()
    .padStart(2, '0')}.${hundredths.toString().padStart(2, '0')}]`;
}

export function parseLyrics(raw?: string): LyricLine[] {
  if (!raw || !raw.trim()) return [];
  const rawLines = raw.split(/\r?\n/);
  const parsed: LyricLine[] = [];

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i].trim();
    if (!line) continue;

    // Skip LRC metadata headers like [ar:Artist], [ti:Title]
    if (/^\[(ar|ti|al|by|offset):/i.test(line)) continue;

    const matches = [...line.matchAll(LRC_TIME_RE)];
    if (matches.length > 0) {
      const body = line.replace(LRC_TIME_RE, '').trim();
      if (!body) continue;
      const { cleanText, words } = parseEnhancedWords(body);
      if (!cleanText) continue;

      for (const m of matches) {
        const time = toSeconds(m[1], m[2], m[3]);
        parsed.push({
          id: `l_${i}_${time}_${Math.random().toString(36).slice(2, 6)}`,
          time,
          text: cleanText,
          words,
        });
      }
    } else {
      parsed.push({
        id: `l_${i}_plain_${Math.random().toString(36).slice(2, 6)}`,
        time: null,
        text: line,
      });
    }
  }

  // Sort timestamped lines chronologically while preserving plain lines order
  const hasTimestamps = parsed.some((l) => l.time !== null);
  if (hasTimestamps) {
    return parsed.sort((a, b) => {
      if (a.time === null && b.time === null) return 0;
      if (a.time === null) return 1;
      if (b.time === null) return -1;
      return a.time - b.time;
    });
  }

  return parsed;
}

export function serializeLyricsToLrc(lines: LyricLine[]): string {
  return lines
    .map((line) =>
      line.time !== null
        ? `${formatLrcTimestamp(line.time)} ${line.text}`
        : line.text
    )
    .join('\n');
}

function getWordCadenceWeight(word: string): number {
  const lettersOnly = word.replace(/[^\p{L}\p{N}]/gu, '');
  const baseLen = Math.max(1.8, Math.pow(Math.max(1, lettersOnly.length), 0.88));
  let pauseBoost = 0;
  if (/[,;:]$/.test(word)) pauseBoost = 1.6;
  else if (/[.!?…]$/.test(word)) pauseBoost = 2.2;
  else if (/[—-]$/.test(word)) pauseBoost = 1.1;
  return baseLen + pauseBoost;
}

/**
 * Returns timed per-word slices for a line so each spoken part illuminates
 * on the singer's cadence. Uses enhanced LRC <mm:ss.xx> tags when present,
 * otherwise distributes the vocal phrase window weighted by word length and punctuation.
 */
export function buildTimedWords(
  line: LyricLine,
  nextLineTime: number | null,
  trackDuration: number
): LyricWord[] {
  const tokens = line.text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];

  if (line.words && line.words.length > 0) {
    // Refine the final word's end boundary if the next line starts later
    return line.words.map((w, idx, arr) => {
      if (idx === arr.length - 1 && nextLineTime !== null && nextLineTime > w.startTime) {
        return { ...w, endTime: Math.min(nextLineTime, Math.max(w.endTime, w.startTime + 0.45)) };
      }
      return w;
    });
  }

  const start = line.time ?? 0;
  const fallbackSpan =
    nextLineTime !== null && nextLineTime > start
      ? nextLineTime - start
      : trackDuration > start
        ? trackDuration - start
        : 4;

  const weights = tokens.map(getWordCadenceWeight);
  const totalWeight = weights.reduce((acc, w) => acc + w, 0) || tokens.length;

  // Keep long instrumental breaks from stretching words unnaturally slowly
  const naturalPhraseCap = Math.max(1.15, totalWeight * 0.145);
  const activeSpan = Math.max(0.45, Math.min(fallbackSpan * 0.94, naturalPhraseCap));

  let cursor = start;
  return tokens.map((word, idx) => {
    const share = (weights[idx] / totalWeight) * activeSpan;
    const isPausal = /[,;:.!?…]$/.test(word);
    const speakDuration = Math.max(0.08, isPausal ? share * 0.78 : share);
    const wordStart = cursor;
    const wordEnd = wordStart + speakDuration;
    cursor += share;
    return {
      text: word,
      startTime: wordStart,
      endTime: wordEnd,
    };
  });
}

export function getActiveLyricState(
  lines: LyricLine[],
  currentTime: number,
  trackDuration: number
): { activeIndex: number; progress: number; hasSyncedTimestamps: boolean } {
  if (lines.length === 0) {
    return { activeIndex: -1, progress: 0, hasSyncedTimestamps: false };
  }

  const timed = lines.filter((l) => l.time !== null);
  if (timed.length === 0) {
    return { activeIndex: -1, progress: 0, hasSyncedTimestamps: false };
  }

  let activeIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].time;
    if (t !== null && currentTime >= t - 0.08) {
      activeIdx = i;
    }
  }

  if (activeIdx === -1) {
    return { activeIndex: -1, progress: 0, hasSyncedTimestamps: true };
  }

  const currentStart = lines[activeIdx].time ?? 0;
  let nextTime = trackDuration > currentStart ? trackDuration : currentStart + 4;
  for (let j = activeIdx + 1; j < lines.length; j++) {
    if (lines[j].time !== null) {
      nextTime = lines[j].time as number;
      break;
    }
  }

  const span = Math.max(0.4, nextTime - currentStart);
  const progress = Math.min(1, Math.max(0, (currentTime - currentStart) / span));

  return {
    activeIndex: activeIdx,
    progress,
    hasSyncedTimestamps: true,
  };
}
