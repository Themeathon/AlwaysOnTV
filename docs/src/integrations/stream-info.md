# Stream info

Always On TV can tell other programs what is playing: the title, the game, how long it still runs, what comes next and more. You decide how it looks. Use it for texts in OBS, for your own overlay or for commands in your chat.

There are two ways to get it, and both are off at first, as is the [schedule](#schedule). Turn on what you need under Settings > Stream Info, then save.

- **Text files** are the easiest way for OBS and for bots on the same machine.
- **The web address** is for bots and overlays that read from a link, also on other machines.

Everything is empty while no player is open, since nothing is on your stream then.

## Show the title in OBS

1. Turn on **Write text files** and save.
2. In OBS, add a **Text** source and tick **Read from file**.
3. Choose `title.txt` from the folder that the settings show.

Do the same for every other value you want to see. OBS checks the files once per second, so a running time is one or two seconds behind.

If OBS runs on another machine, it can't reach these files. Use the web address there.

## All values

Each one is a file, for example `title.txt`. The same names work in the web address.

| Name | Example | What it is |
|---|---|---|
| `title` | My best run | Title of the video |
| `game` | Celeste | Its game |
| `length` | 1:02:33 | How long the video is |
| `elapsed` | 12:04 | How long it has been playing |
| `remaining` | 50:29 | How long it still plays |
| `ends-at` | 21:45 | When it ends |
| `recorded` | 14 Mar 2016 | The [original date](#the-original-date) |
| `published` | 24 Oct 2009 | When it was published on YouTube |
| `on-air-since` | 20:42 | When it started on your stream |
| `channel` | Rick Astley | The YouTube channel |
| `url` | https://youtu.be/dQw4w9WgXcQ | Link to the video on YouTube |
| `next-title` | My worst run | Title of the next video |
| `next-game` | Hollow Knight | Its game |
| `next-at` | 21:45 | When the next video starts |
| `previous-title` | My first run | Title of the video before this one |
| `queue-count` | 12 | Videos in the queue |
| `queue-length` | 4 h 20 min | How long the queue is |
| `now-playing` | My best run (Celeste) | Your own text, see below |

A value that isn't known stays empty. Your own video files have no link, channel or publish date, for example.

Times use the time zone of the machine Always On TV runs on. Under Settings > Date and Time, [choose the formats](../getting-started/date-and-time.md), such as 9:45 PM instead of 21:45.

### Your own text

Under **Now playing**, write a line that combines several values. Put their names in double curly brackets. You can use every name from the table above except `now-playing` itself. The settings list them too, and a click adds one to your text.

| You write | You get |
|---|---|
| `{{title}} · {{game}} · {{remaining}} left` | My best run · Celeste · 50:29 left |
| `{{title}} (recorded {{recorded}})` | My best run (recorded 14 Mar 2016) |
| `Next at {{next-at}}: {{next-title}}` | Next at 21:45: My worst run |
| `{{queue-count}} videos, {{queue-length}}` | 12 videos, 4 h 20 min |

The result is in `now-playing.txt` and under `now-playing` in the web address. A name that doesn't exist stays as you wrote it, so you can spot a typo. A value that isn't known stays empty.

## The original date

If you upload old recordings, YouTube's date says little about when they were made. So you can enter the real one: open **Videos**, click **Edit Video** and set **Original date**. Type it, or pick it from the calendar.

Without your own date, `recorded` shows the one from YouTube. For a recorded livestream, that's the day it was live. Videos from an imported playlist, and those you added before version 3.0, get it the first time they play.

## Web address

1. Turn on **Web address** and save.
2. Copy the address that appears. It looks like `http://localhost:8085/api/stream-info?key=…`. The key is hidden until you click the eye; the copy button always copies the whole address.

It returns everything at once as JSON, the same as the file `info.json`. To get a single value as plain text, put its name in front of the question mark:

```text
http://localhost:8085/api/stream-info/title?key=…
```

> [!NOTE]
> The key in the address can only read the stream info. If it got into the wrong hands, click **New address**. The old one stops working at once.

### In a chat bot

Bots on your own machine can use the address as it is. In Streamer.bot, add **Fetch URL** to an action and enter the address of a single value.

Bots that run on the internet, such as Nightbot and StreamElements, can't reach `localhost`. They only work if Always On TV is [available on the internet](../advanced/reverse-proxy.md), so a local bot is easier. In Nightbot, the command is `$(urlfetch https://your-address/api/stream-info/title?key=…)`. Plain texts are never longer than 399 characters, because Nightbot doesn't accept more.

### The JSON

```json
{
  "state": "playing",
  "current": {
    "title": "My best run",
    "game": "Celeste",
    "length": 3753,
    "channel": "Rick Astley",
    "recorded_at": "2016-03-14",
    "recorded_at_is_manual": true,
    "published_at": "2024-10-24T18:00:00.000Z",
    "url": "https://youtu.be/dQw4w9WgXcQ",
    "thumbnail": "https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg",
    "elapsed": 724,
    "remaining": 3029,
    "started_at": "2027-01-01T19:42:00.000Z",
    "ends_at": "2027-01-01T20:45:00.000Z"
  },
  "next": { "title": "…", "starts_at": "2027-01-01T20:45:00.000Z" },
  "previous": { "title": "…" },
  "queue": { "count": 12, "length": 15600 }
}
```

- `state` is `playing`, `paused` or `offline`. While it's `offline`, everything else is `null`.
- Lengths are in seconds, and times are in UTC.
- `next` and `previous` have the same fields as `current`, except for the last four.
- Unknown values are `null`.
- `recorded_at` is your own date if `recorded_at_is_manual` is `true`, otherwise the one from YouTube.
- The `thumbnail` of your own video files starts with `/thumbnails/`. Put the address of Always On TV in front of it.

Every website may read the address, so your overlay can be a page of its own.

## Schedule

The schedule lists everything that plays next, for example for your website.

1. Turn on **Schedule** and save.
2. Copy the path of the file `schedule.json`.

The file updates itself within a few seconds when the queue changes or the next video starts. Pauses, seeks and changes in your library can take up to 20 seconds. How you bring it to your website is up to you, for example with a program that syncs the folder.

If you also turn on the [web address](#web-address), you get the same content from a link:

```text
http://localhost:8085/api/stream-info/schedule?key=…
```

The link needs both switches. While one of them is off, it answers with the error 404.

### Random videos

While the schedule is on, Always On TV chooses random videos up to 24 hours ahead, with at most 200 of them in the schedule. They really play in that order. The dashboard shows the next 10 below the queue, marked with **Random**. They aren't part of the queue, so you can't move them, and **Clear** doesn't remove them. A video doesn't come again until every other video of the Random Playlist had its turn.

Videos that you queue always play first, and the random ones move back. If you take a planned video out of the Random Playlist, only that one disappears from the schedule.

### What is in the schedule

```json
{
  "updated_at": "2027-01-01T20:15:00.000Z",
  "current": {
    "title": "My best run",
    "game": "Celeste",
    "length": 3753,
    "channel": "Rick Astley",
    "recorded_at": "2016-03-14",
    "recorded_at_is_manual": true,
    "published_at": "2024-10-24T18:00:00.000Z",
    "url": "https://youtu.be/dQw4w9WgXcQ",
    "thumbnail": "https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg",
    "starts_at": "2027-01-01T19:42:00.000Z",
    "ends_at": "2027-01-01T20:45:00.000Z"
  },
  "items": [
    { "title": "…", "starts_at": "2027-01-01T20:45:00.000Z", "ends_at": "2027-01-01T21:45:00.000Z", "random": true }
  ],
  "ends_at": "2027-01-01T21:45:00.000Z",
  "then": "random"
}
```

- `items` is everything after the current video, in order. Each one has the same fields as `current`, and `random` is `true` if Always On TV chose it.
- All times are in UTC, so your website can show them in the time zone of each visitor. Unknown values are `null`.
- While no player is open, nothing is on your stream. Then `current` and all times are `null`, but `items` stays.
- A video whose `length` isn't known yet counts as 0 seconds, so the times after it are too early.
- `thumbnail` is `null` for pictures that are only on your machine.
- `then` says what follows the last entry: `random` for more random videos, or `nothing`.
- `updated_at` is the time of the last change. While Always On TV is closed or the schedule is turned off, the file keeps its last content.

While [local videos stand in for YouTube](../getting-started/playback.md#when-youtube-has-problems), `current` is the local video. The times after it are only a guess then, since nobody knows when YouTube works again.
