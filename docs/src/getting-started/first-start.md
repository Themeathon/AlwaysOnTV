# First start

Open a terminal in your Always On TV folder and run:

```bash
npm start
```

Now open [http://localhost:8085](http://localhost:8085) in your browser, enter the password and click **Log in**.

> [!IMPORTANT]
> The default password is **`AlwaysOnTV`**. Please [change it](#change-the-password) right away.

Keep the terminal open, because Always On TV stops when you close it.

Next, [add some videos](adding-videos.md) and [put the player into OBS](../obs/player.md).

## Change the password

Open Settings > Web Password, enter a new password and save. If you're the only one who can reach the machine, you can also turn the password off there.

Browsers that are already logged in ask for the new password once. A player in OBS that uses a [player link](../obs/player.md) keeps playing. If you ever forget it, see [Troubleshooting](../troubleshooting.md#you-forgot-your-password).

## Find your way around

The sidebar on the left takes you to every page. If you need more room, click the button at the top of it. The sidebar then only shows icons, and you see the name of a page when you point at its icon. Click the button again to bring the names back. Your browser remembers your choice. **Guide** at the bottom always brings you back to this guide.

On a phone or in a narrow window, the pages are at the bottom of the screen instead. **Video Player**, **Guide**, **Help & Discussions** and **Support us on Ko-fi** are in the ⋮ menu at the top right.

## Use your phone or another computer

You can control Always On TV from any device in your network. Open `http://192.168.1.50:8085` there, but with the IP address of the machine that runs it. If the page doesn't load, check that the firewall on that machine allows port 8085.

## Find a setting

The settings have a search bar at the top. Type what you're looking for, and matching settings are highlighted. A yellow dot marks a page with unsaved changes, and a red one means that something is missing there. If you leave the settings without saving, you're asked first. **Open Guide** at the bottom (just **Guide** on a phone) takes you to the matching page of this guide.

## Where your data is stored

Your videos, playlists, settings and thumbnails are all in the `data` folder. If you installed from source, that's `Server/data`. To make a backup, stop Always On TV and copy that folder.

## Use a different port

Is port 8085 already taken? Open `config.json` in the `data` folder, change `port` and restart Always On TV. Use the new port in all addresses from then on, including the one in OBS.
