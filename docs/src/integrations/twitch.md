# Twitch

Connect your Twitch channel, and its title and game change along with the current video.

1. Open the [Twitch Developer Console](https://dev.twitch.tv/console/apps), log in and register a new application.
2. Enter `http://localhost:8085/auth/connect/twitch/callback` as the OAuth Redirect URL. If you open Always On TV under a different address, use that one instead of `http://localhost:8085`.
3. Copy the Client ID, then create a Client Secret and copy that too.
4. In Always On TV, open Settings > Twitch and tick **Enabled**.
5. Paste the Client ID and the Client Secret, then save.
6. Click **Connect With Twitch** and confirm.

You'll also find the steps in the purple **How to set up Twitch** panel on that page.

Treat the Client Secret like a password and don't share it.

## Change the title

Edit **Streaming Title** on the same page. Always On TV replaces `{{videoTitle}}` with the title of the current video, so `24/7 Reruns: {{videoTitle}}` works, for example.

## Change the game

Your channel shows the game you selected for the video. You can change it at any time when you edit the video under **Videos**.
