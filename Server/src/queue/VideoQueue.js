import { randomUUID } from 'node:crypto';

import RandomPlaylistDatabase from '#db/RandomPlaylistDatabase.js';
import Config from '#utils/Config.js';
import { PATHS } from '#utils/Paths.js';
import pino from '#utils/Pino.js';
import Twitch from '#utils/Twitch.js';
import YouTube from '#utils/YouTube.js';
import { hasCookies } from '#utils/ytdl/Cookies.js';
import DownloadManager from '#utils/ytdl/DownloadManager.js';
import ytdl from '#utils/ytdl/index.js';
import PlaybackHealth, { BOT_CHECK_PATTERN } from '#utils/ytdl/PlaybackHealth.js';

import { fetchPlaylist, formatVideos } from '../api/queue/AddRandomPlaylistToQueue.js';
import Socket from '../Socket.js';
import AbstractQueue from './AbstractQueue.js';
import HistoryQueue from './HistoryQueue.js';

class VideoQueue extends AbstractQueue {
	advancing = null;

	constructor() {
		super(PATHS.queue);
	}

	getDefaultData() {
		return {
			current_video: {},
			items: [],
		};
	}

	onQueueChange() {
		Socket.broadcastQueueHistoryUpdate();
	}

	// Each service on its own, so one failing (expired login, used-up quota) does not stop the other
	async updateChannelInformation(video) {
		const updates = {
			Twitch: () => Twitch.updateChannelInformation({
				title: video.title,
				game_id: video.game?.id || video.gameId,
			}),
			YouTube: () => YouTube.updateTitle(video.title),
		};

		await Promise.all(Object.entries(updates).map(async ([service, update]) => {
			try {
				await update();
			} catch (error) {
				pino.error({ err: error }, `Error in VideoQueue.updateChannelInformation (${service})`);
			}
		}));
	}

	getCurrentVideo() {
		return this.db.data.current_video;
	}

	hasCurrentVideo() {
		return !!this.getCurrentVideo().id;
	}

	async updateCurrentVideo(video) {
		// The video id cannot tell two plays apart: the random playlist may pick the same video twice in a row
		this.db.data.current_video = { ...video, play_id: randomUUID() };

		await this.db.write();

		await HistoryQueue.addFirst(video);

		// Not awaited: title updates take up to a few seconds and the player waits for this response
		this.updateChannelInformation(video);
	}

	async getRandomVideo(amount = 1) {
		return RandomPlaylistDatabase.getRandomVideo(amount);
	}

	// Every open player asks for the next video, so only the first request per play may advance.
	// playId is the play the caller is leaving; without one the queue always advances.
	async advanceQueue(playId) {
		const currentVideo = this.getCurrentVideo();
		if (playId && currentVideo.id && playId !== currentVideo.play_id) return currentVideo;

		this.advancing ??= this.advanceToNextVideo().finally(() => { this.advancing = null; });

		return this.advancing;
	}

	async advanceToNextVideo() {
		const oldVideo = this.getCurrentVideo();
		const oldVideoId = oldVideo?.id;
		const oldSourceType = oldVideo?.source_type;

		let nextVideo = await super.getAndAdvance();

		if (!nextVideo) {
			pino.info('advanceQueue: Main queue empty, attempting fallback...');
			if (Config.useEntireRandomPlaylist) {
				try {
					await this.addEntireRandomPlaylistToQueue();
					nextVideo = await super.getAndAdvance();
				} catch (error) {
					pino.error({ err: error }, 'advanceQueue: Failed to add/get video from entire random playlist fallback.');
					return false;
				}
			} else if (Config.useRandomPlaylist) {
				pino.info('advanceQueue: Trying to get single random video...');
				const randomVideo = await this.getRandomVideo();
				if (randomVideo) {
					pino.info(`advanceQueue: Got random video: ${randomVideo.id}`);
					nextVideo = randomVideo;
				} else {
					pino.warn('advanceQueue: Random playlist fallback failed (no video returned).');
				}
			} else {
				pino.warn('advanceQueue: No configuration for random playlist or video fallback');
				return false;
			}
		}

		if (!nextVideo) {
			pino.warn('advanceQueue: No next video found after fallbacks.');
			return false;
		}

		pino.info(`advanceQueue: Validating video ID ${nextVideo.id} (Type: ${nextVideo.source_type || 'unknown'})...`);
		if (!(await this.isVideoValid(nextVideo))) {
			pino.warn(`advanceQueue: Video ${nextVideo.id} is not valid, advancing queue again recursively.`);
			return this.advanceToNextVideo();
		}

		await this.updateCurrentVideo(nextVideo);

		// Trigger background clean up for the previous video if it was a YouTube stream
		if (oldVideoId && oldSourceType !== 'local') {
			DownloadManager.deleteDownloadedVideo(oldVideoId);
		}

		this.prefetchUpcomingVideos();

		if (Socket.io) Socket.io.emit('next_video');

		return this.getCurrentVideo();
	}

