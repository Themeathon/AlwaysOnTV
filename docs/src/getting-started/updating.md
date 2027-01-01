# Updating

Always On TV looks for a new version when it starts and once every hour after that. When there is one, you'll see a banner in the web interface.

## Automatic update

Click **Auto Update** in the banner and Always On TV does the rest. It backs up your data, installs the new version and restarts. If the new version doesn't start, it goes back to the old one by itself.

This works if you installed a release. On Linux and macOS you also need `unzip`, which you can get with `sudo apt install unzip` or `sudo pacman -S unzip`.

> [!NOTE]
> Files you added to the install folder yourself are kept, but don't put any into the folders that came with Always On TV, such as `src` or `public/assets`. Those are replaced with every update. If a new version brings a file with the same name as one of yours, yours is renamed to `<name>.user-<timestamp>`.

## Update packages

YouTube changes a lot, and sometimes videos stop playing because of that. **Update packages** under Settings > Updates gets you the newest versions of the tools Always On TV uses, without waiting for a new release. Always On TV restarts afterwards. If something goes wrong, it keeps the versions you had.

If Always On TV downloaded yt-dlp for you, the button is called **Update packages & yt-dlp** and updates that too. If you installed yt-dlp yourself, update it with your package manager instead.

## Manual update

1. Stop Always On TV.
2. Download and extract the [latest release](https://github.com/Themeathon/AlwaysOnTV/releases/latest).
3. Copy your `data` folder from the old folder into the new one.
4. Run `npm run setup` in the new folder, then `npm start`.

## Update from source

Stop Always On TV, run this in the repository folder and start it again:

```bash
git pull && npm run setup
```

## Turn off the reminder

**Don't remind me of this update** hides the banner until the next version is out. If you don't want any reminders, turn them off under Settings > Updates.
