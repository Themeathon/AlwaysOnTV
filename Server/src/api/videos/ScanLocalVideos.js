import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

import GameDatabase from '#db/GameDatabase.js';
import RandomPlaylistDatabase from '#db/RandomPlaylistDatabase.js';
import VideoDatabase from '#db/VideoDatabase.js';
import Config from '#utils/Config.js';
import { PATHS } from '#utils/Paths.js';
import pino from '#utils/Pino.js';

import Socket from '../../Socket.js';
import AbstractEndpoint from '../AbstractEndpoint.js';

const SUPPORTED_EXTENSIONS = ['.mp4', '.mkv', '.webm', '.avi', '.mov'];

const run = promisify(execFile);
// A damaged file or a dead network drive can make ffmpeg hang forever; SIGKILL, since it may ignore SIGTERM then
export const commandOptions = { timeout: 30 * 1000, killSignal: 'SIGKILL', maxBuffer: 10 * 1024 * 1024 };

let isScanning = false;

class ScanLocalVideos extends AbstractEndpoint {
	setup() {
		this.add(this.scanVideos);
	}

	async findVideoFiles(dir) {
		let files = [];
		try {
			const entries = await fs.readdir(dir, { withFileTypes: true });
			for (const entry of entries) {
				const fullPath = path.join(dir, entry.name);
				if (entry.isDirectory()) {
					files = files.concat(await this.findVideoFiles(fullPath));
				} else if (entry.isFile() && SUPPORTED_EXTENSIONS.includes(path.extname(entry.name).toLowerCase())) {
					files.push(fullPath);
				}
			}
		} catch (error) {
			pino.error(`Error reading directory ${dir}: ${error.message}`);
		}
		return files;
	}

	async processVideoFile(filePath, videoId) {
		const thumbnailDir = PATHS.thumbnailsDir;
		const thumbnailFileName = `${videoId}.png`;
		const thumbnailPublicPath = `/thumbnails/${thumbnailFileName}`;
		const absoluteThumbnailPath = path.join(thumbnailDir, thumbnailFileName);

		try {
			const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath], commandOptions);
			const duration = parseFloat(stdout.trim()) || 0;

			let timestamp = '1';
			if (duration > 10) {
				timestamp = (duration * 0.2).toFixed(2);
			}

			await run('ffmpeg', [
				'-v', 'error',
				'-y',                 // Automatically overwrite destination file
				'-ss', timestamp,     // Seek to timestamp dynamically
				'-i', filePath,       // Input video path
				'-frames:v', '1',     // Grab exactly one frame
				'-update', '1',		  // Expect only one frame, not a sequence
				'-s', '644x360',      // Resize width/height
				'-f', 'image2',       // Force image format writer
				absoluteThumbnailPath,
			], commandOptions);

			return {
				length: Math.round(duration),
				thumbnail_url: thumbnailPublicPath,
			};
		} catch (error) {
			pino.error(`Error natively probing or generating thumbnail for ${filePath}: ${error.message}`);

			return {
				length: 0,
				thumbnail_url: '',
			};
		}
	};

	async runBackgroundScan(allVideoFiles) {
		const addedVideos = [];
		const skippedVideos = [];
		const failedVideos = [];

		try {
			let videoCounter = await VideoDatabase.getMaxLocalVideoId();
			const totalFiles = allVideoFiles.length;

			Socket.io.emit('scan_start', { total: totalFiles });

			let processedCount = 0;

			for (const filePath of allVideoFiles) {
				processedCount++;
				const filename = path.basename(filePath);

				Socket.io.emit('scan_progress', {
					current: processedCount,
					total: totalFiles,
					filename,
				});

				try {
					const existing = await VideoDatabase.tryGet({ file_path: filePath });
					if (existing) {
						let thumbnailMissing = true;

						if (existing.thumbnail_url) {
							const absoluteThumbnailPath = path.join(PATHS.thumbnailsDir, path.basename(existing.thumbnail_url));

							try {
								await fs.access(absoluteThumbnailPath);
								thumbnailMissing = false;
							} catch {
								thumbnailMissing = true;
							}
						}

						if (thumbnailMissing) {
							pino.info(`Thumbnail missing for video ${existing.id} (${filename}). Regenerating`);

							const metadata = await this.processVideoFile(filePath, existing.id);

							if (metadata.thumbnail_url) {
								await VideoDatabase.updateVideo(existing.id, {
									thumbnail_url: metadata.thumbnail_url,
								});
							}
						}

						skippedVideos.push({ path: filePath, reason: 'Already in database' });
						continue;
					}

					videoCounter++;
					const newVideoId = `local-${  videoCounter}`;

					pino.info(`Processing new video: ${filePath} (ID: ${newVideoId})...`);
					const metadata = await this.processVideoFile(filePath, newVideoId);

					const videoData = {
						id: newVideoId,
						title: path.basename(filePath, path.extname(filePath)),
						length: metadata.length,
						thumbnail_url: metadata.thumbnail_url,
						gameId: GameDatabase.getDefaultGameID(),
						source_type: 'local',
						file_path: filePath,
					};

					const createdVideo = await VideoDatabase.createVideo(videoData);
					if (createdVideo) {
						await RandomPlaylistDatabase.addVideos(createdVideo.id);
						addedVideos.push(createdVideo);
					} else {
						failedVideos.push({ path: filePath, reason: 'Database insertion failed' });
					}

				} catch (error) {
					pino.error(`Failed to process file ${filePath}: ${error.message}`);
					failedVideos.push({ path: filePath, reason: error.message });
				}
			}
		} finally {
			isScanning = false;
			// The web interface waits for this, also when the scan broke off
			Socket.io.emit('scan_complete', {
				added: addedVideos.length,
				skipped: skippedVideos.length,
				failed: failedVideos.length,
			});
		}
	}

	async scanVideos(ctx, next) {
		if (isScanning) return super.error(ctx, 'A scan is already running. Wait until it has finished.', 409);
		isScanning = true;

		let started = false;
		try {
			const basePaths = (Config.data.local_media?.base_paths || []).filter(basePath => basePath?.trim());
			if (!basePaths.length) {
				return super.error(ctx, 'No local media folder is set. Add one under Settings > Local Media first.');
			}

			try {
				await Promise.all(['ffmpeg', 'ffprobe'].map(command => run(command, ['-version'], commandOptions)));
			} catch (error) {
				pino.error(`Global ffmpeg validation failed: ${error.message}`);
				return super.error(ctx, 'Missing system dependencies: Please make sure ffmpeg and ffprobe are installed globally and mapped in your environment PATH.');
			}

			await fs.mkdir(PATHS.thumbnailsDir, { recursive: true });

			let allVideoFiles = [];
			for (const basePath of basePaths) {
				allVideoFiles = allVideoFiles.concat(await this.findVideoFiles(basePath));
			}

			started = true;
			this.runBackgroundScan(allVideoFiles).catch(error => pino.error({ err: error }, 'The local video scan broke off'));

			return super.success(ctx, next, {
				message: 'Background scan started',
				totalFilesFound: allVideoFiles.length,
			});
		} finally {
			// From here on the background scan releases it itself
			if (!started) isScanning = false;
		}
	}
}

export default new ScanLocalVideos().middlewares();
