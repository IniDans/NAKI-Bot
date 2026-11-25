import { EmbedBuilder } from 'discord.js';

/** Embed settings the dashboard stores in WelcomeConfig/LeaveConfig.embedData. */
export interface GreetingEmbedSettings {
  /** Raw title template (placeholders not yet filled in). */
  title: string | null;
  /** Show the member's avatar as the embed thumbnail. */
  avatar: boolean;
  /** Raw footer template, or null for no footer. */
  footer: string | null;
  /** Show the send time in the footer line. */
  timestamp: boolean;
}

/** Reads embedData; null means the greeting goes out as plain text. */
export function readGreetingEmbed(value: unknown): GreetingEmbedSettings | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const text = (key: string) => (typeof raw[key] === 'string' ? (raw[key] as string).trim() : '') || null;
  return { title: text('title'), avatar: raw.avatar === true, footer: text('footer'), timestamp: raw.timestamp === true };
}

/** Only https links go into embeds or get downloaded; anything else is ignored. */
export function safeImageUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

export function buildGreetingEmbed(input: {
  description: string;
  title: string | null;
  color: number;
  thumbnailUrl: string | null;
  imageUrl: string | null;
  footer?: string | null;
  timestamp?: boolean;
}): EmbedBuilder {
  const embed = new EmbedBuilder().setColor(input.color).setDescription(input.description.slice(0, 4096));
  if (input.title) embed.setTitle(input.title.slice(0, 256));
  if (input.thumbnailUrl) embed.setThumbnail(input.thumbnailUrl);
  if (input.imageUrl) embed.setImage(input.imageUrl);
  if (input.footer) embed.setFooter({ text: input.footer.slice(0, 2048) });
  if (input.timestamp) embed.setTimestamp();
  return embed;
}
