import type { Guild } from 'discord.js';
import { GuildPlayer, type PlayerState } from './GuildPlayer.js';

type UpdateListener = (guildId: string, state: PlayerState) => void;
type NoticeListener = (guildId: string, message: string) => void;

class PlayerManager {
  private readonly players = new Map<string, GuildPlayer>();
  onUpdate: UpdateListener = () => {};
  onNotice: NoticeListener = () => {};

  get(guild: Guild): GuildPlayer {
    let player = this.players.get(guild.id);
    if (!player) {
      player = new GuildPlayer(guild, {
        onUpdate: (state) => this.onUpdate(guild.id, state),
        onNotice: (message) => this.onNotice(guild.id, message),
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
