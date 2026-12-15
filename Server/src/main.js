import { initializeDatabase } from './db/index.js';
import setupKoa from './Koa.js';
import Config from './utils/Config.js';
import UpdateChecker from './utils/UpdateChecker.js';

async function start () {
	// Initialize config
	Config.load();

	await initializeDatabase();

	await setupKoa();

	UpdateChecker.start();

	// Initialize queue and history
	await import('./queue/VideoQueue.js');
	await import('./queue/HistoryQueue.js');
}

start();