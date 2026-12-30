import process from 'node:process';

import { initializeDatabase } from './db/index.js';
import setupKoa from './Koa.js';
import Config from './utils/Config.js';
import { migratedLegacyItems } from './utils/Paths.js';
import pino from './utils/Pino.js';
import UpdateChecker from './utils/UpdateChecker.js';

async function start() {
	if (migratedLegacyItems.length > 0) {
		pino.info(`Moved legacy user files into data/: ${migratedLegacyItems.join(', ')}`);
	}

	// Initialize config
	Config.load();

	await initializeDatabase();

	await setupKoa();

	process.send?.({ type: 'ready' });

	UpdateChecker.start();

	// Initialize queue and history
	const { default: VideoQueue } = await import('./queue/VideoQueue.js');
	// Caches are empty after a restart; without this the first video waits for yt-dlp
	VideoQueue.prefetchUpcomingVideos();
	await import('./queue/HistoryQueue.js');
}

start();
