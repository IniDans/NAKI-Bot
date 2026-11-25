import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GuildMember } from 'discord.js';

const mocks = vi.hoisted(() => ({
  prisma: { raidIncident: { create: vi.fn(), update: vi.fn() } },
  config: vi.fn(),
  sendLog: vi.fn(),
}));
vi.mock('../services/database/index.js', () => ({ db: { client: mocks.prisma } }));
vi.mock('../services/database/guild.service.js', () => ({ guildService: { getSecurityConfig: mocks.config } }));
vi.mock('../modules/logger/index.js', () => ({ logModule: { sendLog: mocks.sendLog } }));
vi.mock('../services/scheduler/index.js', () => ({ scheduler: {} }));
vi.mock('../utils/logger.js', () => ({
  appLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), security: vi.fn() },
}));

import { antiraidModule } from '../modules/antiraid/index.js';

const baseConfig = {
  antiRaidEnabled: true,
  raidTimeWindowSeconds: 10,
  raidJoinThreshold: 3,
  minimumAccountAgeDays: 7,
  lockdownDurationMinutes: 30,
  // Already locked, so the test doesn't go through the channel lockdown itself.
  isLockedDown: true,
};

let guildCounter = 0;
function joiner(guildId: string, id: number): GuildMember {
  return {
    id: String(id),
    client: {},
    moderatable: true,
    timeout: vi.fn().mockResolvedValue(undefined),
    guild: { id: guildId, name: 'Test' },
    user: { createdTimestamp: Date.now() - 86_400_000, username: `raider${id}`, tag: `raider${id}` },
  } as unknown as GuildMember;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.prisma.raidIncident.create.mockResolvedValue({ id: 'incident-1' });
  mocks.prisma.raidIncident.update.mockResolvedValue({});
  mocks.sendLog.mockResolvedValue(undefined);
});

describe('anti-raid join handling', () => {
  it('reports no raid below the threshold when the server is not locked', async () => {
    mocks.config.mockResolvedValue({ ...baseConfig, isLockedDown: false });
    const guild = `g${++guildCounter}`;
    expect(await antiraidModule.handleMemberJoin(joiner(guild, 1))).toBe(false);
    expect(mocks.prisma.raidIncident.create).not.toHaveBeenCalled();
  });

  it('opens one incident per raid even when joins arrive at the same time', async () => {
    mocks.config.mockResolvedValue(baseConfig);
    const guild = `g${++guildCounter}`;
    const members = Array.from({ length: 8 }, (_, i) => joiner(guild, i));
    const results = await Promise.all(members.map((m) => antiraidModule.handleMemberJoin(m)));

    expect(results.every(Boolean)).toBe(true);
    expect(mocks.prisma.raidIncident.create).toHaveBeenCalledTimes(1);
    expect(mocks.sendLog).toHaveBeenCalledTimes(1);
    expect(mocks.prisma.raidIncident.update).toHaveBeenCalledWith({ where: { id: 'incident-1' }, data: { joinCount: { increment: 1 } } });
    // Young accounts past the threshold are timed out, including the ones added to the open incident.
    expect(members.slice(2).every((m) => vi.mocked(m.timeout).mock.calls.length === 1)).toBe(true);
  });
});
