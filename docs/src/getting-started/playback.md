# Playback settings

The defaults work well for most streams. If you want to change something, open Settings > Playback.

## When the queue is empty

- **Uses a random video from the Random Playlist** plays one random video after another. This is the default.
- **Uses an entire random playlist** picks one of your playlists and plays all of it.

If you turn off both, playback stops at the end of the queue.

If you want to know in advance what plays, turn on the [schedule file](../integrations/stream-info.md#schedule).

## Video quality

**Max. Video Quality** sets the highest quality for YouTube videos. If a video isn't available in that quality, you get the next best one. A change applies from the next video on. Lower it if your internet connection can't keep up.

## Stream or download

**YouTube Playback** decides how YouTube videos get to your player:

- **Stream (DASH)** starts videos right away and needs no disk space. This is the default.
- **Download first** saves a video to disk before it plays, which helps if your connection isn't stable. It needs [FFmpeg](adding-videos.md#your-own-video-files) and enough free space. Videos you no longer need are deleted automatically.

**Queue Caching Look-Ahead Amount** is the number of upcoming videos that Always On TV prepares or downloads in advance.

## When YouTube has problems

Turn on **Play local videos while YouTube playback is broken**, and random videos from [your own files](adding-videos.md#your-own-video-files) keep the stream going until you've fixed the problem. You need at least one local video in your library for this.

## More than one player

You can open the player in OBS and in your browser at the same time. They all show the same video and stay in sync, and the one in OBS sets the pace.
