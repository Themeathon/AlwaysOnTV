import process from 'node:process';

import YtDlpBinary from '#utils/ytdl/YtDlpBinary.js';

// Part of `npm run setup`: downloads yt-dlp into Server/bin unless the system already has one
try {
	const { skipped, version } = await YtDlpBinary.ensureLatest();
	process.stdout.write(skipped
		? `Using the system yt-dlp ${version} (${YtDlpBinary.path}).\n`
		: `Installed yt-dlp ${version} to Server/bin.\n`);
}
catch (error) {
	process.stderr.write(`Could not install yt-dlp: ${error.message}\nInstall it with your package manager, or retry from Settings > Playback.\n`);
}
