# Adding videos

Everything you add ends up in your library. From there you can queue it, sort it into playlists or let Always On TV pick from it at random. On a phone, some of the buttons on this page have shorter names, such as **YouTube** instead of **Add YouTube video**.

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

Point at a video or playlist and click the playlist icon with the play symbol to put it in the queue. On a touch screen, tap **Queue** below it.

The **Dashboard** shows what's playing, what's next and what has already played. You can also pause, skip or jump to another point in the video there. The queue is grouped by day, and every video has its start and end time next to it. Click **Video**, **Playlist** or **Random** above the queue to add something. On a phone, they are behind **Add**. While the [schedule](../integrations/stream-info.md#schedule) is on, the next random videos are listed below the queue. In smaller windows and on phones, the queue and the history are two tabs.

If you delete a video from your library, it also disappears from the queue. A video that is playing right now keeps playing.

## Change the order

To move a video in the queue, drag its row up or down. The start times change while you drag, so you see right away when everything will play. Press Escape or let go outside the list, and the video goes back to its place.

Touch screens have up and down buttons on every row instead. To move a video further, open the ⋮ menu of the video and choose **Move To Top** or **Move To Bottom**.

In your own playlists, you can also drag the videos, use the up and down buttons or choose **Edit Position**. The order of the Random Playlist doesn't matter, so you can't change it.

Next, choose [how your videos play](playback.md) or go straight to [adding the player to OBS](../obs/player.md).
