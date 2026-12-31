# First start

To start Always On TV, follow these steps:

1. Complete the [installation](installation.md).
2. In the terminal (in the extracted release folder, or the repository root if installed from source), run:
   ```bash
   npm start
   ```
   By default, Always On TV starts a web server on port **8085**. You can configure the port in `data/config.json` (`Server/data/config.json` when installed from source).

The first time you launch Always On TV, a default configuration will be created inside the `data/` folder. All persistent user data (`data.db`, `config.json`, `queue.json`, `history.json`, `cookies.txt`, and `thumbnails/`) is stored in `data/`. Older installations automatically move their root files into `data/` on first startup.

> [!IMPORTANT]
> The default password for the web interface is **`AlwaysOnTV`**. Change it, or turn it off for local use, under Settings > Web Password.

## Opening the web UI

To access the Always On TV web interface, follow these steps:

1. Ensure Always On TV is running. (`npm start`).
2. Open your web browser and navigate to `localhost:8085` (or the port set in the `config.json` file).
