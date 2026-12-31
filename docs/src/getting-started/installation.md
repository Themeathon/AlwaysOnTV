# Installation

You can install Always On TV from a ready-made release or from the source code. Unless you want to work on the code yourself, take the release.

## What you need

- **[Node.js](https://nodejs.org/) 26.3 or newer.** It comes with npm, which you need too. Run `node --version` to see which version you have.
- **[FFmpeg](https://ffmpeg.org/)**, but only if you want to play [your own video files](adding-videos.md#your-own-video-files) or [download YouTube videos](playback.md#stream-or-download) before they play.

YouTube playback also uses [yt-dlp](https://github.com/yt-dlp/yt-dlp). You don't have to install it yourself, since the setup downloads it if it's missing.

## Install a release (recommended)

1. Download the `.zip` file of the [latest release](https://github.com/Themeathon/AlwaysOnTV/releases/latest) and extract it.
2. Open a terminal in the extracted folder. You're in the right place if you see `index.js` and `package.json`.
3. Run the setup:

   ```bash
   npm run setup
   ```

That's it. Continue with the [first start](first-start.md).

## Install from source

1. Download the code:

   ```bash
   git clone https://github.com/Themeathon/AlwaysOnTV.git
   cd AlwaysOnTV
   ```

2. Run the setup. It installs everything and builds the web interface, so it takes a little longer:

   ```bash
   npm run setup
   ```

Then continue with the [first start](first-start.md).
