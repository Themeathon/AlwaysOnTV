# Updating

Always On TV checks GitHub for a new release on startup and then once every hour. When one is out, the web interface shows a banner with two options:

- **Auto Update** *(packaged releases)*: Backs up your `data/` folder into `backups/`, downloads and verifies the new release checksum, installs dependencies, swaps the code in place, runs any database/config migrations automatically, and restarts. If the new version fails to start, Always On TV rolls back automatically.
  Files and folders you added yourself stay where they are, both in the install folder and at the top level of `public/`. Everything the release ships is replaced, so do not keep your own files inside folders such as `src/` or `public/assets/`. If a new release brings a file or folder with the same name as yours, yours is renamed to `<name>.user-<timestamp>`.
- **Manual Update**: Download and extract the latest release, copy your `data/` folder into the new folder, and run `npm run setup` followed by `npm start`. Database and config migrations run automatically on startup.
- **From Source**: Run `git pull && npm run setup` in the repository root.

"Don't remind me of this update" hides the banner until the next release. To turn the check off completely, use Settings > Updates.
