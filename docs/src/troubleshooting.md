# Troubleshooting

## YouTube videos stop playing
- *Red banner (bot check):* add or refresh your [YouTube cookies](advanced/cookies.md) under Settings > YouTube Access.
- *Yellow banner (playback failing):* click **Update AlwaysOnTV** in the banner or under Settings > Updates. If your system installed yt-dlp, update it with your package manager too.
- To keep the stream running meanwhile, turn on Settings > Playback > **Play local videos while YouTube playback is broken**.
- Still broken? Ask on [GitHub Discussions](https://github.com/Themeathon/AlwaysOnTV/discussions).

## OBS browser source
- *Black screen or login prompt again:* log in again through [**Interact**](obs/player.md).
- *Navigation bar is back:* press `k` in **Interact** again.
- *Video frozen or page outdated:* click **Refresh cache of current page** in the source's properties.
- *No audio in the mixer:* tick **Control audio via OBS** and check that the source is not muted.
