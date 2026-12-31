# Twitch

To enable Twitch integration, follow these steps:

1. Visit the Twitch developer console at [https://dev.twitch.tv](https://dev.twitch.tv) and sign in with your Twitch account.
2. Create a new application and obtain the client ID and client secret.
3. Set the callback URL to `<your server address here>/auth/connect/twitch/callback` in the Twitch application settings. For example, when running with default settings locally, the callback URL should be `http://localhost:8085/auth/connect/twitch/callback`.
4. Copy the client ID and client secret from the Twitch developer console.
5. Open the Always On TV web interface and navigate to Settings > Twitch.
6. Paste the client ID and client secret into the corresponding fields and click save.
7. The "Connect With Twitch" button will now be clickable, allowing you to establish the Twitch connection.
