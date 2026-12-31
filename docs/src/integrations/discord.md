# Discord notifications

Always On TV can message you on Discord when videos stop playing, the stream ends, YouTube causes trouble or a new version is out.

> [!NOTE]
> Discord notifications will be part of the next release and are not in version 2.4.1 yet. If you want to use them now, [install from source](../getting-started/installation.md#install-from-source).

1. In Discord, open the settings of the channel that should get the messages. Go to **Integrations** > **Webhooks**, create a webhook and copy its URL.
2. In Always On TV, open Settings > Notifications, turn on **Send messages to Discord** and paste the URL.
3. Click **Send test message** to see if it works.
4. Choose what you want to hear about, then save.

> [!WARNING]
> Keep the URL to yourself. Anyone who has it can post in your channel.

## Which messages you can get

- **Videos stopped playing:** needs [the scene switch](../obs/automation.md#switch-the-scene-when-videos-stop) to be on.
- **The stream ended unexpectedly:** needs the player to be open in OBS, with [permission to control it](../obs/automation.md#give-the-player-permission).
- **YouTube problems:** your cookies have expired, or YouTube blocks playback.
- **New AlwaysOnTV version:** needs the update check under Settings > Updates.

If your internet is down, the messages arrive once it's back, up to 24 hours later.

## Get a ping

1. In Discord, turn on Developer Mode under Settings > Advanced.
2. Right-click your name, or a role in the server settings, and copy the ID.
3. In Always On TV, turn on **Ping me or a role** and paste the ID.
4. Tick **Ping** below every message that should ping, then save.
