# Always On TV

**Your 24/7 VOD streaming companion**

Always On TV is a powerful tool that allows you to manage YouTube videos and playlists and stream them continuously. It functions as an OBS Browser Source, making it easy to integrate with your streaming setup. With Always On TV, you can queue videos and playlists, ensuring non-stop entertainment for your viewers.

## Features

- **Video and Playlist Management:** Easily organize and manage your YouTube videos and playlists within Always On TV.
- **Queue System:** Queue videos and playlists that will play continuously. Once the queue is empty, Always On TV can randomly select videos from a default playlist.
- **Local File Support:** Scan and add video files directly from your server's local storage. The system automatically detects video duration and generates thumbnails using FFmpeg.
- **Twitch Integration:** Always On TV automatically updates your Twitch streaming title and game based on the currently playing video. This feature requires a Twitch connection to be set up.
- **OBS Control:** Always On TV can restart your stream on a schedule, start it again when it breaks, and switch to a fallback scene when videos stop playing.
- **Discord Notifications:** Get a message when videos stop playing, the stream ends, YouTube needs new cookies or a new version is out.
- **YouTube Integration:** Always On TV updates the title of your YouTube live stream to match the currently playing video. This feature requires a YouTube connection to be set up.

## Installation

### Prerequisites
- [Node.js](https://nodejs.org/) (Version 26.3 or higher **required**)
- [NPM](https://www.npmjs.com/) (usually included with Node.js)
- [yt-dlp](https://github.com/yt-dlp/yt-dlp) for YouTube playback (`npm run setup` downloads a standalone copy automatically if it is not already installed)

### From a Release (Recommended)

Release archives already include the pre-built web interface, so you do not need to build the frontend yourself.

1. Download and extract the [latest release](https://github.com/Themeathon/AlwaysOnTV/releases/latest) `.zip` archive.
2. Open a terminal or command prompt in the **extracted release folder** (where `index.js` and `package.json` are located).
3. Run:
   ```bash
   npm run setup
   ```
   *This installs the dependencies and downloads `yt-dlp` into `bin/` if it is not already installed on your system.*

### From Source

1. Clone the repository:
   ```bash
   git clone https://github.com/Themeathon/AlwaysOnTV.git
   cd AlwaysOnTV
   ```
2. Open a terminal or command prompt in the **repository root directory** (where the `Client` and `Server` folders are located).
3. Run:
   ```bash
   npm run setup
   ```
   *This installs dependencies for both the Client and Server, builds the frontend, copies it to `Server/public`, and downloads `yt-dlp` into `Server/bin` if it is not already installed on your system.*
   
## Usage

To start Always On TV, follow these steps:

1. Ensure you have completed the installation procedure above.
2. In the terminal (in the extracted release folder, or the repository root if installed from source), run:
   ```bash
   npm start
   ```
   By default, Always On TV starts a web server on port **8085**. You can configure the port in `data/config.json` (`Server/data/config.json` when installed from source).

The first time you launch Always On TV, a default configuration will be created inside the `data/` folder. All persistent user data (`data.db`, `config.json`, `queue.json`, `history.json`, `cookies.txt`, and `thumbnails/`) is stored in `data/`. Older installations automatically move their root files into `data/` on first startup.

> [!IMPORTANT]
> The default password for the web interface is **`AlwaysOnTV`**. Change it, or turn it off for local use, under Settings > Web Password.

### Opening the web UI

To access the Always On TV web interface, follow these steps:

1. Ensure Always On TV is running. (`npm start`).
2. Open your web browser and navigate to `localhost:8085` (or the port set in the `config.json` file).

### Using a reverse proxy

Always On TV refuses changes that come from other websites, so your proxy must pass on the original host name. In nginx, add `proxy_set_header Host $http_host;` and `proxy_set_header X-Forwarded-Proto $scheme;` and allow WebSocket upgrades. Change the default password before you make Always On TV reachable from the internet.

### Adding the player to OBS

The video player lives at `/video`. Add it to OBS (or any streaming software with a browser source, such as Streamlabs or Meld) like this:

1. In OBS, add a new **Browser** source to your scene.
2. Set the URL to `http://localhost:8085/video`. If Always On TV runs on another machine, use that machine's IP address instead of `localhost`, for example `http://192.168.1.50:8085/video`.
3. Set the width to `1920` and the height to `1080`, or to your canvas size.
4. Tick **Control audio via OBS** so the video's audio shows up in the OBS audio mixer.
5. Click **OK**.

If the web password is enabled, the source first shows the login prompt:

1. Select the browser source and click **Interact** below the preview.
2. Type your password into the prompt and confirm. OBS keeps it in a cookie for one year, so you only do this once.

To show only the video, hide the navigation bar and the player controls:

1. Open **Interact** again and click once on the player.
2. Press `k`. This hides the navigation bar and the controls and makes the player fill the source. Press `k` again to bring them back.
3. Close the Interact window.

OBS remembers this, so the player stays clean after the source reloads or OBS restarts. Press `c` in Interact mode to show or hide only the player controls.

### Controlling OBS (Optional)

The player can restart your stream on a schedule, for example every 12 hours, and switch to another scene when videos stop playing. Both use the page permissions of the OBS browser source, so nothing else needs to be installed.

1. In OBS, open the properties of the browser source and set **Page permissions** to **Full access to OBS**.
2. Leave **Shutdown source when not visible** and **Refresh browser when scene becomes active** unticked. Otherwise the player is closed as soon as the fallback scene is shown and cannot switch back.
3. In Always On TV, open Settings > OBS / Streaming. A green message there confirms the permission.
4. Turn on what you want to use. Everything is off by default.

**Restart the stream on a schedule** stops the stream each time it has been live for the hours and minutes you set. Once it is completely off, it stays offline for the seconds you chose and then starts again. For YouTube, 11 hours 55 minutes is a good value, since it only saves recordings of streams under 12 hours. For Twitch, use 47 hours 55 minutes, since it limits streams to 48 hours. The time counts from the start of the stream, so a stream that has already been live for longer is restarted right after you save. Stopping the stream yourself never starts it again.

Turn on **Wait until the current video has ended** to restart between two videos. The next video then starts from the beginning when the stream is back. Set how long the restart may wait at most, and choose a restart time that leaves room for it below the limits above.

**Start the stream again when it ends unexpectedly** covers a stream that Twitch ended after 48 hours or a connection that OBS could not restore. Always On TV starts the stream again after 10 seconds and keeps trying for 10 minutes. This works while the player is open in OBS; a stream that you stop yourself stays off, and opening OBS never starts one.

If you linked a YouTube account in OBS, OBS asks you to pick a broadcast before each start, so the restart cannot finish by itself. Use a YouTube stream key instead.

**Switch the scene when videos stop playing** shows the scene you chose after 5 minutes without a playing video, when Always On TV could not recover by itself. A paused video does not count. Fix the problem, then click **Resolved** in the banner at the top of Always On TV to return to the previous scene. With **Switch back automatically when videos play again**, OBS returns by itself once videos have played for 30 seconds.

### Discord Notifications (Optional)

1. In Discord, open the settings of a channel, then **Integrations** > **Webhooks**. Create a webhook and copy its URL.
2. In Always On TV, open Settings > Notifications, turn on **Send messages to Discord** and paste the URL.
3. Click **Send test message**, choose what you want to hear about and save.

Turn on **Ping me or a role** and tick **Ping** below each message that should ping. It needs your user ID or the ID of a role: turn on Developer Mode in Discord under Settings > Advanced, then right-click your name or the role and copy the ID.

Keep the URL secret, since everyone who has it can post to your channel. The Always On TV server sends the messages. If the internet connection is down, they arrive as soon as it is back.

### Use your own Cookies (Optional)

YouTube sometimes answers requests from servers with "Sign in to confirm you're not a bot", which stops videos from being added or played. Providing cookies from a logged-in YouTube account avoids this. They are used for video and playlist lookups, DASH streaming and downloads.

1. Install a browser extension that allows exporting cookies in Netscape format (e.g., "Get cookies.txt LOCALLY").
2. Log into your YouTube account in that browser and export your active cookies.
3. In Always On TV, open Settings > Playback and click **Add cookies**. Choose the exported file or paste its contents, then click **Save cookies**.

Alternatively, save the exported file as `data/cookies.txt` (`Server/data/cookies.txt` when installed from source). No restart is needed. When the cookies expire, a banner asks you to export fresh ones.

### Twitch Integration

To enable Twitch integration, follow these steps:

1. Visit the Twitch developer console at [https://dev.twitch.tv](https://dev.twitch.tv) and sign in with your Twitch account.
2. Create a new application and obtain the client ID and client secret.
3. Set the callback URL to `<your server address here>/auth/connect/twitch/callback` in the Twitch application settings. For example, when running with default settings locally, the callback URL should be `http://localhost:8085/auth/connect/twitch/callback`.
4. Copy the client ID and client secret from the Twitch developer console.
5. Open the Always On TV web interface and navigate to Settings > Streaming Services > Twitch.
6. Paste the client ID and client secret into the corresponding fields and click save.
7. The "Connect With Twitch" button will now be clickable, allowing you to establish the Twitch connection.

### YouTube Integration

Only the title follows the video, since the YouTube API cannot set the game. Titles change only while you are live, and YouTube allows about 190 title changes per day.

1. Create a project in the [Google Cloud Console](https://console.cloud.google.com/projectcreate).
2. Enable the [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com) for it.
3. Set up the [OAuth consent screen](https://console.cloud.google.com/auth/overview) with the user type **External**, then set its publishing status to **In production**. While it stays in "Testing", Google ends the login after 7 days.
4. [Create an OAuth client ID](https://console.cloud.google.com/apis/credentials) of type **Web application** and add the redirect URI `<your server address here>/auth/connect/youtube/callback`, for example `http://localhost:8085/auth/connect/youtube/callback`. Google only accepts `localhost` or https here, so connect from the machine Always On TV runs on.
5. In Always On TV, open Settings > Streaming Services > YouTube, tick **Enabled**, paste the Client ID and Client Secret and click save.
6. Click **Connect With YouTube**. Google warns that the app is unverified; that is expected, since it is your own app.

### Updating Always On TV

Always On TV checks GitHub for a new release on startup and then once every hour. When one is out, the web interface shows a banner with two options:

- **Auto Update** *(packaged releases)*: Backs up your `data/` folder into `backups/`, downloads and verifies the new release checksum, installs dependencies, swaps the code in place, runs any database/config migrations automatically, and restarts. If the new version fails to start, Always On TV rolls back automatically.
  Files and folders you added yourself stay where they are, both in the install folder and at the top level of `public/`. Everything the release ships is replaced, so do not keep your own files inside folders such as `src/` or `public/assets/`. If a new release brings a file or folder with the same name as yours, yours is renamed to `<name>.user-<timestamp>`.
- **Manual Update**: Download and extract the latest release, copy your `data/` folder into the new folder, and run `npm run setup` followed by `npm start`. Database and config migrations run automatically on startup.
- **From Source**: Run `git pull && npm run setup` in the repository root.

"Don't remind me of this update" hides the banner until the next release. To turn the check off completely, use Settings > Updates.

## Contributions

Contributions to Always On TV are welcome! If you encounter any issues or have ideas for improvements, please submit an issue or a pull request on the GitHub repository.

## License

Always On TV is released under the [MIT License](LICENSE).

## Troubleshooting

**YouTube videos stop playing**
- *Red banner (bot check):* add or refresh your YouTube cookies under Settings > Playback.
- *Yellow banner (playback failing):* click **Update AlwaysOnTV** in the banner or under Settings > Updates. If your system installed yt-dlp, update it with your package manager too.
- To keep the stream running meanwhile, turn on Settings > Playback > **Play local videos while YouTube playback is broken**.
- Still broken? Ask on [GitHub Discussions](https://github.com/Themeathon/AlwaysOnTV/discussions).

**OBS browser source**
- *Black screen or login prompt again:* log in again through **Interact**.
- *Navigation bar is back:* press `k` in **Interact** again.
- *Video frozen or page outdated:* click **Refresh cache of current page** in the source's properties.
- *No audio in the mixer:* tick **Control audio via OBS** and check that the source is not muted.
