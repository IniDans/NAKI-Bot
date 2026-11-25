import { AttachmentBuilder } from 'discord.js';
import { appLogger } from '../../utils/logger.js';
import { fetchImage, renderCardText, renderWelcomeCard, type CardTextContext } from './card.js';

export interface GreetingCardOptions extends CardTextContext {
  guildId: string;
  avatarUrl: string | null;
  accent: string | null;
  backgroundUrl: string | null;
  /** Default first-line word ("Welcome to" / "Goodbye from"), used when there is no custom title. */
  lead: string;
  titleTemplate: string | null;
  subtitleTemplate: string | null;
  /** Default bottom line, used when there is no custom subtitle. */
  defaultSubtitle: string;
  fileName: string;
}

/** Renders the welcome or leave card; null when anything fails, so the message still goes out without it. */
export async function buildGreetingCard(options: GreetingCardOptions): Promise<AttachmentBuilder | null> {
  try {
    const [avatar, background] = await Promise.all([
      options.avatarUrl ? fetchImage(options.avatarUrl) : Promise.resolve(null),
      options.backgroundUrl ? fetchImage(options.backgroundUrl) : Promise.resolve(null),
    ]);
    const png = await renderWelcomeCard({
      displayName: options.displayName,
      username: options.username,
      serverName: options.serverName,
      memberCount: options.memberCount,
      avatar,
      accent: options.accent,
      background,
      lead: options.lead,
      title: options.titleTemplate ? renderCardText(options.titleTemplate, options) : null,
      subtitle: renderCardText(options.subtitleTemplate ?? options.defaultSubtitle, options),
    });
    return new AttachmentBuilder(png, { name: options.fileName });
  } catch (error) {
    appLogger.warn('Greeting card render failed', 'Greeting', {
      guildId: options.guildId,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}
