import {
  ChatInputCommandInteraction,
  EmbedBuilder,
  GuildMember,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextChannel,
} from 'discord.js';
import { Colors } from '../../config/constants.js';
import { embedUtils } from '../../utils/embed.js';
import type { Command } from '../../types/index.js';

// ─── Helpers ────────────────────────────────────────────────────────────────

async function ensureGuild(interaction: ChatInputCommandInteraction) {
  if (!interaction.inGuild() || !interaction.guild) {
    await interaction.reply({ embeds: [embedUtils.error('Guild only', 'This command can only be used in a server.')], flags: MessageFlags.Ephemeral });
    return null;
  }
  return interaction.guild;
}

// ─── Subcommand handlers ────────────────────────────────────────────────────

/** Simulate a member join: fires the welcome module on the invoking member (or a target). */
async function handleWelcome(interaction: ChatInputCommandInteraction) {
  const guild = await ensureGuild(interaction);
  if (!guild) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const target = (interaction.options.getMember('user') as GuildMember | null) ?? (interaction.member as GuildMember);

  try {
    const { welcomeModule } = await import('../../modules/welcome/index.js');
    const sent = await welcomeModule.handleMemberJoin(target);
    if (sent) {
      await interaction.editReply({ embeds: [embedUtils.success('Welcome test sent', `Simulated welcome for ${target}.`)] });
    } else {
      await interaction.editReply({ embeds: [embedUtils.warning('Welcome not sent', 'Welcome is disabled or no channel is configured. Set it up from the dashboard.')] });
    }
  } catch (error) {
    await interaction.editReply({ embeds: [embedUtils.error('Welcome test failed', String(error instanceof Error ? error.message : error))] });
  }
}

/** Simulate a member leave: fires the leave module for the invoking member (or a target). */
async function handleLeave(interaction: ChatInputCommandInteraction) {
  const guild = await ensureGuild(interaction);
  if (!guild) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const target = (interaction.options.getMember('user') as GuildMember | null) ?? (interaction.member as GuildMember);

  try {
    const { leaveModule } = await import('../../modules/leave/index.js');
    const sent = await leaveModule.handleMemberLeave(target);
    if (sent) {
      await interaction.editReply({ embeds: [embedUtils.success('Leave test sent', `Simulated leave message for ${target}.`)] });
    } else {
      await interaction.editReply({ embeds: [embedUtils.warning('Leave not sent', 'Leave messages are disabled or no channel is configured. Set it up from the dashboard.')] });
    }
  } catch (error) {
    await interaction.editReply({ embeds: [embedUtils.error('Leave test failed', String(error instanceof Error ? error.message : error))] });
  }
}

/** Simulate a level-up announcement for the target. */
async function handleLevelup(interaction: ChatInputCommandInteraction) {
  const guild = await ensureGuild(interaction);
  if (!guild) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const target = (interaction.options.getMember('user') as GuildMember | null) ?? (interaction.member as GuildMember);
  const level = interaction.options.getInteger('level') ?? 5;

  try {
    const { db } = await import('../../services/database/index.js');
    const config = await db.client.levelConfig.findUnique({ where: { guildId: guild.id } });
    if (!config?.enabled) {
      await interaction.editReply({ embeds: [embedUtils.warning('Leveling disabled', 'Leveling is not enabled for this server. Turn it on from the dashboard.')] });
      return;
    }

    const { fillLevelTemplate, DEFAULT_LEVEL_UP_MESSAGE } = await import('../../modules/leveling/logic.js');
    const content = fillLevelTemplate(config.levelUpMessage || DEFAULT_LEVEL_UP_MESSAGE, {
      user: `<@${target.id}>`,
      username: target.displayName,
      level,
      server: guild.name,
    });

    const announceChannel = config.announceChannelId
      ? guild.channels.cache.get(config.announceChannelId)
      : interaction.channel;
    if (!announceChannel?.isTextBased() || announceChannel.isDMBased()) {
      await interaction.editReply({ embeds: [embedUtils.warning('No channel', 'The level-up announcement channel is unavailable.')] });
      return;
    }

    await announceChannel.send({ content, allowedMentions: { users: [target.id] } });
    await interaction.editReply({ embeds: [embedUtils.success('Level-up test sent', `Simulated level **${level}** announcement for ${target}.`)] });
  } catch (error) {
    await interaction.editReply({ embeds: [embedUtils.error('Level-up test failed', String(error instanceof Error ? error.message : error))] });
  }
}

/** Send a sample log embed to every configured log channel so the admin can see it works. */
async function handleLog(interaction: ChatInputCommandInteraction) {
  const guild = await ensureGuild(interaction);
  if (!guild) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const { logModule } = await import('../../modules/logger/index.js');
    const { LogCategory } = await import('../../config/constants.js');

    await logModule.sendLog(interaction.client, guild.id, LogCategory.MEMBER, {
      eventType: '🧪 Test Log',
      target: { id: interaction.user.id, tag: interaction.user.tag },
      action: 'Test',
      guildId: guild.id,
      guildName: guild.name,
      color: Colors.INFO,
      metadata: {
        'Triggered by': interaction.user.tag,
        'Note': 'This is a test log entry. If you see this, logging is working!',
      },
      relevantIds: { 'User ID': interaction.user.id },
    });

    await interaction.editReply({ embeds: [embedUtils.success('Log test sent', 'A test log embed was sent to the configured member-log channel.')] });
  } catch (error) {
    await interaction.editReply({ embeds: [embedUtils.error('Log test failed', String(error instanceof Error ? error.message : error))] });
  }
}

