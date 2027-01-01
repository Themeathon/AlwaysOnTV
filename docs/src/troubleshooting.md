# Troubleshooting

Find your problem below. If nothing helps, ask on [GitHub Discussions](https://github.com/Themeathon/AlwaysOnTV/discussions) and we'll take a look.

## YouTube videos don't play

A banner at the top of Always On TV usually tells you what's wrong:

- **YouTube blocks playback (red):** add or renew your [YouTube cookies](advanced/cookies.md).
- **Playback keeps failing (yellow):** click **Update AlwaysOnTV** in the banner. If you installed yt-dlp yourself, update it with your package manager too.
- **Your cookies have expired (yellow):** export [new ones](advanced/cookies.md) before YouTube starts blocking you.

Do you have [your own video files](getting-started/adding-videos.md#your-own-video-files) in the library? Then turn on [**Play local videos while YouTube playback is broken**](getting-started/playback.md#when-youtube-has-problems). Your stream keeps going while you fix the problem.

## The player in OBS

- **It shows the login or the sidebar:** use a [player link](obs/player.md) as the URL of the source. It needs neither a password nor any clicks in OBS.
- **It says that the player link is no longer valid:** copy the current link from Settings > OBS Setup and paste it into the properties of the source.
- **It's frozen or looks outdated:** open the properties of the source and click **Refresh cache of current page**.
- **There's no sound:** tick **Control audio via OBS** in the properties and check that the source isn't muted in the mixer.

## Your own videos can't be added

- **"Missing system dependencies":** install [FFmpeg](getting-started/adding-videos.md#your-own-video-files), then restart Always On TV.
- **"No local media folder is set":** add your folder under Settings > Local Media and save.

## You forgot your password

Open `config.json` in the `data` folder (`Server/data` if you installed from source). You'll find the current password there, next to `password`. You can also set a new one, and it works without a restart.
