# Stream automation

Always On TV can restart your stream on a schedule, bring it back when it breaks and switch to another scene when videos stop playing. All of this runs through the player in OBS, so you don't have to install anything else. Everything is off until you turn it on.

> [!NOTE]
> Stream automation will be part of the next release and is not in version 2.4.1 yet. If you want to use it now, [install from source](../getting-started/installation.md#install-from-source).

## Give the player permission

1. In OBS, open the properties of your browser source and set **Page permissions** to **Full access to OBS**.
2. Make sure that **Shutdown source when not visible** and **Refresh browser when scene becomes active** are not ticked. Otherwise the player closes when the scene changes and can't switch back.
3. In Always On TV, open Settings > Stream Automation. A green message tells you that it worked.

> [!NOTE]
> Page permissions are a feature of OBS, so other streaming software may not have them.

## Restart the stream on a schedule

YouTube only saves recordings of streams under 12 hours, and Twitch ends every stream after 48 hours. A regular restart keeps you below these limits.

Turn on **Restart the stream on a schedule** and choose how long your stream may run:

| Platform | Good value |
| --- | --- |
| YouTube | 11 hours 55 minutes |
| Twitch | 47 hours 55 minutes |

You can also set how many seconds the stream stays offline before it starts again. The time counts from the moment your stream went live. If it has already been live for longer, it restarts right after you save.

If you don't want to cut a video off, turn on **Wait until the current video has ended**. You then also set how long it may wait at most. Pick a shorter restart time in that case, so that the wait still fits below the limit.

## Bring back a broken stream

Turn on **Start the stream again when it ends unexpectedly** for the times when Twitch ends your stream or your connection drops for too long. Always On TV starts it again after 10 seconds and keeps trying for 10 minutes.

If you stop the stream yourself, it stays off. Opening OBS never starts a stream either.

> [!WARNING]
> Did you connect your YouTube account in OBS? Then OBS asks you to pick a broadcast before every start, and Always On TV can't do that for you. Use a YouTube stream key instead.

## Switch the scene when videos stop

Turn on **Switch the scene when videos stop playing** and choose a scene, for example one that says you'll be right back. OBS switches to it when no video has played for 5 minutes. Pausing a video doesn't count.

Once you've fixed the problem, click **Resolved** in the banner at the top of Always On TV to go back to your previous scene. If you'd rather not do that by hand, turn on **Switch back automatically when videos play again**. OBS then returns after videos have played for 30 seconds.

To hear about it right away, set up [Discord notifications](../integrations/discord.md).
