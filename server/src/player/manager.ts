import type { Guild } from 'discord.js';
import { GuildPlayer, type PlayerState } from './GuildPlayer.js';

type UpdateListener = (guildId: string, state: PlayerState) => void;
type NoticeListener = (guildId: string, message: string) => void;

class PlayerManager {
  private readonly players = new Map<string, GuildPlayer>();
  private readonly updateListeners: UpdateListener[] = [];
  private readonly noticeListeners: NoticeListener[] = [];

  onUpdate(listener: UpdateListener): void {
    this.updateListeners.push(listener);
  }

  onNotice(listener: NoticeListener): void {
    this.noticeListeners.push(listener);
  }

  get(guild: Guild): GuildPlayer {
    let player = this.players.get(guild.id);
    if (!player) {
      player = new GuildPlayer(guild, {
        onUpdate: (state) => this.updateListeners.forEach((l) => l(guild.id, state)),
        onNotice: (message) => this.noticeListeners.forEach((l) => l(guild.id, message)),
      });
      this.players.set(guild.id, player);
    }
    return player;
  }

  find(guildId: string): GuildPlayer | undefined {
    return this.players.get(guildId);
  }

  destroy(guildId: string): void {
    this.players.get(guildId)?.disconnect();
    this.players.delete(guildId);
  }
}

export const players = new PlayerManager();
