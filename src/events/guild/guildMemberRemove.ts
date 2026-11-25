import { Events, GuildMember } from 'discord.js';
import { logModule } from '../../modules/logger/index.js';
import { Colors, LogCategory } from '../../config/constants.js';
import { appLogger } from '../../utils/logger.js';
import type { Event } from '../../types/index.js';

const event: Event = {
  name: Events.GuildMemberRemove,
  async execute(member: unknown) {
    const m = member as GuildMember;
    const guild = m.guild;
    // Logging and the leave message are for people only.
    if (!m.user?.bot) {
      try {
        await logModule.sendLog(m.client, guild.id, LogCategory.MEMBER, {
          eventType: 'Member Left', target: { id: m.id, tag: m.user?.tag }, action: 'Leave', guildId: guild.id, guildName: guild.name, color: Colors.LOG_DELETE,
          metadata: { Roles: m.roles?.cache.filter((role) => role.id !== guild.id).map((role) => role.name).join(', ') || 'None', 'Member Count': guild.memberCount }, relevantIds: { 'User ID': m.id },
        });
      } catch (error) {
        appLogger.error('Failed to log member leave', 'GuildMemberRemove', { guildId: guild.id, error: error instanceof Error ? error.message : String(error) });
      }
      try {
        const { leaveModule } = await import('../../modules/leave/index.js');
        await leaveModule.handleMemberLeave(m);
      } catch (error) {
        appLogger.error('Leave handler failed', 'GuildMemberRemove', { guildId: guild.id, error: error instanceof Error ? error.message : String(error) });
      }
    }
    // Anti-nuke sees bots too: kicking the other security bots is part of a nuke. It runs last so the kick has
    // time to show up in the audit log.
    try {
      const { antinukeModule } = await import('../../modules/antinuke/index.js');
      await antinukeModule.trackAction(m.client, guild.id, 'MEMBER_KICK', m.id);
    } catch { /* audit log may be unavailable */ }
  },
};
export default event;
