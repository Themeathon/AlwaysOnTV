import { once } from 'node:events';
import process from 'node:process';
import { setInterval } from 'node:timers';

import { initializeDatabase } from './db/index.js';
import setupKoa from './Koa.js';
import HistoryQueue from './queue/HistoryQueue.js';
import RandomPlan from './queue/RandomPlan.js';
import VideoQueue from './queue/VideoQueue.js';
import Config from './utils/Config.js';
import Notifier from './utils/Notifier.js';
import { migratedLegacyItems } from './utils/Paths.js';
import pino from './utils/Pino.js';
import ScheduleExport from './utils/ScheduleExport.js';
import StreamInfo from './utils/StreamInfo.js';
import UpdateChecker from './utils/UpdateChecker.js';

const PREFETCH_INTERVAL = 10 * 60 * 1000;

async function start() {
	if (migratedLegacyItems.length > 0) {
		pino.info(`Moved legacy user files into data/: ${migratedLegacyItems.join(', ')}`);
	}

	// Initialize config
	Config.load();

	await initializeDatabase();

	// Requests must not see the queue before it was read, and would lose it with their first change
	await Promise.all([VideoQueue.ready, HistoryQueue.ready, RandomPlan.ready]);

	const { server } = await setupKoa();
	// Rejects when the port is taken, before the launcher hears that this version works
	if (!server.listening) await once(server, 'listening');

	// Only from here on: a failed start has to end the process, so the launcher can roll back an update
	process.on('unhandledRejection', error => {
		pino.error({ err: error }, 'Unhandled promise rejection');
	});

	process.send?.({ type: 'ready' });

	UpdateChecker.start();
	Notifier.start();
	StreamInfo.start();
	ScheduleExport.start();

	// Caches are empty after a restart; without this the first video waits for yt-dlp
	VideoQueue.prefetchUpcomingVideos();
	// Stream URLs expire while a video of many hours plays
	setInterval(() => VideoQueue.prefetchUpcomingVideos(), PREFETCH_INTERVAL).unref();
}

await start();
