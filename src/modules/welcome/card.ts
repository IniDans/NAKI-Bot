import { createCanvas, loadImage, type SKRSContext2D } from '@napi-rs/canvas';
import { ensureFont } from '../../utils/font.js';

export const CARD_WIDTH = 1024;
export const CARD_HEIGHT = 340;
export const DEFAULT_CARD_ACCENT = '#be9c6f';

const BACKGROUND = '#1b1a18';
const PANEL = '#24221f';
const TEXT = '#f1e7d6';
const MUTED = '#b9ad9a';

export interface CardInput {
  displayName: string;
  username: string;
  serverName: string;
  memberCount: number;
  avatar: Buffer | null;
  accent?: string | null;
  /** Optional picture drawn behind everything, cropped to fill the card. */
  background?: Buffer | null;
  /** First line in two tones: this word in the accent colour, then the server name. Default "Welcome to". */
  lead?: string;
  /** Custom first line (already filled in), drawn whole in the accent colour instead of lead + server name. */
  title?: string | null;
  /** Custom bottom line (already filled in). Default "You are our 42nd member". */
  subtitle?: string | null;
}

export interface CardTextContext {
  username: string;
  displayName: string;
  serverName: string;
  memberCount: number;
}

/** Fills card text templates: the usual placeholders plus {ordinal} ("42nd"). {mention} becomes @username. */
export function renderCardText(template: string, context: CardTextContext): string {
  const values: Record<string, string> = {
    '{ordinal}': ordinal(context.memberCount),
    '{user}': context.username,
    '{username}': context.username,
    '{displayname}': context.displayName,
    '{mention}': `@${context.username}`,
    '{server}': context.serverName,
    '{membercount}': String(context.memberCount),
  };
  return Object.entries(values).reduce((text, [token, value]) => text.split(token).join(value), template).trim();
}

/** "#abc" or "#aabbcc" (case-insensitive); anything else falls back to the default accent. */
export function parseAccent(value: string | null | undefined): string {
  if (!value) return DEFAULT_CARD_ACCENT;
  const v = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  if (/^#[0-9a-f]{3}$/.test(v)) return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
  return DEFAULT_CARD_ACCENT;
}

/** Shortens text with an ellipsis until measure(text) fits in maxWidth. */
export function fitText(text: string, maxWidth: number, measure: (s: string) => number): string {
  if (measure(text) <= maxWidth) return text;
  const chars = [...text];
  while (chars.length > 1) {
    chars.pop();
    const candidate = `${chars.join('').trimEnd()}…`;
    if (measure(candidate) <= maxWidth) return candidate;
  }
  return '…';
}

export function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`;
}

function drawAvatar(ctx: SKRSContext2D, image: Awaited<ReturnType<typeof loadImage>> | null, initial: string, family: string) {
  const cx = 170;
  const cy = CARD_HEIGHT / 2;
  const r = 104;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (image) {
    ctx.drawImage(image, cx - r, cy - r, r * 2, r * 2);
  } else {
    ctx.fillStyle = PANEL;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.fillStyle = TEXT;
    ctx.font = `88px ${family}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initial, cx, cy + 4);
  }
  ctx.restore();
}

type CanvasImage = Awaited<ReturnType<typeof loadImage>>;

/** Draws the image cropped to cover the whole card, then darkens it so the text stays readable. */
function drawBackground(ctx: SKRSContext2D, image: CanvasImage) {
  const scale = Math.max(CARD_WIDTH / image.width, CARD_HEIGHT / image.height);
  const w = image.width * scale;
  const h = image.height * scale;
  ctx.drawImage(image, (CARD_WIDTH - w) / 2, (CARD_HEIGHT - h) / 2, w, h);
  const shade = ctx.createLinearGradient(0, 0, CARD_WIDTH, 0);
  shade.addColorStop(0, 'rgba(18, 17, 15, 0.55)');
  shade.addColorStop(0.3, 'rgba(18, 17, 15, 0.72)');
  shade.addColorStop(1, 'rgba(18, 17, 15, 0.82)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
}

/** PNG greeting card: avatar on the left, name and member number on the right, accent rule on the edge. */
export async function renderWelcomeCard(input: CardInput): Promise<Buffer> {
  const family = ensureFont();
  const accent = parseAccent(input.accent);
  const canvas = createCanvas(CARD_WIDTH, CARD_HEIGHT);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = BACKGROUND;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  // A background that fails to decode just leaves the plain card.
  const background = input.background ? await loadImage(input.background).catch(() => null) : null;
  if (background && background.width > 0 && background.height > 0) drawBackground(ctx, background);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 10, CARD_HEIGHT);

  let image = null;
  if (input.avatar) image = await loadImage(input.avatar).catch(() => null);
  const initial = [...(input.displayName.trim() || '?')][0]!.toUpperCase();
  drawAvatar(ctx, image, initial, family);

  // Accent ring around the avatar.
  ctx.beginPath();
  ctx.arc(170, CARD_HEIGHT / 2, 107, 0, Math.PI * 2);
  ctx.lineWidth = 6;
  ctx.strokeStyle = accent;
  ctx.stroke();

  const left = 320;
  const maxWidth = CARD_WIDTH - left - 56;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = accent;
  ctx.font = `26px ${family}`;
  const title = input.title?.trim();
  if (title) {
    ctx.fillText(fitText(title, maxWidth, (s) => ctx.measureText(s).width), left, 104);
  } else {
    const lead = input.lead ?? 'Welcome to';
    ctx.fillText(lead, left, 104);
    ctx.fillStyle = MUTED;
    ctx.fillText(
      fitText(input.serverName, maxWidth - ctx.measureText(`${lead} `).width, (s) => ctx.measureText(s).width),
      left + ctx.measureText(`${lead} `).width,
      104,
    );
  }

  // The name shrinks a little before it gets cut off.
  let size = 64;
  ctx.font = `${size}px ${family}`;
  while (size > 44 && ctx.measureText(input.displayName).width > maxWidth) {
    size -= 4;
    ctx.font = `${size}px ${family}`;
  }
  ctx.fillStyle = TEXT;
  ctx.fillText(fitText(input.displayName, maxWidth, (s) => ctx.measureText(s).width), left, 186);

  ctx.font = `26px ${family}`;
  ctx.fillStyle = MUTED;
  ctx.fillText(fitText(`@${input.username}`, maxWidth, (s) => ctx.measureText(s).width), left, 230);

  ctx.fillStyle = PANEL;
  ctx.fillRect(left, 258, maxWidth, 2);
  ctx.fillStyle = TEXT;
  const subtitle = input.subtitle?.trim() || `You are our ${ordinal(input.memberCount)} member`;
  ctx.fillText(fitText(subtitle, maxWidth, (s) => ctx.measureText(s).width), left, 300);

  return canvas.toBuffer('image/png');
}

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

/** Downloads an image for the card (avatar or background); null on any failure or when it is too big. */
export async function fetchImage(url: string, maxBytes = MAX_IMAGE_BYTES): Promise<Buffer | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const declared = Number(res.headers.get('content-length') ?? 0);
    if (declared > maxBytes) {
      await res.body?.cancel();
      return null;
    }
    const buffer = Buffer.from(await res.arrayBuffer());
    return buffer.length > maxBytes ? null : buffer;
  } catch {
    return null;
  }
}

/** The card falls back to an initial when the avatar cannot be downloaded. */
export const fetchAvatar = (url: string) => fetchImage(url);
