import { EmbedBuilder } from 'discord.js';

/** Embed settings the dashboard stores in WelcomeConfig/LeaveConfig.embedData. */
export interface GreetingEmbedSettings {
  /** Raw title template (placeholders not yet filled in). */
  title: string | null;
  /** Show the member's avatar as the embed thumbnail. */
  avatar: boolean;
}

/** Reads embedData; null means the greeting goes out as plain text. */
export function readGreetingEmbed(value: unknown): GreetingEmbedSettings | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  return { title: title || null, avatar: raw.avatar === true };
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
}): EmbedBuilder {
  const embed = new EmbedBuilder().setColor(input.color).setDescription(input.description.slice(0, 4096));
  if (input.title) embed.setTitle(input.title.slice(0, 256));
  if (input.thumbnailUrl) embed.setThumbnail(input.thumbnailUrl);
  if (input.imageUrl) embed.setImage(input.imageUrl);
  return embed;
}
