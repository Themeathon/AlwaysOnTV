# YouTube livestream title

Always On TV can change the title of your YouTube live stream along with the current video. You need your own Google app for this. Setting it up takes a few steps, but you only have to do it once.

1. Create a project in the [Google Cloud Console](https://console.cloud.google.com/projectcreate).
2. Enable the [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com) for it.
3. Set up the [OAuth consent screen](https://console.cloud.google.com/auth/overview). Choose **External** as the user type, then set the publishing status to **In production**. If you leave it on "Testing", Google logs you out after 7 days.
4. [Create an OAuth client ID](https://console.cloud.google.com/apis/credentials) of the type **Web application** and add this redirect URI: `http://localhost:8085/auth/connect/youtube/callback`
5. In Always On TV, open Settings > YouTube Livestream and tick **Enabled**.
6. Paste the Client ID and the Client Secret, then save.
7. Click **Connect With YouTube**. Google warns you that the app isn't verified. That's fine, because it's your own app.

The red **How to set up YouTube** panel on that page lists the steps too, with links to the right places at Google.

> [!NOTE]
> Google only accepts redirect URIs with `localhost` or https. The easiest way is to connect from a browser on the machine that runs Always On TV. If you open it through your own https address, use that address in step 4 instead.

## Change the title

Edit **Streaming Title** on the same page. Always On TV replaces `{{videoTitle}}` with the title of the current video. YouTube allows 100 characters, so anything longer is cut off.

## Good to know

- The title only changes while you're live.
- YouTube allows about 190 title changes per day.
- YouTube doesn't let apps change the game, so you have to set that yourself.
