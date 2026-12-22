import { PermissionFlagsBits } from 'discord.js';
import { getUserVoiceChannel } from '../discord/bot.js';
import { HttpError } from '../types.js';
import type { GuildPlayer } from './GuildPlayer.js';

/**
 * Connecte le bot au salon vocal de l'utilisateur si besoin.
 * `required` : erreur si l'utilisateur n'est dans aucun salon (sinon on ignore).
 */
export async function ensureVoice(player: GuildPlayer, userId: string, required: boolean): Promise<void> {
  if (player.connected) return;
  const channel = getUserVoiceChannel(player.guild.id, userId);
  if (!channel) {
    if (!required) return;
    throw new HttpError(409, "Rejoins d'abord un salon vocal sur Discord pour que le bot puisse te suivre.");
  }
  const perms = channel.permissionsFor(channel.guild.members.me!);
  if (!channel.joinable || !perms?.has(PermissionFlagsBits.Speak)) {
    throw new HttpError(403, `Le bot n'a pas la permission de parler dans « ${channel.name} ».`);
  }
  await player.connect(channel);
}
