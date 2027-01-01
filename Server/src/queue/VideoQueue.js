import { randomUUID } from 'node:crypto';

import PlaylistDatabase from '#db/PlaylistDatabase.js';
import RandomPlaylistDatabase from '#db/RandomPlaylistDatabase.js';
import VideoDatabase from '#db/VideoDatabase.js';
import Config from '#utils/Config.js';
import { PATHS } from '#utils/Paths.js';
import pino from '#utils/Pino.js';
import Twitch from '#utils/Twitch.js';
import YouTube from '#utils/YouTube.js';
import { hasCookies } from '#utils/ytdl/Cookies.js';
import DownloadManager from '#utils/ytdl/DownloadManager.js';
import ytdl from '#utils/ytdl/index.js';
import PlaybackHealth, { BOT_CHECK_PATTERN } from '#utils/ytdl/PlaybackHealth.js';

import { formatVideos } from '../api/queue/AddRandomPlaylistToQueue.js';
import Socket from '../Socket.js';
import AbstractQueue from './AbstractQueue.js';
import HistoryQueue from './HistoryQueue.js';
import RandomPlan from './RandomPlan.js';

class VideoQueue extends AbstractQueue {
	advancing = null;
	// Off the queue and not playing yet, while it is being checked
	candidate = null;
	// Promise of what plays once the queue is empty: { video, playlistId }. Chosen ahead, so it can be prepared.
	upNext = null;
	// Per service: the newest update that is still waiting, and whether one is being sent
	waitingUpdates = new Map();
	sendingUpdates = new Set();

	constructor() {
		super(PATHS.queue);
	}

	getDefaultData() {
		return {
			current_video: {},
			items: [],
		};
	}

	async load(path) {
		await super.load(path);
		if (!this.db.data.current_video?.id) this.db.data.current_video = {};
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

		await Promise.all(Object.entries(updates).map(([service, update]) => this.sendNewestUpdate(service, update)));
	}

	// One at a time and only the newest one waiting, so a slow older update cannot overwrite a newer title
	async sendNewestUpdate(service, update) {
		this.waitingUpdates.set(service, update);
		if (this.sendingUpdates.has(service)) return;

		this.sendingUpdates.add(service);
		while (this.waitingUpdates.has(service)) {
			const send = this.waitingUpdates.get(service);
			this.waitingUpdates.delete(service);

			try {
				await send();
			} catch (error) {
				pino.error({ err: error }, `Error in VideoQueue.updateChannelInformation (${service})`);
			}
		}
		this.sendingUpdates.delete(service);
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

		await this.save();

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

		this.advancing ??= this.advanceToNextVideo().finally(() => {
			this.advancing = null;
			this.candidate = null;
		});

		return this.advancing;
	}

	async advanceToNextVideo() {
		const nextVideo = await this.findNextVideo();
		if (!nextVideo) return false;

		await this.updateCurrentVideo(nextVideo);

		// Also deletes the previous video's download, unless it plays again or is coming up
		this.prefetchUpcomingVideos();

		if (Socket.io) Socket.io.emit('next_video');

		return this.getCurrentVideo();
	}

	// Checks every candidate at most once, so a search among unplayable videos always ends
	async findNextVideo() {
		const rejected = new Set();
		const isPlayable = async video => {
			if (rejected.has(video.id)) return false;
			if (await this.isVideoValid(video)) return true;

			rejected.add(video.id);
			return false;
		};

		let nextVideo = false;

		while (!nextVideo && this.hasItems()) {
			this.candidate = this.getFirst();
			const video = await this.getAndAdvance();
			if (await isPlayable(video)) nextVideo = video;
			else pino.warn(`advanceQueue: Dropped unplayable video ${video.id} from the queue`);
		}

		if (!nextVideo) {
			try {
				const upNext = await this.upNext;
				if (upNext?.video) this.candidate = upNext.video;
				this.upNext = null;

				nextVideo = await this.findPlannedVideo(isPlayable);
				if (!nextVideo) {
					const { video, rest } = await this.findFallback(isPlayable, upNext);
					if (rest?.length) await super.add(rest);
					nextVideo = video;
				}
			} catch (error) {
				pino.error({ err: error }, 'advanceQueue: The random playlist fallback failed');
			}
		}

		if (!nextVideo) pino.warn(`advanceQueue: No next video found (${rejected.size} unplayable)`);

		return nextVideo || false;
	}

	async findPlannedVideo(isPlayable) {
		if (!RandomPlan.mode) return false;

		// The library may have changed since the last update
		await RandomPlan.update(0, this.getCurrentVideo().id);
		while (RandomPlan.hasItems()) {
			const { id } = await RandomPlan.getAndAdvance();
			const video = await VideoDatabase.getVideo(id);
			if (!video) continue;

			this.candidate = video;
			if (await isPlayable(video)) return video;
			pino.warn(`advanceQueue: Skipped the unplayable planned video ${id}`);
		}
		return false;
	}

	// upNext is the earlier choice. It only counts while the settings and playlists still allow it.
	async findFallback(isPlayable, upNext) {
		if (Config.useEntireRandomPlaylist) return this.findPlaylist(isPlayable, upNext?.playlistId);
		if (!Config.useRandomPlaylist) return {};

		if (upNext?.video && !upNext.playlistId && await RandomPlaylistDatabase.exists({ videoId: upNext.video.id })) {
			const video = await VideoDatabase.getVideo(upNext.video.id);
			if (video && await isPlayable(video)) return { video };
		}

		return { video: await this.findRandomVideo(isPlayable) };
	}

