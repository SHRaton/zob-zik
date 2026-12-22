import { Client, Events, GatewayIntentBits, PermissionFlagsBits, type VoiceBasedChannel } from 'discord.js';
import { players } from '../player/manager.js';

export const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
});

client.once(Events.ClientReady, (c) => {
  console.log(`🎵 Bot connecté en tant que ${c.user.tag} sur ${c.guilds.cache.size} serveur(s).`);
});

client.on(Events.VoiceStateUpdate, (oldState, newState) => {
  players.find(newState.guild.id)?.checkAlone();
  if (oldState.guild.id !== newState.guild.id) players.find(oldState.guild.id)?.checkAlone();
});

client.on(Events.GuildDelete, (guild) => players.destroy(guild.id));

// ---------- Vérification d'appartenance ----------

const memberCache = new Map<string, { ok: boolean; at: number }>();
const MEMBER_TTL = 60_000;

export async function isGuildMember(guildId: string, userId: string): Promise<boolean> {
  const guild = client.guilds.cache.get(guildId);
  if (!guild) return false;
  const key = `${guildId}:${userId}`;
  const hit = memberCache.get(key);
  if (hit && Date.now() - hit.at < MEMBER_TTL) return hit.ok;
  let ok: boolean;
  try {
    await guild.members.fetch(userId);
    ok = true;
  } catch {
    ok = false;
  }
  memberCache.set(key, { ok, at: Date.now() });
  return ok;
}

export async function canManageGuild(guildId: string, userId: string): Promise<boolean> {
  const guild = client.guilds.cache.get(guildId);
  if (!guild) return false;
  try {
    const member = await guild.members.fetch(userId);
    return member.permissions.has(PermissionFlagsBits.ManageGuild);
  } catch {
    return false;
  }
}

export function getUserVoiceChannel(guildId: string, userId: string): VoiceBasedChannel | null {
  return client.guilds.cache.get(guildId)?.voiceStates.cache.get(userId)?.channel ?? null;
}

export async function listUserGuilds(userId: string) {
  const result: { id: string; name: string; iconUrl: string | null }[] = [];
  for (const guild of client.guilds.cache.values()) {
    if (await isGuildMember(guild.id, userId)) {
      result.push({ id: guild.id, name: guild.name, iconUrl: guild.iconURL({ size: 128 }) });
    }
  }
  return result.sort((a, b) => a.name.localeCompare(b.name));
}
