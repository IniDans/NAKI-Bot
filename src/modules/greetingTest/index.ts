import type { Client, MessageCreateOptions } from 'discord.js';
import { db } from '../../services/database/index.js';
import { guildService } from '../../services/database/guild.service.js';
import { appLogger } from '../../utils/logger.js';
import { buildLeavePayload } from '../leave/index.js';
import { buildWelcomePayload } from '../welcome/index.js';

/**
 * "Send test" from the dashboard: the dashboard stores a GreetingTest row and bumps Guild.updatedAt, the
 * dashboard sync picks the guild up and calls run(). The bot sends the saved welcome or leave message for the
 * person who pressed the button and writes the result back, which the dashboard waits for.
 */

const prisma = db.client;
/** Requests older than this were never answered in time; the dashboard has stopped waiting for them. */
const MAX_AGE_MS = 60_000;
const NOTE = '-# Test message sent from the dashboard';

/** Test messages never ping anyone and say they are a test. */
export function markAsTest(payload: MessageCreateOptions): MessageCreateOptions {
  return {
    ...payload,
    content: payload.content ? `${payload.content}\n${NOTE}` : NOTE,
    allowedMentions: { parse: [] },
  };
}

async function send(client: Client, guildId: string, kind: string, userId: string): Promise<string> {
  const guild = client.guilds.cache.get(guildId);
  if (!guild) return 'Bot tidak ada di server ini.';
  const member = await guild.members.fetch(userId).catch(() => null);
  if (!member) return 'Kamu harus jadi member server ini untuk mengirim tes.';

  const config = kind === 'leave' ? await guildService.getLeaveConfig(guildId) : await guildService.getWelcomeConfig(guildId);
  if (!config.channelId) return 'Pilih channel dulu, lalu simpan.';
  const channel = guild.channels.cache.get(config.channelId);
  if (!channel?.isTextBased() || !channel.isSendable()) return 'Channel tidak ditemukan atau bot tidak bisa mengirim ke sana.';

  const payload =
    kind === 'leave'
      ? await buildLeavePayload(member, config as Awaited<ReturnType<typeof guildService.getLeaveConfig>>)
      : await buildWelcomePayload(member, config as Awaited<ReturnType<typeof guildService.getWelcomeConfig>>);
  await channel.send(markAsTest(payload));
  return 'sent';
}

const running = new Set<string>();

export const greetingTestModule = {
  async run(client: Client, guildId: string): Promise<void> {
    if (running.has(guildId)) return;
    running.add(guildId);
    try {
      const requests = await prisma.greetingTest.findMany({ where: { guildId, result: null }, orderBy: { createdAt: 'asc' }, take: 5 });
      for (const request of requests) {
        let result: string;
        const started = Date.now();
        if (started - request.createdAt.getTime() > MAX_AGE_MS) {
          result = 'Kedaluwarsa.';
        } else {
          try {
            result = await send(client, guildId, request.kind, request.userId);
          } catch (error) {
            appLogger.warn('Greeting test failed', 'GreetingTest', { guildId, error: error instanceof Error ? error.message : String(error) });
            result = 'Bot gagal mengirim pesan. Periksa izin NAKI di channel itu.';
          }
        }
        appLogger.info('Greeting test handled', 'GreetingTest', {
          guildId,
          kind: request.kind,
          result,
          waitedMs: started - request.createdAt.getTime(),
          sendMs: Date.now() - started,
        });
        // updateMany: the dashboard may have stopped waiting and deleted the row already; that is not an error.
        await prisma.greetingTest.updateMany({ where: { id: request.id }, data: { result } }).catch(() => undefined);
      }
    } catch (error) {
      appLogger.warn('Greeting test poll failed', 'GreetingTest', { guildId, error: error instanceof Error ? error.message : String(error) });
    } finally {
      running.delete(guildId);
    }
  },
};
