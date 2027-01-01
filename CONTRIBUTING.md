# Contributing

Bug reports, ideas and pull requests are welcome. Open an [issue](https://github.com/Themeathon/AlwaysOnTV/issues) for bugs and feature requests, and use [Discussions](https://github.com/Themeathon/AlwaysOnTV/discussions) for questions.

## Development setup

You need [Node.js](https://nodejs.org/) 26.3 or higher.

```bash
git clone https://github.com/Themeathon/AlwaysOnTV.git
cd AlwaysOnTV
npm run setup
npm start
```

This starts the server on port 8085 with the built web interface. To work on the web interface, keep the server running and start the development server in a second terminal:

```bash
cd Client
npm run dev
```

It runs at `http://localhost:8087` and forwards API requests to port 8085. To test the Twitch or YouTube sign-in this way, also add the callback URL shown in the settings (with port 8087) to your Twitch or Google application.

## Before you open a pull request

```bash
npm run lint
npm test
```

## Releases

`npm run set-version -- 3.1.0` sets the version everywhere. The **Build** workflow then creates the zip file and `update-manifest.json`, and both belong to the release on GitHub.

For a beta, use a version like `3.1.0-beta.1` and tick **Set as a pre-release** on GitHub. Without the tick, everyone is offered the beta and not only those who turned on beta versions.

## Documentation

The user guide lives in `docs/src` as Markdown files. A new page also needs an entry in `docs/src/SUMMARY.md`, which defines the sidebar.

To preview the guide, install [mdBook](https://rust-lang.github.io/mdBook/guide/installation.html) and run `mdbook serve docs`. Changes on `main` are published automatically.

The guide always describes `main`. If a feature is not released yet, say so in a note, and remove the note with the release.