	async prefetchUpcomingVideos() {
		const prefetchAmount = Config.prefetchQueueAmount || 1;
		const quality = Config.maxVideoQuality || 1080;

		const currentVideo = this.getCurrentVideo();
		const upcomingVideos = this.db.data.items.slice(0, prefetchAmount);
		const youtubeIds = [currentVideo, ...upcomingVideos]
			.filter(video => video?.id && video.source_type !== 'local')
			.map(video => video.id);

		DownloadManager.cleanStaleCache(youtubeIds);

		// Warms isVideoValid's lookup, which otherwise runs while the player waits for the next video
		for (const video of upcomingVideos) {
			if (video?.id && video.source_type !== 'local') {await ytdl.getVideoInfo(video.id).catch(error => pino.warn(`[VideoQueue] Could not look up ${video.id}: ${error.message}`));}
		}

		if (Config.youtubePlaybackMode !== 'download') {
			for (const id of youtubeIds) {
				try {
					// The current video is already loading in the player; only upcoming ones need their first segments
					if (id === currentVideo?.id) await ytdl.getDashMPD(id, quality);
					else await ytdl.warmVideo(id, quality);
				} catch (error) {
					pino.warn(`[VideoQueue] Could not prepare DASH stream for ${id}: ${error.message}`);
				}
			}
			return;
		}

		for (const id of youtubeIds) {
			if (!DownloadManager.isDownloaded(id) && !DownloadManager.activeDownloads.has(id)) {
				pino.info(`[VideoQueue] Downloading ahead: ${id}`);
				await DownloadManager.downloadVideo(id, quality);
			}
		}
	}

	async add(elements, skipUpdate = false) {
		const wasEmpty = !this.hasItems();

		await super.add(elements);

		if (!this.hasCurrentVideo() && wasEmpty && !skipUpdate) {
			const currentVideo = await this.getAndAdvance();
			await this.updateCurrentVideo(currentVideo);
		}

		this.prefetchUpcomingVideos();

		return this.db.data;
	}

	async isVideoValid(video) {
		if (!video || !video.id) {
			pino.warn('isVideoValid: Received invalid video object (missing id).');
			return false;
		}

		if (video.source_type === 'local') {
			pino.info(`isVideoValid: Skipping YouTube check for local video ID ${video.id}`);
			return true;
		}

		try {
			pino.info(`isVideoValid: Performing YouTube check for video ID ${video.id}`);
			const info = await ytdl.getVideoInfo(video.id);

			if (info?.videoDetails?.age_restricted) {
				pino.warn(`isVideoValid: YouTube video ${video.id} is age restricted.`);
				return false;
			}

			return true;
		} catch (error) {
			// A failed lookup says nothing about the video itself. Treating it as invalid made
			// advanceQueue drop every video in a row whenever youtubei.js broke or YouTube bot-checked us.
			pino.error({ err: error }, `isVideoValid: ytdl check failed for video ID ${video.id}, letting the player try it`);
			if (BOT_CHECK_PATTERN.test(error.message)) PlaybackHealth.recordBotCheck(hasCookies());
			else PlaybackHealth.recordFailure(`Video lookup failed: ${error.message}`);
			return true;
		}
	}

	async addEntireRandomPlaylistToQueue() {
		try {
			const playlist = await fetchPlaylist({ use_entire_random_playlist: true });
			await this.add(formatVideos(playlist));
		} catch (error) {
			pino.error({ error }, 'Failed to add entire random playlist to the queue');
			throw new Error('Failed to add entire random playlist', { cause: error });
		}
	}
}

export default new VideoQueue();
