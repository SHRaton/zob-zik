import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
} from 'discord.js';
import { config } from '../config.js';
import type { AddMode, GuildPlayer } from '../player/GuildPlayer.js';
import { players } from '../player/manager.js';
import { ensureVoice } from '../player/voice.js';
import { recordActivity } from '../realtime.js';
import { HttpError, type TrackInfo, type UserRef } from '../types.js';
import { resolveUrl, search } from '../youtube.js';

const SAND = 0xd9bf8c;

export const commandDefinitions = [
  new SlashCommandBuilder().setName('site').setDescription('Donne le lien du site pour gérer la musique'),
  new SlashCommandBuilder()
    .setName('play')
    .setDescription('Joue un titre (lien YouTube, playlist ou recherche)')
    .addStringOption((o) => o.setName('recherche').setDescription('Lien ou mots-clés').setRequired(true).setMaxLength(500))
    .addStringOption((o) =>
      o
        .setName('quand')
        .setDescription('Où placer le titre (par défaut : à la fin de la file)')
        .addChoices(
          { name: 'À la fin de la file', value: 'queue' },
          { name: 'Juste après le titre en cours', value: 'next' },
          { name: 'Maintenant', value: 'now' },
        ),
    ),
  new SlashCommandBuilder().setName('skip').setDescription('Passe au titre suivant'),
  new SlashCommandBuilder().setName('pause').setDescription('Met en pause ou reprend la lecture'),
  new SlashCommandBuilder().setName('queue').setDescription('Affiche la file d’attente'),
].map((c) => c.setContexts(0).toJSON()); // 0 = serveurs uniquement

function fmt(seconds: number): string {
  if (!seconds) return 'Live';
  const m = Math.floor(seconds / 60);
  const s = String(Math.floor(seconds % 60)).padStart(2, '0');
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

function siteButton() {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Ouvrir le site').setURL(config.siteUrl),
  );
}

function trackLine(t: TrackInfo): string {
  const title = t.title.replace(/[[\]]/g, '').slice(0, 80);
  return `[${title}](${t.url}) · ${fmt(t.duration)}`;
}

function playerOf(interaction: ChatInputCommandInteraction): GuildPlayer {
  if (!interaction.inCachedGuild()) throw new HttpError(400, 'Cette commande ne marche que sur un serveur.');
  return players.get(interaction.guild);
}

function userOf(interaction: ChatInputCommandInteraction): UserRef {
  const member = interaction.inCachedGuild() ? interaction.member : null;
  return {
    id: interaction.user.id,
    name: member?.displayName ?? interaction.user.displayName,
    avatarUrl: (member ?? interaction.user).displayAvatarURL({ size: 128 }),
  };
}