	async getUpcomingVideos() {
		if (!this.hasItems() && RandomPlan.mode) {
			if (!RandomPlan.hasItems()) await RandomPlan.update(0, this.getCurrentVideo().id);
			const video = await VideoDatabase.getVideo(RandomPlan.getFirst().id);
			if (!this.hasItems()) return video ? [video] : [];
		} else if (!this.hasItems()) {
			this.upNext ??= this.findFallback(video => this.isVideoValid(video)).catch(error => {
				pino.warn(`[VideoQueue] Could not choose the next random video: ${error.message}`);
				return {};
			});

			const choice = this.upNext;
			const { video } = await choice;
			// Nothing found yet, so look again next time
			if (!video && this.upNext === choice) this.upNext = null;
			if (video && !this.hasItems()) return [video];
		}

		return this.db.data.items.slice(0, Config.prefetchQueueAmount || 1);
	}

	// For a skip: the current video goes on until the next one can start at once
	async prepareNextVideo() {
		const [video] = await this.getUpcomingVideos();
		if (!video || video.source_type === 'local' || DownloadManager.isDownloaded(video.id)) return;

		await ytdl.warmVideo(video.id, Config.maxVideoQuality || 1080)
			.catch(error => pino.warn(`[VideoQueue] Could not prepare ${video.id}: ${error.message}`));
	}

	async findRandomVideo(isPlayable) {
		const firstPick = await this.getRandomVideo();
		if (!firstPick || await isPlayable(firstPick)) return firstPick;

		for (const id of await RandomPlaylistDatabase.getShuffledIDs()) {
			const video = await VideoDatabase.getVideo(id);
			if (video && await isPlayable(video)) return video;
		}

		return false;
	}

	async prefetchUpcomingVideos() {
		const quality = Config.maxVideoQuality || 1080;

		const upcomingVideos = await this.getUpcomingVideos();
		const currentVideo = this.getCurrentVideo();
		const youtubeIds = [currentVideo, ...upcomingVideos]
			.filter(video => video?.id && video.source_type !== 'local')
			.map(video => video.id);

		DownloadManager.cleanStaleCache(this.candidate ? [...youtubeIds, this.candidate.id] : youtubeIds);

		// Warms isVideoValid's lookup, which otherwise runs while the player waits for the next video
		for (const video of upcomingVideos) {
			if (video?.id && video.source_type !== 'local') {await ytdl.getVideoInfo(video.id).catch(error => pino.warn(`[VideoQueue] Could not look up ${video.id}: ${error.message}`));}
		}

		if (Config.youtubePlaybackMode !== 'download') {
			for (const id of youtubeIds) {
				try {
					// The current video is already loading in the player; only upcoming ones need their first segments.
					// Those of later ones would push the next one out of the small cache.
					if (id === currentVideo?.id || youtubeIds.indexOf(id) > 2) await ytdl.getDashMPD(id, quality);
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

	async add(elements) {
		await super.add(elements);

		if (!this.hasCurrentVideo()) {
			// A search that is already running may have looked at the queue before these videos were in it
			await this.advancing;
			if (!this.hasCurrentVideo() && this.hasItems()) await this.advanceQueue();
		}

		this.prefetchUpcomingVideos();

		return this.db.data;
	}

	async remove(index) {
		const result = await super.remove(index);
		this.prefetchUpcomingVideos();
		return result;
	}

	// Every copy in the queue. The video that is playing goes on.
	async removeVideo(id) {
		await super.removeVideo(id);
		if (RandomPlan.mode) {
			// Left from before the plan was turned on
			this.upNext = null;
			await RandomPlan.removeVideo(id);
			this.onQueueChange();
		} else {
			// A search that is still running may find it too, so that one starts over as well
			const upNext = await Promise.race([this.upNext, { video: { id } }]);
			if (upNext?.video?.id === id) this.upNext = null;
		}
		this.prefetchUpcomingVideos();
	}

	async move(index, newIndex) {
		const result = await super.move(index, newIndex);
		this.prefetchUpcomingVideos();
		return result;
	}

	async clear() {
		const result = await super.clear();
		this.prefetchUpcomingVideos();
		return result;
	}

	async isVideoValid(video) {
		if (!video || !video.id) {
			pino.warn('isVideoValid: Received invalid video object (missing id).');
			return false;
		}

		if (video.source_type === 'local') {
			return true;
		}

		try {
			const info = await ytdl.getVideoInfo(video.id);
			await VideoDatabase.fillYouTubeDetails(video.id, info?.videoDetails ?? {})
				.catch(error => pino.warn(`isVideoValid: Could not save the date of ${video.id}: ${error.message}`));

			return !info?.videoDetails?.age_restricted;
		} catch (error) {
			// A failed lookup says nothing about the video itself. Treating it as invalid made
			// advanceQueue drop every video in a row whenever youtubei.js broke or YouTube bot-checked us.
			pino.error({ err: error }, `isVideoValid: ytdl check failed for video ID ${video.id}, letting the player try it`);
			if (BOT_CHECK_PATTERN.test(error.message)) PlaybackHealth.recordBotCheck(hasCookies());
			else PlaybackHealth.recordFailure(`Video lookup failed: ${error.message}`);
			return true;
		}
	}

	// A random playlist from its first playable video on; `rest` is what to queue behind it
	async findPlaylist(isPlayable, firstId) {
		const ids = await PlaylistDatabase.getShuffledIDs();

		for (const id of ids.toSorted((a, b) => (b === firstId) - (a === firstId))) {
			const videos = formatVideos(await PlaylistDatabase.getPlaylistWithVideosAndGames(id));

			for (const [index, video] of videos.entries()) {
				if (!await isPlayable(video)) continue;

				return { playlistId: id, video, rest: videos.slice(index + 1) };
			}
		}

		return {};
	}
}

export default new VideoQueue();
