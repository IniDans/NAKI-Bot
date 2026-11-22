import { describe, expect, it } from 'vitest';
import { lineAt, parseLrc, pickSynced, songInfo } from '../modules/music/lyrics.js';

// Made-up text only; real lyrics are fetched at runtime.
const SAMPLE = ['[ar:Someone]', '[00:01.50]first line', '[00:04.20][00:20.00]repeated line', '[00:08.000]', '[00:10.5]third line'].join('\n');

describe('parseLrc', () => {
  it('reads time tags, repeats and blank breaks in order', () => {
    expect(parseLrc(SAMPLE)).toEqual([
      { ms: 1500, text: 'first line' },
      { ms: 4200, text: 'repeated line' },
      { ms: 8000, text: '' },
      { ms: 10500, text: 'third line' },
      { ms: 20000, text: 'repeated line' },
    ]);
  });

  it('applies the offset tag', () => {
    expect(parseLrc('[offset:+500]\n[00:02.00]a')).toEqual([{ ms: 1500, text: 'a' }]);
  });

  it('ignores text without time tags', () => {
    expect(parseLrc('hello\n[ti:Title]')).toEqual([]);
  });
});

describe('lineAt', () => {
  const lines = parseLrc(SAMPLE);
  it('finds the line being sung', () => {
    expect(lineAt(lines, 0)).toBe(-1);
    expect(lineAt(lines, 1500)).toBe(0);
    expect(lineAt(lines, 9000)).toBe(2);
    expect(lineAt(lines, 99_000)).toBe(4);
  });
});

describe('songInfo', () => {
  it('splits "Artist - Song (Official Video)"', () => {
    expect(songInfo({ title: 'Some Band - Some Song (Official Music Video) [HD]', author: 'SomeBandVEVO', source: 'youtube' })).toEqual({
      name: 'Some Song',
      artist: 'Some Band',
    });
  });

  it('uses the channel name when the title has no artist', () => {
    expect(songInfo({ title: 'Some Song ft. Guest | Live Session', author: 'Some Singer - Topic', source: 'youtube' })).toEqual({
      name: 'Some Song',
      artist: 'Some Singer',
    });
  });

  it('keeps Spotify names and takes the first artist', () => {
    expect(songInfo({ title: 'Some Song (feat. Guest)', author: 'Artist One, Artist Two', source: 'spotify' })).toEqual({
      name: 'Some Song',
      artist: 'Artist One',
    });
  });
});

describe('pickSynced', () => {
  const result = (duration: number, syncedLyrics: string | null, instrumental = false) => ({ duration, syncedLyrics, instrumental });

  it('prefers the version whose length matches', () => {
    expect(pickSynced([result(200, '[00:01]a'), result(181, '[00:01]b')], 180)).toBe('[00:01]b');
  });

  it('refuses lyrics whose timing would be far off', () => {
    expect(pickSynced([result(240, '[00:01]a')], 180)).toBeNull();
  });

  it('skips instrumentals and plain-only results', () => {
    expect(pickSynced([result(180, null), result(180, '[00:01]a', true)], 180)).toBeNull();
  });
});
