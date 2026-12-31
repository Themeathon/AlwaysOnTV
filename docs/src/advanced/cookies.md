# YouTube cookies

YouTube sometimes answers requests from servers with "Sign in to confirm you're not a bot", which stops videos from being added or played. Providing cookies from a logged-in YouTube account avoids this. They are used for video and playlist lookups, DASH streaming and downloads.

1. Install a browser extension that allows exporting cookies in Netscape format (e.g., "Get cookies.txt LOCALLY").
2. Log into your YouTube account in that browser and export your active cookies.
3. In Always On TV, open Settings > YouTube Access and click **Add cookies**. Choose the exported file or paste its contents, then click **Save cookies**.

Alternatively, save the exported file as `data/cookies.txt` (`Server/data/cookies.txt` when installed from source). No restart is needed. When the cookies expire, a banner asks you to export fresh ones.
