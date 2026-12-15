import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import util from 'node:util';

import pino from '#utils/Pino.js';
import { COOKIES_PATH, hasCookies } from '#utils/ytdl/Cookies.js';
import PlaybackHealth, { BOT_CHECK_PATTERN } from '#utils/ytdl/PlaybackHealth.js';
import YtDlpBinary from '#utils/ytdl/YtDlpBinary.js';

const execFilePromise = util.promisify(execFile);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cacheDir = path.resolve(__dirname, '..', '..', '..', 'cache_downloads');

if (!fs.existsSync(cacheDir)) {
	fs.mkdirSync(cacheDir, { recursive: true });
}

class DownloadManager {
	constructor() {
		this.activeDownloads = new Set();
		this.extensions = ['.mp4', '.mkv', '.webm', '.m4a'];
	}

	getFilePath(videoId) {
		for (const ext of this.extensions) {
			const checkPath = path.join(cacheDir, `${videoId}${ext}`);
			if (fs.existsSync(checkPath)) {
				return checkPath;
			}
		}
		return path.join(cacheDir, `${videoId}.mp4`);
	}

	isDownloaded(videoId) {
		for (const ext of this.extensions) {
			if (fs.existsSync(path.join(cacheDir, `${videoId}${ext}`))) {
				return true;
			}
		}
		return false;
	}

	// Dynamic Garbage Collection: Deletes any file on disk that isn't present in the active queue array
	cleanStaleCache(activeQueueIds) {
		try {
			const physicalFiles = fs.readdirSync(cacheDir);
			
			for (const fileName of physicalFiles) {
				const ext = path.extname(fileName);
				const videoId = path.basename(fileName, ext);

				if (fileName.startsWith('.')) continue;

				const isStillNeeded = activeQueueIds.includes(videoId);
				const isActivelyWriting = this.activeDownloads.has(videoId);

				if (!isStillNeeded && !isActivelyWriting) {
					const targetPath = path.join(cacheDir, fileName);
					fs.unlinkSync(targetPath);
					pino.info(`[DownloadManager] Cleaned up stale, orphaned video asset: ${fileName}`);
				}
			}
		} catch (error) {
			pino.error(`[DownloadManager] Maintenance sweep exception: ${error.message}`);
		}
	}

	async downloadVideo(videoId, quality = 1080) {
		if (this.isDownloaded(videoId) || this.activeDownloads.has(videoId)) {
			return Promise.resolve();
		}

		this.activeDownloads.add(videoId);
		pino.info(`[DownloadManager] Starting pre-download for YouTube ID: ${videoId}`);

		try {
			const url = `https://www.youtube.com/watch?v=${videoId}`;
			const outputTemplate = path.join(cacheDir, videoId);
			const args = [
				'-f', `bestvideo[height<=${Number(quality)}]+bestaudio/best/best`,
				'--merge-output-format', 'mp4',
				...(hasCookies() ? ['--cookies', COOKIES_PATH] : []),
				'--no-warnings',
				'-o', `${outputTemplate}.%(ext)s`,
				url,
			];

			await execFilePromise(YtDlpBinary.path, args, { maxBuffer: 1024 * 1024 * 20 });
			PlaybackHealth.recordSuccess();
			// pino.info(`[DownloadManager] Successfully downloaded and merged video to: ${this.getFilePath(videoId)}`);
		} catch (error) {
			pino.error(`[DownloadManager] Failed downloading video ${videoId}: ${error.message}`);
			if (BOT_CHECK_PATTERN.test(error.stderr || error.message)) PlaybackHealth.recordBotCheck(hasCookies());
			else PlaybackHealth.recordFailure(error.stderr?.trim().split('\n').at(-1) || error.message);
			this.deleteDownloadedVideo(videoId);
		} finally {
			this.activeDownloads.delete(videoId);
		}
	}

	deleteDownloadedVideo(videoId) {
		for (const ext of this.extensions) {
			const filePath = path.join(cacheDir, `${videoId}${ext}`);
			if (fs.existsSync(filePath)) {
				try {
					fs.unlinkSync(filePath);
					// pino.info(`[DownloadManager] Deleted cached video file: ${filePath}`);
				} catch (err) {
					pino.error(`[DownloadManager] Error deleting file ${filePath}: ${err.message}`);
				}
			}
		}
	}
}

export default new DownloadManager();