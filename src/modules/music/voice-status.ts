import { type Client, DiscordAPIError, RESTJSONErrorCodes } from 'discord.js';
import { appLogger } from '../../utils/logger.js';

/** Discord allows up to 500 characters; shorter reads better under the channel name. */
const MAX_LENGTH = 200;
/** Lyric lines can change every second or two; never send faster than this. */
const MIN_GAP_MS = 1_200;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Sets the text shown under a voice channel's name. Only one request runs at a time and
 * only the newest text is sent, so fast lyric lines are skipped instead of piling up.
 */
export class VoiceStatus {
  private wanted = '';
  private sent: string | null = null;
  private busy = false;
  private lastAt = 0;
  private blocked = false;

  constructor(
    private readonly client: Client,
    readonly channelId: string,
    private readonly onMissingPermission: () => void,
  ) {}

  set(text: string): void {
    const clean = text.replace(/\s+/g, ' ').trim();
    this.wanted = clean.length > MAX_LENGTH ? `${clean.slice(0, MAX_LENGTH - 1)}…` : clean;
    void this.flush();
  }

  clear(): void {
    this.set('');
  }

  /** Clears right away, skipping the queue, and stops further updates. Used when leaving. */
  async clearNow(): Promise<void> {
    const wasBlocked = this.blocked;
    this.blocked = true;
    // `sent` is still null while the first update is in flight, so clear in that case too.
    if (wasBlocked || (this.sent === '' && !this.busy)) return;
    await this.client.rest.put(`/channels/${this.channelId}/voice-status`, { body: { status: '' } }).catch(() => undefined);
  }

  private async flush(): Promise<void> {
    if (this.busy || this.blocked) return;
    this.busy = true;
    try {
      while (this.wanted !== this.sent && !this.blocked) {
        const wait = MIN_GAP_MS - (Date.now() - this.lastAt);
        if (wait > 0) await sleep(wait);
        const text = this.wanted;
        try {
          await this.client.rest.put(`/channels/${this.channelId}/voice-status`, { body: { status: text } });
        } catch (error) {
          if (
            error instanceof DiscordAPIError &&
            (error.code === RESTJSONErrorCodes.MissingPermissions || error.code === RESTJSONErrorCodes.MissingAccess)
          ) {
            this.blocked = true;
            this.onMissingPermission();
            return;
          }
          // AutoMod or a hiccup: skip this text and carry on with the next one.
          appLogger.debug('Voice status update failed', 'Music', {
            channelId: this.channelId,
            error: error instanceof Error ? error.message : String(error),
          });
        } finally {
          this.lastAt = Date.now();
        }
        this.sent = text;
      }
    } finally {
      this.busy = false;
    }
  }
}
