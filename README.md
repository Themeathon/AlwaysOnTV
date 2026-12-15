# Always On TV

**Your 24/7 VOD streaming companion**

Always On TV is a powerful tool that allows you to manage YouTube videos and playlists and stream them continuously. It functions as an OBS Browser Source, making it easy to integrate with your streaming setup. With Always On TV, you can queue videos and playlists, ensuring non-stop entertainment for your viewers.

## Features

- **Video and Playlist Management:** Easily organize and manage your YouTube videos and playlists within Always On TV.
- **Queue System:** Queue videos and playlists that will play continuously. Once the queue is empty, Always On TV can randomly select videos from a default playlist.
- **Local File Support:** Scan and add video files directly from your server's local storage. The system automatically detects video duration and generates thumbnails using FFmpeg.
- **Twitch Integration:** Always On TV automatically updates your Twitch streaming title and game based on the currently playing video. This feature requires a Twitch connection to be set up.

## Installation

### Prerequisites
- [Node.js](https://nodejs.org/) (Version 26.3 or higher recommended)
- [NPM](https://www.npmjs.com/) (usually included with Node.js)
- [yt-dlp](https://github.com/yt-dlp/yt-dlp) for YouTube playback. If it is installed on your system, Always On TV uses that copy; keep it current with your package manager. If not, `npm run setup` downloads the official build into `Server/bin` (Windows, macOS and Linux on x64 or ARM64), and Always On TV keeps it updated.

### Quick Start (Automated)

To make installation as easy as possible, we have provided an automated script that handles the installation of dependencies for both the Client and Server, builds the frontend, and copies the necessary files to the server.

1. Download the [latest release](https://github.com/Themeathon/AlwaysOnTV/releases/latest) or clone the repository.
2. Open a terminal or command prompt in the **project root directory** (where the `Client` and `Server` folders are located).
3. Run the following command:
   ```bash
   npm run setup
   ```
*This command will install all dependencies, build the frontend, and copy the necessary files to the server.*
   
## Usage

To start Always On TV, follow these steps:

1. Ensure you have completed the installation procedure above.
2. In the terminal (in the project root directory), run:
   ```
   npm start
   ```
   By default, Always On TV starts a web server on port **8085**. You can configure the port in the `Server/config.json` file.

The first time you launch Always On TV, a default configuration will be created. The default password to access the web interface is "AlwaysOnTV". You can change it, or turn the password off for local use, under Settings > Web Password.

### Opening the web UI

To access the Always On TV web interface, follow these steps:

1. Ensure Always On TV is running. (`npm start`).
2. Open your web browser and navigate to `localhost:8085` (or the port set in the `config.json` file).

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

If you run Always On TV only on your own machine, you can skip the login step by turning the password off under Settings > Web Password.

**Troubleshooting**

- *The source is black or shows the login prompt again:* the login cookie was cleared. Log in again through **Interact**.
- *The navigation bar is back:* the OBS browser cache was cleared, which also resets the `k` setting. Press `k` in **Interact** again.
- *The video is frozen or the page looks outdated:* open the source's properties and click **Refresh cache of current page**.
- *No audio in the mixer:* make sure **Control audio via OBS** is ticked and the source is not muted in the mixer.

### Use your own Cookies (Optional)

YouTube sometimes answers requests from servers with "Sign in to confirm you're not a bot", which stops videos from being added or played. Providing cookies from a logged-in YouTube account avoids this. They are used for video and playlist lookups, DASH streaming and downloads.

1. Install a browser extension that allows exporting cookies in Netscape format (e.g., "Get cookies.txt LOCALLY").
2. Log into your YouTube account in that browser and export your active cookies.
3. In Always On TV, open Settings > Playback and click **Add cookies**. Choose the exported file or paste its contents, then click **Save cookies**.

Alternatively, name the exported file `cookies.txt` and place it at `Server/cookies.txt`. Either way the file is picked up on the next request, so no restart is needed.

Settings > Playback shows how many cookies are loaded and when the login cookies expire. Cookie values are never sent to the web interface; it only shows names and expiry dates. When the login cookies expire, or YouTube rejects them, a banner asks you to export fresh ones.

### When YouTube playback stops working

YouTube changes often, and older versions of yt-dlp and youtubei.js stop working when it does. Always On TV watches for this:

- **Red banner, bot check:** YouTube asked to confirm the server is not a bot. Add or refresh your cookies (see above).
- **Yellow banner, playback failing:** several videos in a row failed to load. Click **Update AlwaysOnTV** in the banner, or under Settings > Updates. It updates the server and web interface packages (and the yt-dlp copy in `Server/bin`, if Always On TV installed it), rebuilds the web interface and restarts. If anything fails, it restores the previous packages. A yt-dlp installed by your system is not touched; update it with your package manager.
- **Still broken?** Ask on [GitHub Discussions](https://github.com/Themeathon/AlwaysOnTV/discussions). Fixes that need a newer major version of a library arrive with the next Always On TV release.

While YouTube playback is broken, the player retries the current video every 30 seconds instead of skipping through your queue. To keep the stream running in the meantime, turn on Settings > Playback > **Play local videos while YouTube playback is broken**. It plays random videos from your local media until the problem is fixed or you skip to the next video. Your YouTube queue stays as it was.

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

Always On TV can also update the title of your YouTube live stream when the video changes. Only the title follows the video, because the YouTube API cannot set the game. Titles only change while you are live, and each change uses about 52 of the 10,000 API units Google allows per day, so very short videos can use up the quota.

1. Create a project in the [Google Cloud Console](https://console.cloud.google.com/projectcreate).
2. Enable the [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com) for it.
3. Set up the [OAuth consent screen](https://console.cloud.google.com/auth/overview) with the user type **External**, then set its publishing status to **In production**. While it stays in "Testing", Google ends the login after 7 days.
4. [Create an OAuth client ID](https://console.cloud.google.com/apis/credentials) of type **Web application** and add the redirect URI `<your server address here>/auth/connect/youtube/callback`, for example `http://localhost:8085/auth/connect/youtube/callback`. Google only accepts `localhost` or https here, so connect from the machine Always On TV runs on.
5. In Always On TV, open Settings > Streaming Services > YouTube, tick **Enabled**, paste the Client ID and Client Secret and click save.
6. Click **Connect With YouTube**. Google warns that the app is unverified; that is expected, since it is your own app.

### Update Notifications

Always On TV checks GitHub for a new release on startup and then once every 24 hours. When one is out, the web interface shows a banner linking to the release. "Don't remind me of this update" hides it until the next release. To turn the check off completely, use Settings > Updates.

## Contributions

Contributions to Always On TV are welcome! If you encounter any issues or have ideas for improvements, please submit an issue or a pull request on the GitHub repository.

## License

Always On TV is released under the [MIT License](LICENSE).
