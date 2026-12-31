# Installation

## Prerequisites

- [Node.js](https://nodejs.org/) (Version 26.3 or higher **required**)
- [NPM](https://www.npmjs.com/) (usually included with Node.js)
- [yt-dlp](https://github.com/yt-dlp/yt-dlp) for YouTube playback (`npm run setup` downloads a standalone copy automatically if it is not already installed)

## From a release (recommended)

Release archives already include the pre-built web interface, so you do not need to build the frontend yourself.

1. Download and extract the [latest release](https://github.com/Themeathon/AlwaysOnTV/releases/latest) `.zip` archive.
2. Open a terminal or command prompt in the **extracted release folder** (where `index.js` and `package.json` are located).
3. Run:
   ```bash
   npm run setup
   ```
   *This installs the dependencies and downloads `yt-dlp` into `bin/` if it is not already installed on your system.*

## From source

1. Clone the repository:
   ```bash
   git clone https://github.com/Themeathon/AlwaysOnTV.git
   cd AlwaysOnTV
   ```
2. Open a terminal or command prompt in the **repository root directory** (where the `Client` and `Server` folders are located).
3. Run:
   ```bash
   npm run setup
   ```
   *This installs dependencies for both the Client and Server, builds the frontend, copies it to `Server/public`, and downloads `yt-dlp` into `Server/bin` if it is not already installed on your system.*