/** Generate and display a welcome card preview without sending it to the welcome channel. */
async function handleCard(interaction: ChatInputCommandInteraction) {
  const guild = await ensureGuild(interaction);
  if (!guild) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const target = (interaction.options.getMember('user') as GuildMember | null) ?? (interaction.member as GuildMember);

  try {
    const { fetchAvatar, renderWelcomeCard } = await import('../../modules/welcome/card.js');
    const { guildService } = await import('../../services/database/guild.service.js');
    const config = await guildService.getWelcomeConfig(guild.id);

    const avatar = await fetchAvatar(target.displayAvatarURL({ extension: 'png', size: 256 }));
    const png = await renderWelcomeCard({
      displayName: target.displayName,
      username: target.user.username,
      serverName: guild.name,
      memberCount: guild.memberCount,
      avatar,
      accent: config.cardAccent,
    });

    const { AttachmentBuilder } = await import('discord.js');
    const attachment = new AttachmentBuilder(png, { name: 'welcome-preview.png' });

    await interaction.editReply({
      embeds: [new EmbedBuilder().setColor(Colors.WELCOME).setTitle('🖼️ Welcome Card Preview').setImage('attachment://welcome-preview.png').setTimestamp()],
      files: [attachment],
    });
  } catch (error) {
    await interaction.editReply({ embeds: [embedUtils.error('Card preview failed', String(error instanceof Error ? error.message : error))] });
  }
}

/** Show all automod rules configured for this guild — a quick sanity check. */
async function handleAutomod(interaction: ChatInputCommandInteraction) {
  const guild = await ensureGuild(interaction);
  if (!guild) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const { db } = await import('../../services/database/index.js');
    const rules = await db.client.autoModRule.findMany({ where: { guildId: guild.id }, orderBy: { createdAt: 'asc' } });

    if (rules.length === 0) {
      await interaction.editReply({ embeds: [embedUtils.info('📋 AutoMod Rules', 'No automod rules are configured for this server.')] });
      return;
    }

    const lines = rules.map((r, i) => `**${i + 1}.** \`${r.ruleType}\` — ${r.enabled ? '✅ Enabled' : '❌ Disabled'} — Action: \`${r.action}\``);
    await interaction.editReply({
      embeds: [new EmbedBuilder().setColor(Colors.INFO).setTitle('📋 AutoMod Rules').setDescription(lines.join('\n')).setFooter({ text: `${rules.length} rule(s)` }).setTimestamp()],
    });
  } catch (error) {
    await interaction.editReply({ embeds: [embedUtils.error('AutoMod test failed', String(error instanceof Error ? error.message : error))] });
  }
}

/** Quick bot health / latency check. */
async function handlePing(interaction: ChatInputCommandInteraction) {
  const ws = interaction.client.ws.ping;
  const start = Date.now();
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const rtt = Date.now() - start;

  const embed = new EmbedBuilder()
    .setColor(Colors.INFO)
    .setTitle('🏓 Pong!')
    .addFields(
      { name: 'Bot Latency', value: `${rtt}ms`, inline: true },
      { name: 'WebSocket', value: `${ws}ms`, inline: true },
      { name: 'Uptime', value: formatUptime(interaction.client.uptime ?? 0), inline: true },
    )
    .setTimestamp();

  await interaction.editReply({ embeds: [embed] });
}

function formatUptime(ms: number): string {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  const d = Math.floor(h / 24);
  if (d > 0) return `${d}d ${h % 24}h ${m % 60}m`;
  if (h > 0) return `${h}h ${m % 60}m ${s % 60}s`;
  return `${m}m ${s % 60}s`;
}

// ─── Command Definition ─────────────────────────────────────────────────────

const command: Command = {
  data: new SlashCommandBuilder()
    .setName('test')
    .setDescription('Test bot features without real events')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('welcome')
        .setDescription('Simulate a member join and send the welcome message')
        .addUserOption((opt) => opt.setName('user').setDescription('Member to simulate (defaults to you)')),
    )
    .addSubcommand((sub) =>
      sub
        .setName('leave')
        .setDescription('Simulate a member leave and send the leave message')
        .addUserOption((opt) => opt.setName('user').setDescription('Member to simulate (defaults to you)')),
    )
    .addSubcommand((sub) =>
      sub
        .setName('levelup')
        .setDescription('Simulate a level-up announcement')
        .addUserOption((opt) => opt.setName('user').setDescription('Member to simulate (defaults to you)'))
        .addIntegerOption((opt) => opt.setName('level').setDescription('Level to announce (default: 5)').setMinValue(1).setMaxValue(999)),
    )
    .addSubcommand((sub) => sub.setName('log').setDescription('Send a test log entry to the configured log channel'))
    .addSubcommand((sub) =>
      sub
        .setName('card')
        .setDescription('Preview the welcome card without sending to the welcome channel')
        .addUserOption((opt) => opt.setName('user').setDescription('Member to preview (defaults to you)')),
    )
    .addSubcommand((sub) => sub.setName('automod').setDescription('Show all automod rules for this server'))
    .addSubcommand((sub) => sub.setName('ping').setDescription('Check bot latency and uptime')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    switch (sub) {
      case 'welcome':  return handleWelcome(interaction);
      case 'leave':    return handleLeave(interaction);
      case 'levelup':  return handleLevelup(interaction);
      case 'log':      return handleLog(interaction);
      case 'card':     return handleCard(interaction);
      case 'automod':  return handleAutomod(interaction);
      case 'ping':     return handlePing(interaction);
    }
  },
};

export default command;
