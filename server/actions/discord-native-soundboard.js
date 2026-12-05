import { once } from 'node:events';
import { setTimeout } from 'node:timers/promises';
import { config } from '../data.js';

const idPattern = /^\d{17,20}$/;
export const isDiscordUserId = (value) => typeof value === 'string' && idPattern.test(value);
export const discordUserId = () => config.discordUserId || process.env.DESKDECK_DISCORD_USER_ID?.trim() || '';
let contextPromise;
let playing = false;

function context() {
  if (!contextPromise) {
    contextPromise = connectBot().catch(error => {
      contextPromise = undefined;
      throw error;
    });
  }
  return contextPromise;
}

async function connectBot() {
  const token = process.env.DESKDECK_DISCORD_BOT_TOKEN?.trim();
  const guildId = process.env.DESKDECK_DISCORD_SERVER_ID?.trim();
  const channelId = process.env.DESKDECK_DISCORD_VOICE_CHANNEL_ID?.trim();
  const userId = discordUserId();
  if (!token || !idPattern.test(guildId ?? '') || !idPattern.test((userId || channelId) ?? '')) {
    throw new Error('Configure o bot, o servidor e seu ID do Discord no PC.');
  }
  const [{ Client, Events, GatewayIntentBits, ChannelType }, voice] = await Promise.all([
    import('discord.js'), import('@discordjs/voice'),
  ]);
  const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates] });
  client.on(Events.Error, () => {});
  try {
    const ready = once(client, Events.ClientReady, { signal: AbortSignal.timeout(12000) });
    await Promise.all([ready, client.login(token)]);
    const guild = await client.guilds.fetch(guildId);
    const fixedChannel = userId ? null : await guild.channels.fetch(channelId);
    if (!userId && fixedChannel?.type !== ChannelType.GuildVoice) throw new Error();
    return { client, guild, fixedChannel, voice, botId: client.user.id, voiceChannelType: ChannelType.GuildVoice };
  } catch {
    await client.destroy();
    throw new Error('O bot não conseguiu acessar o servidor ou canal de teste. Confira a configuração e as permissões.');
  }
}

function currentVoiceChannel({ guild, fixedChannel, voiceChannelType }) {
  const userId = discordUserId();
  const channel = userId ? guild.voiceStates.cache.get(userId)?.channel : fixedChannel;
  return channel?.type === voiceChannelType ? channel : null;
}

export async function listNativeSounds() {
  const bot = await context();
  const { client, guild, voice } = bot;
  const results = await Promise.allSettled([guild.soundboardSounds.fetch(), client.fetchDefaultSoundboardSounds()]);
  if (results.every(result => result.status === 'rejected')) throw new Error('Não foi possível carregar os sons do Discord.');
  const sounds = results.flatMap((result, index) => result.status === 'fulfilled'
    ? [...result.value.values()].filter(sound => sound.available !== false).map(sound => {
      const emoji = sound.emoji;
      return {
        id: sound.soundId, name: sound.name, emoji: emoji?.id ? null : emoji?.name,
        emojiId: emoji?.id, group: index === 0 ? 'server' : 'default',
      };
    }) : []);
  return {
    channel: currentVoiceChannel(bot)?.name ?? null,
    connected: voice.getVoiceConnection(guild.id)?.state.status === voice.VoiceConnectionStatus.Ready,
    sounds,
    partial: results.some(result => result.status === 'rejected'),
  };
}

export async function playNativeSound({ soundId } = {}) {
  if (typeof soundId !== 'string' || !/^\d{1,20}$/.test(soundId)) throw new Error('Selecione um som do Discord.');
  if (playing) throw new Error('Aguarde o envio do som anterior.');
  playing = true;
  try {
    const bot = await context();
    const { guild, voice } = bot;
    const { sounds } = await listNativeSounds();
    if (!sounds.some(sound => sound.id === soundId)) throw new Error('Esse som não está disponível.');
    const channel = currentVoiceChannel(bot);
    if (!channel) throw new Error('Entre em um canal de voz deste servidor antes de tocar um som.');
    const active = voice.getVoiceConnection(guild.id);
    const connection = active?.joinConfig.channelId === channel.id ? active : voice.joinVoiceChannel({
      channelId: channel.id, guildId: guild.id, adapterCreator: guild.voiceAdapterCreator,
      selfDeaf: false, selfMute: false,
    });
    try {
      for (let attempt = 0; attempt < 40 && guild.voiceStates.cache.get(bot.botId)?.channelId !== channel.id; attempt++) {
        await setTimeout(250);
      }
      if (guild.voiceStates.cache.get(bot.botId)?.channelId !== channel.id) throw new Error();
      await voice.entersState(connection, voice.VoiceConnectionStatus.Ready, 10000);
    } catch {
      if (![voice.VoiceConnectionStatus.Ready, voice.VoiceConnectionStatus.Destroyed].includes(connection.state.status)) {
        connection.destroy();
      }
      throw new Error('Não foi possível tocar o som. Confira se o bot pode conectar, falar e usar o Soundboard nesse canal.');
    }
    if (currentVoiceChannel(bot)?.id !== channel.id) {
      throw new Error('Você mudou de canal. Toque no som novamente para usar o canal atual.');
    }
    try {
      await channel.sendSoundboardSound({ soundId });
    } catch {
      throw new Error('Não foi possível tocar o som. Confira se o bot pode falar e usar o Soundboard nesse canal.');
    }
    return { channel: channel.name };
  } finally {
    playing = false;
  }
}

export async function leaveNativeVoiceChannel() {
  if (playing) throw new Error('Aguarde o envio do som anterior.');
  const { guild, voice } = await context();
  if (playing) throw new Error('Aguarde o envio do som anterior.');
  voice.getVoiceConnection(guild.id)?.destroy();
  return 'Bot desconectado do canal';
}