const handlers: Record<string, (i: ChatInputCommandInteraction) => Promise<void>> = {
  async site(i) {
    const embed = new EmbedBuilder()
      .setColor(SAND)
      .setTitle('ZOBZIK')
      .setURL(config.siteUrl)
      .setDescription('Connecte-toi avec Discord pour ajouter des sons, gérer la file d’attente et les playlists du serveur.');
    await i.reply({ embeds: [embed], components: [siteButton()] });
  },

  async play(i) {
    const player = playerOf(i);
    const user = userOf(i);
    const query = i.options.getString('recherche', true).trim();
    const mode = (i.options.getString('quand') ?? 'queue') as AddMode;

    // Vérifie le salon vocal avant la recherche (plus rapide en cas d'erreur).
    await ensureVoice(player, user.id, !player.connected);
    await i.deferReply();

    let tracks: TrackInfo[];
    let playlistTitle: string | null = null;
    if (/^https?:\/\//i.test(query)) {
      const result = await resolveUrl(query);
      tracks = result.tracks;
      if (result.kind === 'playlist') playlistTitle = result.title ?? 'Playlist';
    } else {
      const results = await search(query);
      if (results.length === 0) throw new HttpError(404, `Aucun résultat pour « ${query} ».`);
      tracks = [results[0]!];
    }

    const wasActive = player.isActive;
    player.add(tracks, user, mode);
    const first = tracks[0]!;
    const playingNow = mode === 'now' || !wasActive;
    if (playlistTitle) recordActivity(player.guild.id, user, playingNow ? 'play-playlist' : 'add-playlist', playlistTitle, tracks.length);
    else recordActivity(player.guild.id, user, playingNow ? 'play' : 'add', first.title);

    const embed = new EmbedBuilder().setColor(SAND).setAuthor({ name: user.name, iconURL: user.avatarUrl });
    if (playlistTitle) {
      embed
        .setTitle(playingNow ? `▶ Lecture de la playlist « ${playlistTitle} »` : `➕ Playlist « ${playlistTitle} » ajoutée`)
        .setDescription(`${tracks.length} titres`);
    } else {
      embed
        .setTitle(playingNow ? '▶ Lecture' : mode === 'next' ? '⏭ Joué ensuite' : '➕ Ajouté à la file')
        .setDescription(trackLine(first));
    }
    if (first.thumbnail) embed.setThumbnail(first.thumbnail);
    await i.editReply({ embeds: [embed], components: [siteButton()] });
  },

  async skip(i) {
    const player = playerOf(i);
    const current = player.current;
    if (!player.isActive || !current) throw new HttpError(400, 'Rien ne joue en ce moment.');
    await ensureVoice(player, i.user.id, true);
    player.next();
    recordActivity(player.guild.id, userOf(i), 'skip', current.track.title);
    await i.reply(`⏭ **${current.track.title}** passé par ${userOf(i).name}.`);
  },

  async pause(i) {
    const player = playerOf(i);
    const status = player.toJSON().status;
    if (status === 'playing' || status === 'loading') {
      player.pause();
      recordActivity(player.guild.id, userOf(i), 'pause');
      await i.reply('⏸ Lecture en pause.');
    } else {
      if (player.queue.length === 0) throw new HttpError(400, 'La file est vide. Utilise /play pour ajouter un titre.');
      await ensureVoice(player, i.user.id, true);
      player.resume();
      recordActivity(player.guild.id, userOf(i), 'resume');
      await i.reply('▶ Lecture reprise.');
    }
  },

  async queue(i) {
    const player = playerOf(i);
    const state = player.toJSON();
    const upcoming = state.queue.slice(state.index + 1);
    const embed = new EmbedBuilder().setColor(SAND).setTitle('File d’attente');
    if (state.current) {
      embed.addFields({
        name: state.status === 'paused' ? '⏸ En pause' : '▶ En cours',
        value: `${trackLine(state.current.track)} — ajouté par ${state.current.requestedBy.name}`,
      });
      if (state.current.track.thumbnail) embed.setThumbnail(state.current.track.thumbnail);
    }
    if (upcoming.length > 0) {
      const lines = upcoming.slice(0, 10).map((q, n) => `\`${n + 1}.\` ${trackLine(q.track)}`);
      if (upcoming.length > 10) lines.push(`… et ${upcoming.length - 10} autres`);
      const total = upcoming.reduce((s, q) => s + q.track.duration, 0);
      embed.addFields({ name: `À venir (${upcoming.length} · ${fmt(total)})`, value: lines.join('\n').slice(0, 1024) });
    }
    if (!state.current && upcoming.length === 0) embed.setDescription('La file est vide. Utilise `/play` pour ajouter un titre.');
    const modes = [state.shuffle && '🔀 Aléatoire', state.loop === 'queue' && '🔁 Boucle file', state.loop === 'track' && '🔂 Boucle titre']
      .filter(Boolean)
      .join(' · ');
    if (modes) embed.setFooter({ text: modes });
    await i.reply({ embeds: [embed], components: [siteButton()] });
  },
};

export async function handleCommand(interaction: ChatInputCommandInteraction): Promise<void> {
  const handler = handlers[interaction.commandName];
  if (!handler) return;
  try {
    await handler(interaction);
  } catch (err) {
    const message = err instanceof HttpError ? err.message : 'Oups, une erreur est survenue.';
    if (!(err instanceof HttpError)) console.error(`/${interaction.commandName} :`, err);
    const payload = { content: `⚠️ ${message}` };
    if (interaction.deferred || interaction.replied) await interaction.editReply(payload).catch(() => {});
    else await interaction.reply({ ...payload, ephemeral: true }).catch(() => {});
  }
}
