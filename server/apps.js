// Apps e sites que o celular pode abrir. Só o que estiver nesta lista abre.
//   type 'app': target = AppID do Windows (descubra com: Get-StartApps)
//   type 'url': target = endereço do site (abre no navegador padrão)
export const APPS = {
  spotify: { name: 'Spotify', type: 'app', process: 'Spotify', target: 'SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify' },
  discord: { name: 'Discord', type: 'app', process: 'Discord', target: 'com.squirrel.Discord.Discord' },
  youtube: { name: 'YouTube', type: 'url', target: 'https://www.youtube.com' },
  twitch: { name: 'Twitch', type: 'url', target: 'https://www.twitch.tv' },
  crunchyroll: { name: 'Crunchyroll', type: 'url', target: 'https://www.crunchyroll.com/pt-br' },
  netflix: { name: 'Netflix', type: 'url', target: 'https://www.netflix.com' },
  soundcloud: { name: 'SoundCloud', type: 'url', target: 'https://soundcloud.com' },
  'disney-plus': { name: 'Disney+', type: 'url', target: 'https://www.disneyplus.com' },
  'hbo-max': { name: 'HBO Max', type: 'url', target: 'https://www.hbomax.com/br/pt' },
  settings: { name: 'Configurações', type: 'settings', target: 'ms-settings:', process: 'SystemSettings' },
};
