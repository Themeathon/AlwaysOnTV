# Updating

Always On TV looks for a new version when it starts and once every hour after that. When there is one, you'll see a banner in the web interface.

## Automatic update

Click **Auto Update** in the banner and Always On TV does the rest. It backs up your data, installs the new version and restarts. If the new version doesn't start, it goes back to the old one by itself.

This works if you installed a release. On Linux and macOS you also need `unzip`, which you can get with `sudo apt install unzip` or `sudo pacman -S unzip`.

> [!NOTE]
> Files you added to the install folder yourself are kept, but don't put any into the folders that came with Always On TV, such as `src` or `public/assets`. Those are replaced with every update. If a new version brings a file with the same name as one of yours, yours is renamed to `<name>.user-<timestamp>`.

## Beta versions

A beta lets you try new features before everyone else. It may still have bugs, so don't use it for a stream that has to run without problems.

Version 2.4.1 and older don't have the switch for this yet. To get your first beta there, download it from the [releases](https://github.com/Themeathon/AlwaysOnTV/releases) and follow [Manual update](#manual-update).

Turn on **Also offer beta versions** under Settings > Updates and save. From then on, the banner also shows betas, and **Auto Update** installs them. When the finished version is out, you get that one too.

If you turn the switch off again, you keep the version you have and get the next finished one.

> [!WARNING]
> An older version may not be able to read the data of a beta. **Auto Update** therefore saves a copy of your data before each update, and you need that copy to [go back](#go-back-to-an-older-version). If you update manually, keep your old folder.

## Go back to an older version

Before each update, **Auto Update** copies your `data` folder into the folder `backups`, which is in the install folder. After the update, a message shows you the exact place.

The name of a copy tells you which versions it belongs to. `pre-v3.1.0-beta.1-from-3.0.0-…` was made before the update to 3.1.0-beta.1 and contains the data of version 3.0.0. Copies made by 3.0.0-beta.1 and older don't have the `from` part.

1. Stop Always On TV.
2. Download the version you want to go back to from the [releases](https://github.com/Themeathon/AlwaysOnTV/releases) and extract it into a new folder.
3. Copy the backup that belongs to this version into the new folder and rename it to `data`.
4. Run `npm run setup` in the new folder, then `npm start`.

Keep the folder of the newer version until everything works. If you updated manually, there is no backup; stop Always On TV and start it from your old folder instead.

> [!NOTE]
> You get everything back as it was right before the update, so changes you made after it are missing. A backup has your settings, library, playlists and thumbnails, but not your own video files, since updates never touch those.

Always On TV keeps the three newest backups, and also the newest one of a finished version. So you can still leave the betas after trying several of them.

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
