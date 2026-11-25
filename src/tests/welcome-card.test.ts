import { createCanvas } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import { buildGreetingEmbed, readGreetingEmbed, safeImageUrl } from '../utils/greeting-embed.js';
import { DEFAULT_CARD_ACCENT, fitText, ordinal, parseAccent, renderWelcomeCard } from '../modules/welcome/card.js';

describe('parseAccent', () => {
  it('accepts long and short hex colours', () => {
    expect(parseAccent('#43B581')).toBe('#43b581');
    expect(parseAccent('#fa0')).toBe('#ffaa00');
  });
  it('falls back to the default for anything else', () => {
    expect(parseAccent(null)).toBe(DEFAULT_CARD_ACCENT);
    expect(parseAccent('red')).toBe(DEFAULT_CARD_ACCENT);
    expect(parseAccent('#12345')).toBe(DEFAULT_CARD_ACCENT);
  });
});

describe('fitText', () => {
  const measure = (s: string) => [...s].length * 10;
  it('keeps text that fits', () => {
    expect(fitText('short', 100, measure)).toBe('short');
  });
  it('cuts long text with an ellipsis', () => {
    expect(fitText('a very long name', 60, measure)).toBe('a ver…');
  });
});

describe('ordinal', () => {
  it('uses the right suffix', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 102, 111].map(ordinal)).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
      '102nd',
      '111th',
    ]);
  });
});

describe('renderWelcomeCard', () => {
  it('renders a PNG without an avatar', async () => {
    const png = await renderWelcomeCard({
      displayName: 'Someone',
      username: 'someone',
      serverName: 'Test Server',
      memberCount: 42,
      avatar: null,
    });
    expect(png.subarray(1, 4).toString()).toBe('PNG');
  });
});

describe('renderWelcomeCard background', () => {
  const base = { displayName: 'Someone', username: 'someone', serverName: 'Test Server', memberCount: 42, avatar: null };

  it('draws a background image behind the card', async () => {
    const red = createCanvas(40, 20);
    const ctx = red.getContext('2d');
    ctx.fillStyle = '#ff0000';
    ctx.fillRect(0, 0, 40, 20);
    const plain = await renderWelcomeCard(base);
    const withBg = await renderWelcomeCard({ ...base, background: red.toBuffer('image/png') });
    expect(withBg.subarray(1, 4).toString()).toBe('PNG');
    expect(withBg.equals(plain)).toBe(false);
  });

  it('ignores a background that is not an image', async () => {
    const png = await renderWelcomeCard({ ...base, background: Buffer.from('not an image') });
    expect(png.subarray(1, 4).toString()).toBe('PNG');
  });
});

describe('greeting embed', () => {
  it('reads dashboard embed settings', () => {
    expect(readGreetingEmbed(null)).toBeNull();
    expect(readGreetingEmbed([])).toBeNull();
    expect(readGreetingEmbed({})).toEqual({ title: null, avatar: false });
    expect(readGreetingEmbed({ title: '  Hi {username} ', avatar: true })).toEqual({ title: 'Hi {username}', avatar: true });
  });

  it('only accepts https image links', () => {
    expect(safeImageUrl('https://example.com/a.png')).toBe('https://example.com/a.png');
    expect(safeImageUrl('http://example.com/a.png')).toBeNull();
    expect(safeImageUrl('javascript:alert(1)')).toBeNull();
    expect(safeImageUrl('not a url')).toBeNull();
    expect(safeImageUrl(null)).toBeNull();
  });

  it('builds the embed with title, thumbnail and image', () => {
    const embed = buildGreetingEmbed({
      description: 'Welcome!',
      title: 'Hello',
      color: 0x43b581,
      thumbnailUrl: 'https://cdn.example/avatar.png',
      imageUrl: 'attachment://welcome.png',
    }).toJSON();
    expect(embed).toMatchObject({
      description: 'Welcome!',
      title: 'Hello',
      color: 0x43b581,
      thumbnail: { url: 'https://cdn.example/avatar.png' },
      image: { url: 'attachment://welcome.png' },
    });
  });

  it('leaves out what is not set', () => {
    const embed = buildGreetingEmbed({ description: 'Bye', title: null, color: 1, thumbnailUrl: null, imageUrl: null }).toJSON();
    expect(embed.title).toBeUndefined();
    expect(embed.thumbnail).toBeUndefined();
    expect(embed.image).toBeUndefined();
  });
});
