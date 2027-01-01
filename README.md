# Always On TV

[![CI](https://github.com/Themeathon/AlwaysOnTV/actions/workflows/ci.yml/badge.svg)](https://github.com/Themeathon/AlwaysOnTV/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Themeathon/AlwaysOnTV)](https://github.com/Themeathon/AlwaysOnTV/releases/latest)
[![License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Always On TV plays your YouTube videos, playlists and local files around the clock as an OBS browser source.

Read the **[User Guide](https://themeathon.github.io/AlwaysOnTV/)** for installation, OBS setup, integrations and troubleshooting.

## Features

- **24/7 playback:** queue videos and playlists. When the queue is empty, random videos keep the stream going.
- **[YouTube and local files](https://themeathon.github.io/AlwaysOnTV/getting-started/adding-videos.html):** add YouTube videos and playlists or scan video files on your server.
- **[OBS browser source](https://themeathon.github.io/AlwaysOnTV/obs/player.html):** works in OBS, Streamlabs and Meld.
- **[Stream automation](https://themeathon.github.io/AlwaysOnTV/obs/automation.html):** restart on a schedule, bring back a broken stream and switch scenes when videos stop.
- **[Twitch](https://themeathon.github.io/AlwaysOnTV/integrations/twitch.html) and [YouTube](https://themeathon.github.io/AlwaysOnTV/integrations/youtube.html) titles:** follow the video that is playing, including the game on Twitch.
- **[Stream info](https://themeathon.github.io/AlwaysOnTV/integrations/stream-info.html):** the title, time left and more as text files and JSON, for OBS, overlays and chat bots.
- **[Discord notifications](https://themeathon.github.io/AlwaysOnTV/integrations/discord.html):** get a message when something breaks or an update is out.

## Quick start

You need [Node.js](https://nodejs.org/) 26.3 or higher. Download and extract the [latest release](https://github.com/Themeathon/AlwaysOnTV/releases/latest), then run this in its folder:

```bash
npm run setup
npm start
```

Then open `http://localhost:8085` in your browser.

> [!IMPORTANT]
> The default password is **`AlwaysOnTV`**. Change it, or turn it off for local use, under Settings > Web Password.

## Contributing

Bug reports, ideas and pull requests are welcome. See the [Contribution Guide](CONTRIBUTING.md). For questions, use [Discussions](https://github.com/Themeathon/AlwaysOnTV/discussions).

## License

Always On TV is released under the [MIT License](LICENSE).
