# YouTube livestream title

Only the title follows the video, since the YouTube API cannot set the game. Titles change only while you are live, and YouTube allows about 190 title changes per day.

1. Create a project in the [Google Cloud Console](https://console.cloud.google.com/projectcreate).
2. Enable the [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com) for it.
3. Set up the [OAuth consent screen](https://console.cloud.google.com/auth/overview) with the user type **External**, then set its publishing status to **In production**. While it stays in "Testing", Google ends the login after 7 days.
4. [Create an OAuth client ID](https://console.cloud.google.com/apis/credentials) of type **Web application** and add the redirect URI `<your server address here>/auth/connect/youtube/callback`, for example `http://localhost:8085/auth/connect/youtube/callback`. Google only accepts `localhost` or https here, so connect from the machine Always On TV runs on.
5. In Always On TV, open Settings > YouTube Livestream, tick **Enabled**, paste the Client ID and Client Secret and click save.
6. Click **Connect With YouTube**. Google warns that the app is unverified; that is expected, since it is your own app.
