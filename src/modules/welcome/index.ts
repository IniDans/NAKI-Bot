import { AttachmentBuilder, GuildMember, type MessageCreateOptions } from 'discord.js';
import { guildService } from '../../services/database/guild.service.js';
import { renderPlaceholders } from '../../utils/placeholders.js';
import { appLogger } from '../../utils/logger.js';
import { Colors } from '../../config/constants.js';
import { buildGreetingEmbed, readGreetingEmbed, safeImageUrl } from '../../utils/greeting-embed.js';
import { fetchImage, renderWelcomeCard } from './card.js';

export const DEFAULT_WELCOME_MESSAGE = 'Welcome {mention} to **{server}**! You are member #{membercount}.';

export function buildWelcomeContent(member: GuildMember, template = DEFAULT_WELCOME_MESSAGE): string {
  return renderPlaceholders(template, {
    userId: member.id,
    username: member.user.username,
    displayName: member.displayName,
    mention: `<@${member.id}>`,
    serverName: member.guild.name,
    memberCount: member.guild.memberCount,
  });
}

type WelcomeConfig = Awaited<ReturnType<typeof guildService.getWelcomeConfig>>;
const CARD_NAME = 'welcome.png';

async function buildCard(member: GuildMember, accent: string | null, backgroundUrl: string | null): Promise<AttachmentBuilder | null> {
  try {
    const [avatar, background] = await Promise.all([
      fetchImage(member.displayAvatarURL({ extension: 'png', size: 256 })),
      backgroundUrl ? fetchImage(backgroundUrl) : Promise.resolve(null),
    ]);
    const png = await renderWelcomeCard({
      displayName: member.displayName,
      username: member.user.username,
      serverName: member.guild.name,
      memberCount: member.guild.memberCount,
      avatar,
      accent,
      background,
    });
    return new AttachmentBuilder(png, { name: CARD_NAME });
  } catch (error) {
    // A broken card should never cost the member their welcome message.
    appLogger.warn('Welcome card render failed', 'Welcome', {
      guildId: member.guild.id,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

/** Text, optional embed and optional image card, used for every join. */
async function buildPayload(member: GuildMember, config: WelcomeConfig): Promise<MessageCreateOptions> {
  const template = config.message ?? DEFAULT_WELCOME_MESSAGE;
  const content = buildWelcomeContent(member, template);
  const imageUrl = safeImageUrl(config.imageUrl);
  // With the card on, the background image is drawn inside the card instead of shown on its own.
  const card = config.cardEnabled ? await buildCard(member, config.cardAccent, imageUrl) : null;
  const payload: MessageCreateOptions = {
    allowedMentions: { users: [member.id], roles: [], repliedUser: false },
    files: card ? [card] : [],
  };

  const settings = readGreetingEmbed(config.embedData);
  if (settings) {
    try {
      const embed = buildGreetingEmbed({
        description: content,
        title: settings.title ? buildWelcomeContent(member, settings.title) : null,
        color: config.color ?? Colors.WELCOME,
        thumbnailUrl: settings.avatar ? member.displayAvatarURL({ extension: 'png', size: 256 }) : null,
        imageUrl: card ? `attachment://${CARD_NAME}` : imageUrl,
      });
      payload.embeds = [embed];
      // Mentions inside an embed never ping, so the mention also goes in the message text.
      if (template.includes('{mention}')) payload.content = `<@${member.id}>`;
      return payload;
    } catch (error) {
      appLogger.warn('Invalid welcome embed; falling back to text', 'Welcome', {
        guildId: member.guild.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  payload.content = content;
  return payload;
}

export const welcomeModule = {

  async handleMemberJoin(member: GuildMember): Promise<boolean> {
    const config = await guildService.getWelcomeConfig(member.guild.id);
    if (!config.enabled || !config.channelId) return false;

    const channel = member.guild.channels.cache.get(config.channelId);
    // Text and announcement channels both work; the dashboard offers both.
    if (!channel?.isTextBased() || !channel.isSendable()) {
      appLogger.warn('Configured welcome channel is unavailable', 'Welcome', {
        guildId: member.guild.id,
        channelId: config.channelId,
      });
      return false;
    }

    await channel.send(await buildPayload(member, config));
    return true;
  },
};
