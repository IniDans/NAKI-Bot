import { appLogger } from '../../utils/logger.js';
import type { Track } from './logic.js';

/**
 * Time-synced lyrics from LRCLIB (free, no key). Lyrics are fetched while a song plays
 * and never stored beyond a small in-memory cache.
 */

export interface LyricLine {
  ms: number;
  text: string;
}

const TIME_TAG = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;

/** Turns LRC text into lines sorted by time. Handles several time tags per line and [offset:]. */
export function parseLrc(lrc: string): LyricLine[] {
  const offset = Number(/\[offset:\s*([+-]?\d+)\s*\]/i.exec(lrc)?.[1] ?? 0);
  const lines: LyricLine[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const times: number[] = [];
    let rest = raw;
    TIME_TAG.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = TIME_TAG.exec(raw))) {
      const fraction = match[3] ? Number(match[3].padEnd(3, '0')) : 0;
      times.push(Number(match[1]) * 60_000 + Number(match[2]) * 1000 + fraction);
      rest = rest.replace(match[0], '');
    }
    if (!times.length) continue;
    const text = rest.trim();
    for (const ms of times) lines.push({ ms: Math.max(0, ms - offset), text });
  }
  return lines.sort((a, b) => a.ms - b.ms);
}

/** Index of the line being sung at `ms`, or -1 before the first line. */
export function lineAt(lines: LyricLine[], ms: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].ms <= ms) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

const NOISE = /\s*[([【][^)\]】]*[)\]】]/g;
const FEAT = /\s+(?:ft\.?|feat\.?|featuring)\s.+$/i;

/** Best guess at the real song name and artist, e.g. from "Artist - Song (Official Video)". */
export function songInfo(track: Pick<Track, 'title' | 'author' | 'source'>): { name: string; artist: string } {
  if (track.source === 'spotify') {
    return { name: track.title.replace(NOISE, '').replace(FEAT, '').trim() || track.title, artist: track.author.split(',')[0].trim() };
  }
  const title = track.title.replace(NOISE, '').split(/\s[|｜]\s/)[0].trim();
  const dash = /^(.+?)\s+[-–—]\s+(.+)$/.exec(title);
  const artist = (dash ? dash[1] : track.author)
    .replace(/\s*-\s*topic$/i, '')
    .replace(/vevo$/i, '')
    .replace(/\s+official$/i, '')
    .replace(FEAT, '')
    .trim();
  const name = (dash ? dash[2] : title).replace(FEAT, '').replace(/["“”]/g, '').trim();
  return { name: name || title, artist };
}

interface LrcLibResult {
  duration: number | null;
  instrumental: boolean;
  syncedLyrics: string | null;
}

/** Picks a result whose length matches the song, so the timing lines up. */
export function pickSynced(results: LrcLibResult[], durationSec: number | null): string | null {
  const synced = results.filter((r) => !r.instrumental && r.syncedLyrics?.trim());
  if (!synced.length) return null;
  if (!durationSec) return synced[0].syncedLyrics;
  const gap = (r: LrcLibResult) => (r.duration ? Math.abs(r.duration - durationSec) : Infinity);
  const best = synced.reduce((a, b) => (gap(b) < gap(a) ? b : a));
  // Music videos often have a long intro; wrong timing is worse than no lyrics.
  return gap(best) <= 8 ? best.syncedLyrics : null;
}

const CACHE_LIMIT = 200;
const cache = new Map<string, LyricLine[] | null>();

async function search(params: Record<string, string>): Promise<LrcLibResult[]> {
  const res = await fetch(`https://lrclib.net/api/search?${new URLSearchParams(params)}`, {
    headers: { 'User-Agent': 'NAKI-Bot/1.0 (Discord music bot)' },
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new Error(`LRCLIB answered ${res.status}`);
  const body = (await res.json()) as unknown;
  return Array.isArray(body) ? (body as LrcLibResult[]) : [];
}

/** Synced lyrics for a track, or null when none match well enough. */
export async function findLyrics(track: Track): Promise<LyricLine[] | null> {
  const key = track.youtubeId ?? track.url;
  if (cache.has(key)) return cache.get(key)!;
  const { name, artist } = songInfo(track);
  let lines: LyricLine[] | null = null;
  try {
    let lrc = pickSynced(await search({ track_name: name, artist_name: artist }), track.durationSec);
    lrc ??= pickSynced(await search({ q: `${artist} ${name}` }), track.durationSec);
    const parsed = lrc ? parseLrc(lrc) : [];
    lines = parsed.length ? parsed : null;
  } catch (error) {
    appLogger.debug('Lyrics lookup failed', 'Music', { track: track.title, error: error instanceof Error ? error.message : String(error) });
    return null; // not cached, so a later play can try again
  }
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  cache.set(key, lines);
  return lines;
}
