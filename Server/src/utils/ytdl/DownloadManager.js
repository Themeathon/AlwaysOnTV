import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import util from 'node:util';

import { PATHS } from '#utils/Paths.js';
import pino from '#utils/Pino.js';
import { COOKIES_PATH, hasCookies } from '#utils/ytdl/Cookies.js';
import PlaybackHealth, { BOT_CHECK_PATTERN } from '#utils/ytdl/PlaybackHealth.js';
import YtDlpBinary from '#utils/ytdl/YtDlpBinary.js';

const execFilePromise = util.promisify(execFile);

const cacheDir = PATHS.cacheDownloadsDir;

if (!fs.existsSync(cacheDir)) {
	fs.mkdirSync(cacheDir, { recursive: true });
}

class DownloadManager {
	constructor() {
		this.activeDownloads = new Set();
		// Only ends a process that hangs: long videos on a slow connection take hours
		this.downloadTimeout = 6 * 60 * 60_000;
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

	// Deletes everything but the finished downloads of the needed videos and the files of running downloads.
	// Files yt-dlp left behind (ID.f137.mp4.part, ID.temp.mp4) go too, also for needed videos: they start over.
	cleanStaleCache(neededIds) {
		let fileNames;
		try {
			fileNames = fs.readdirSync(cacheDir);
		} catch (error) {
			pino.error(`[DownloadManager] Could not read the download cache: ${error.message}`);
			return;
		}

		const finished = new Set(neededIds.flatMap(id => this.extensions.map(ext => `${id}${ext}`)));

		for (const fileName of fileNames) {
			if (fileName.startsWith('.') || finished.has(fileName)) continue;
			if (this.activeDownloads.has(fileName.split('.')[0])) continue;

			try {
				fs.unlinkSync(path.join(cacheDir, fileName));
				pino.info(`[DownloadManager] Cleaned up stale, orphaned video asset: ${fileName}`);
			} catch (error) {
				pino.error(`[DownloadManager] Could not delete ${fileName}: ${error.message}`);
			}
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

			await execFilePromise(YtDlpBinary.path, args, { maxBuffer: 1024 * 1024 * 20, timeout: this.downloadTimeout });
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
