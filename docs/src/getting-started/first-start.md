# First start

Open a terminal in your Always On TV folder and run:

```bash
npm start
```

Now open [http://localhost:8085](http://localhost:8085) in your browser and log in.

> [!IMPORTANT]
> The default password is **`AlwaysOnTV`**. Please change it under Settings > Web Password. If only you can reach the machine, you can also turn the password off there.

Keep the terminal open, because Always On TV stops when you close it.

Next, [add some videos](adding-videos.md) and [put the player into OBS](../obs/player.md).

## Where your data is stored

Your videos, playlists, settings and thumbnails are all in the `data` folder. If you installed from source, that's `Server/data`. To make a backup, stop Always On TV and copy that folder.

## Use a different port

Is port 8085 already taken? Open `config.json` in the `data` folder, change `port` and restart Always On TV. Use the new port in all addresses from then on, including the one in OBS.
