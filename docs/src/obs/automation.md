# Stream automation

The player can restart your stream on a schedule, for example every 12 hours, and switch to another scene when videos stop playing. Both use the page permissions of the OBS browser source, so nothing else needs to be installed.

1. In OBS, open the properties of the browser source and set **Page permissions** to **Full access to OBS**.
2. Leave **Shutdown source when not visible** and **Refresh browser when scene becomes active** unticked. Otherwise the player is closed as soon as the fallback scene is shown and cannot switch back.
3. In Always On TV, open Settings > Stream Automation. A green message there confirms the permission.
4. Turn on what you want to use. Everything is off by default.

**Restart the stream on a schedule** stops the stream each time it has been live for the hours and minutes you set. Once it is completely off, it stays offline for the seconds you chose and then starts again. For YouTube, 11 hours 55 minutes is a good value, since it only saves recordings of streams under 12 hours. For Twitch, use 47 hours 55 minutes, since it limits streams to 48 hours. The time counts from the start of the stream, so a stream that has already been live for longer is restarted right after you save. Stopping the stream yourself never starts it again.

Turn on **Wait until the current video has ended** to restart between two videos. The next video then starts from the beginning when the stream is back. Set how long the restart may wait at most, and choose a restart time that leaves room for it below the limits above.

**Start the stream again when it ends unexpectedly** covers a stream that Twitch ended after 48 hours or a connection that OBS could not restore. Always On TV starts the stream again after 10 seconds and keeps trying for 10 minutes. This works while the player is open in OBS; a stream that you stop yourself stays off, and opening OBS never starts one.

If you linked a YouTube account in OBS, OBS asks you to pick a broadcast before each start, so the restart cannot finish by itself. Use a YouTube stream key instead.

**Switch the scene when videos stop playing** shows the scene you chose after 5 minutes without a playing video, when Always On TV could not recover by itself. A paused video does not count. Fix the problem, then click **Resolved** in the banner at the top of Always On TV to return to the previous scene. With **Switch back automatically when videos play again**, OBS returns by itself once videos have played for 30 seconds.
