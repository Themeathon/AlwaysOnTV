# Adding videos

Everything you add ends up in your library. From there you can queue it, sort it into playlists or let Always On TV pick from it at random.

## YouTube videos

1. Open **Videos** and click **Add YouTube video**.
2. Paste the link or the ID of the video.
3. Leave **Add To Random Playlist** ticked if the video may play whenever the queue is empty.
4. If you stream on Twitch, click **Select Game** and choose the game your channel should show during this video. To search for new games, connect [Twitch](../integrations/twitch.md) first.

Want a whole YouTube playlist? Open **Playlists** and click **Import playlist**. If the playlist gets new videos later, just import it again and they're added.

If YouTube asks you to "confirm you're not a bot", add your [YouTube cookies](../advanced/cookies.md).

## Your own video files

Always On TV can play `.mp4`, `.mkv`, `.webm`, `.avi` and `.mov` files from the machine it runs on. It uses FFmpeg to read their length and create thumbnails, so install that first:

- **Ubuntu or Debian:** `sudo apt install ffmpeg`
- **Arch Linux:** `sudo pacman -S ffmpeg`
- **Windows:** `winget install ffmpeg`, then open a new terminal and restart Always On TV
- **macOS:** `brew install ffmpeg`

Then add your files:

1. Open Settings > Local Media, enter the folder your videos are in and save. Subfolders are included.
2. Open **Videos** and click **Add all Local Videos**.

When you put more videos into the folder, click the button again. It only adds the new ones. Your own files go into the Random Playlist automatically.

## Queue your videos

Click the clock icon on a video or playlist to put it in the queue. On a phone, you'll find **Queue Video** and **Queue Playlist** in the ⋮ menu.

The **Dashboard** shows what's playing, what's next and what has already played. You can skip videos there, drag them into a different order or fill the queue with random ones.

Next, choose [how your videos play](playback.md) or go straight to [adding the player to OBS](../obs/player.md).
