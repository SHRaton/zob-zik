import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Client,
  EmbedBuilder,
  Events,
  GatewayIntentBits,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type Guild,
  type VoiceBasedChannel,
} from 'discord.js';
import { config } from '../config.js';
import { players } from '../player/manager.js';

export const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
});

// ---------- Commandes slash ----------

const commands = [
  new SlashCommandBuilder().setName('site').setDescription('Donne le lien du site pour gérer la musique'),
].map((c) => c.toJSON());

async function registerCommands(guild: Guild): Promise<void> {
  try {
    // Commandes par serveur : disponibles immédiatement (les globales peuvent mettre du temps).
    await guild.commands.set(commands);
  } catch (err) {
    console.warn(`Impossible d'enregistrer les commandes sur ${guild.name} :`, (err as Error).message);
  }
}

client.once(Events.ClientReady, async (c) => {
  console.log(`🎵 Bot connecté en tant que ${c.user.tag} sur ${c.guilds.cache.size} serveur(s).`);
  await Promise.all(c.guilds.cache.map(registerCommands));
});

client.on(Events.GuildCreate, (guild) => void registerCommands(guild));

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  if (interaction.commandName === 'site') {
    const embed = new EmbedBuilder()
      .setColor(0xd9bf8c)
      .setTitle('ZOB ZIK')
      .setURL(config.siteUrl)
      .setDescription(
        'Connecte-toi avec Discord pour ajouter des sons, gérer la file d’attente et les playlists du serveur.',
      );
    const button = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Ouvrir le site').setURL(config.siteUrl);
    await interaction.reply({
      embeds: [embed],
      components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button)],
    });
  }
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
