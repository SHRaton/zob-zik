import {
  ActivityType,
  Client,
  Events,
  GatewayIntentBits,
  PermissionFlagsBits,
  type Guild,
  type VoiceBasedChannel,
} from 'discord.js';
import { players } from '../player/manager.js';
import { broadcastPresence } from '../realtime.js';
import type { UserRef } from '../types.js';
import { commandDefinitions, handleCommand } from './commands.js';

export const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
});

// ---------- Commandes slash ----------

async function registerCommands(guild: Guild): Promise<void> {
  try {
    // Commandes par serveur : disponibles immédiatement (les globales peuvent mettre du temps).
    await guild.commands.set(commandDefinitions);
  } catch (err) {
    console.warn(`Impossible d'enregistrer les commandes sur ${guild.name} :`, (err as Error).message);
  }
}

client.once(Events.ClientReady, async (c) => {
  console.log(`🎵 Bot connecté en tant que ${c.user.tag} sur ${c.guilds.cache.size} serveur(s).`);
  await Promise.all(c.guilds.cache.map(registerCommands));
});

client.on(Events.GuildCreate, (guild) => void registerCommands(guild));

client.on(Events.InteractionCreate, (interaction) => {
  if (interaction.isChatInputCommand()) void handleCommand(interaction);
});

client.on(Events.VoiceStateUpdate, (oldState, newState) => {
  players.find(newState.guild.id)?.checkAlone();
  broadcastPresence(newState.guild.id);
  if (oldState.guild.id !== newState.guild.id) {
    players.find(oldState.guild.id)?.checkAlone();
    broadcastPresence(oldState.guild.id);
  }
});

client.on(Events.GuildDelete, (guild) => players.destroy(guild.id));

// ---------- Statut « Écoute … » ----------

// Titre en cours par serveur ; le statut affiche le plus récent.
const nowPlaying = new Map<string, { title: string; at: number }>();
let shownActivity: string | null = null;

players.onUpdate((guildId, state) => {
  const prev = nowPlaying.get(guildId);
  if (state.status === 'playing' && state.current) {
    if (prev?.title !== state.current.track.title) nowPlaying.set(guildId, { title: state.current.track.title, at: Date.now() });
  } else if (state.status !== 'loading') {
    nowPlaying.delete(guildId);
  }
  const latest = [...nowPlaying.values()].sort((a, b) => b.at - a.at)[0]?.title ?? null;
  if (latest === shownActivity || !client.isReady()) return;
  shownActivity = latest;
  client.user.setPresence({ activities: latest ? [{ name: latest.slice(0, 128), type: ActivityType.Listening }] : [] });
});

// ---------- Membres du salon vocal ----------

/** Personnes (hors bots) présentes dans le salon vocal où joue le bot. */
export function voiceListeners(guildId: string): UserRef[] {
  const channelId = players.find(guildId)?.toJSON().voiceChannel?.id;
  const channel = channelId ? client.guilds.cache.get(guildId)?.channels.cache.get(channelId) : null;
  if (!channel?.isVoiceBased()) return [];
  return channel.members
    .filter((m) => !m.user.bot)
    .map((m) => ({ id: m.id, name: m.displayName, avatarUrl: m.displayAvatarURL({ size: 64 }) }));
}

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
