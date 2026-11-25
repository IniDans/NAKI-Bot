import { GuildMember, PartialGuildMember, type MessageCreateOptions } from 'discord.js';
import { Colors } from '../../config/constants.js';
import { guildService } from '../../services/database/guild.service.js';
import { buildGreetingEmbed, readGreetingEmbed, safeImageUrl } from '../../utils/greeting-embed.js';
import { renderPlaceholders } from '../../utils/placeholders.js';
import { appLogger } from '../../utils/logger.js';
import { buildGreetingCard } from '../welcome/greeting-card.js';

export const DEFAULT_LEAVE_MESSAGE = '**{username}** has left **{server}**. We now have {membercount} members.';

export function buildLeaveContent(member: GuildMember | PartialGuildMember, template = DEFAULT_LEAVE_MESSAGE): string {
  const user = member.user;
  return renderPlaceholders(template, {
    userId: member.id,
    username: user?.username ?? 'Unknown user',
    displayName: 'displayName' in member ? member.displayName : user?.displayName ?? user?.username ?? 'Unknown user',
    // Rendered as a mention but never pings (allowedMentions is empty); the dashboard offers {mention} here too.
    mention: `<@${member.id}>`,
    serverName: member.guild.name,
    memberCount: member.guild.memberCount,
  });
}

type LeaveConfig = Awaited<ReturnType<typeof guildService.getLeaveConfig>>;
const CARD_NAME = 'leave.png';
export const DEFAULT_LEAVE_CARD_SUBTITLE = 'We now have {membercount} members';

/** Plain text or an embed, with the optional avatar thumbnail, background image and image card. */
export async function buildLeavePayload(member: GuildMember | PartialGuildMember, config: LeaveConfig): Promise<MessageCreateOptions> {
  const content = buildLeaveContent(member, config.message ?? DEFAULT_LEAVE_MESSAGE);
  const imageUrl = safeImageUrl(config.imageUrl);
  const user = member.user;
  const avatarUrl = user ? user.displayAvatarURL({ extension: 'png', size: 256 }) : null;
  const username = user?.username ?? 'Unknown user';
  // With the card on, the background image is drawn inside the card instead of shown on its own.
  const card = config.cardEnabled
    ? await buildGreetingCard({
        guildId: member.guild.id,
        avatarUrl,
        username,
        displayName: 'displayName' in member && member.displayName ? member.displayName : user?.displayName ?? username,
        serverName: member.guild.name,
        memberCount: member.guild.memberCount,
        accent: config.cardAccent,
        backgroundUrl: imageUrl,
        lead: 'Goodbye from',
        titleTemplate: config.cardTitle,
        subtitleTemplate: config.cardSubtitle,
        defaultSubtitle: DEFAULT_LEAVE_CARD_SUBTITLE,
        fileName: CARD_NAME,
      })
    : null;
  const payload: MessageCreateOptions = { allowedMentions: { parse: [] }, files: card ? [card] : [] };
  const settings = readGreetingEmbed(config.embedData);
  if (settings) {
    try {
      const embed = buildGreetingEmbed({
        description: content,
        title: settings.title ? buildLeaveContent(member, settings.title) : null,
        color: config.color ?? Colors.LEAVE,
        thumbnailUrl: settings.avatar ? avatarUrl : null,
        imageUrl: card ? `attachment://${CARD_NAME}` : imageUrl,
        footer: settings.footer ? buildLeaveContent(member, settings.footer) : null,
        timestamp: settings.timestamp,
      });
      return { ...payload, embeds: [embed] };
    } catch (error) {
      appLogger.warn('Invalid leave embed; falling back to text', 'Leave', {
        guildId: member.guild.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return { ...payload, content };
}

export const leaveModule = {
  async handleMemberLeave(member: GuildMember | PartialGuildMember): Promise<boolean> {
    const config = await guildService.getLeaveConfig(member.guild.id);
    if (!config.enabled || !config.channelId) return false;

    const channel = member.guild.channels.cache.get(config.channelId);
    // Text and announcement channels both work; the dashboard offers both.
    if (!channel?.isTextBased() || !channel.isSendable()) {
      appLogger.warn('Configured leave channel is unavailable', 'Leave', {
        guildId: member.guild.id,
        channelId: config.channelId,
      });
      return false;
    }

    await channel.send(await buildLeavePayload(member, config));
    return true;
  },
};
