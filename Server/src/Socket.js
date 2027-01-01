import { clearTimeout, setTimeout } from 'node:timers';
import { setTimeout as sleep } from 'node:timers/promises';

import Joi from 'joi';
import { Server } from 'socket.io';

import Config from '#utils/Config.js';
import { isCrossOrigin } from '#utils/CrossOrigin.js';
import Notifier from '#utils/Notifier.js';
import pino from '#utils/Pino.js';
import ScheduleExport from '#utils/ScheduleExport.js';

import VideoDatabase from './db/VideoDatabase.js';
import HistoryQueue from './queue/HistoryQueue.js';
import RandomPlan from './queue/RandomPlan.js';
import VideoQueue from './queue/VideoQueue.js';

// A leading player that is silent for this long (stalled, blocked) hands over to another one that plays
const LEAD_TIMEOUT_MS = 3000;
// A skip waits this long for the next video at most
const MAX_SKIP_DELAY = 15_000;
// Shorter waits need no message on the dashboard
const SKIP_NOTICE_DELAY = 500;

const playbackUpdate = Joi.object({
	time: Joi.number().min(0).required(),
	length: Joi.number().min(0).required(),
	isPlaying: Joi.bool(),
	playId: Joi.string().allow(null),
	isObs: Joi.bool(),
}).required();

const MESSAGES = {
	playback_update: playbackUpdate,
	// A local video stands in for the current one
	fallback_update: playbackUpdate.keys({ id: Joi.string().required() }),
	set_video_time: Joi.number().min(0).required(),
	update_playing_state: Joi.bool().required(),
	update_video_length: Joi.object({
		id: Joi.string().required(),
		length: Joi.number().greater(0).required(),
	}).required(),
	obs_player: Joi.object({
		level: Joi.number().integer().min(0).max(5).required(),
		scenes: Joi.array().items(Joi.string()).required(),
	}).required(),
	obs_stuck: Joi.string().required(),
	// ended: by itself, failed: could not be started again, back: live again after it ended by itself
	obs_stream: Joi.string().valid('ended', 'failed', 'back').required(),
};

// An exception in a socket handler ends the whole process, so handlers only ever see valid messages
function onMessage(socket, event, handler) {
	socket.on(event, data => {
		const { value, error } = MESSAGES[event].validate(data, { convert: false, stripUnknown: true });
		if (error) return pino.warn(`Socket: Ignored an invalid ${event} message: ${error.message}`);

		return handler(value);
	});
}

const PASSWORD_ROOM = 'password';
const isPlayerLink = socket => socket.handshake.auth?.playerKey !== undefined;
// A player link counts only by its key, so deleting it also works while the password is turned off
const isAllowed = socket => (isPlayerLink(socket)
	? Config.isPlayerKey(socket.handshake.auth.playerKey)
	: Config.isAuthorized(socket.handshake.auth?.password));

export default class Socket {
	static {
		this.io = false;

		this.current_video_time = 0;
		this.current_video_length = 0;
		this.playerSockets = new Set();
		// The one player whose position counts; the dashboard and all other players follow it
		this.leader = {};
		// What viewers see, for the stream info. Only stand-in videos have an `id`.
		this.playback = null;
		this.playersLeftAt = 0;
		// Players inside OBS, with the page permission level and the scenes they reported
		this.obsPlayers = new Map();
	}

	static setup(server) {
		this.io = new Server(server, {
			allowRequest: (req, callback) => callback('Requests from other websites are not allowed', !isCrossOrigin(req)),
		});

		this.io.use((socket, next) => {
			if (isAllowed(socket)) return next();

			next(new Error('Unauthorized'));
		});

		// Closing only the connection makes clients reconnect on their own, with the password they have by then
		Config.onChange = () => {
			for (const socket of this.io.sockets.sockets.values()) {
				if (!isAllowed(socket)) socket.conn.close();
			}
			this.broadcastObsState();
			this.io.emit('formats', Config.data.formats);
			ScheduleExport.request();
			this.broadcastPlan();
		};

		this.io.on('connection', socket => {
			socket.emit('formats', Config.data.formats);

			socket.on('player_register', () => {
				this.playerSockets.add(socket.id);
				this.io.emit('player_status', { active: this.playerSockets.size > 0 });
			});

			socket.on('player_unregister', () => this.removePlayer(socket.id));
			socket.on('disconnect', () => this.removePlayer(socket.id));

			socket.on('obs_state', () => socket.emit('obs_state', this.obsState));

			onMessage(socket, 'obs_player', player => {
				this.obsPlayers.set(socket.id, player);
				this.broadcastObsState();
			});

			onMessage(socket, 'obs_stuck', scene => {
				if (Config.data.obs.incident) return;

				pino.warn(`OBS: No video plays any more, switched away from the scene "${scene}"`);
				Config.update('obs', { incident: { scene, since: Date.now() } });
				Notifier.sceneLeft(scene);
			});

			onMessage(socket, 'obs_stream', event => Notifier.streamChanged(event));

			// The players in OBS switch back when they see that the incident is gone
			socket.on('obs_resolve', () => {
				const { incident } = Config.data.obs;
				if (!incident) return;

				Config.update('obs', { incident: null });
				// Nobody needs a message about their own click in the web interface
				if (this.obsPlayers.has(socket.id)) Notifier.sceneRestored(incident.scene);
			});

			onMessage(socket, 'playback_update', msg => {
				if (!this.claimLead(socket.id, msg)) return;

				this.reportPlayback(socket.id, msg);
				this.currentVideoTime = msg.time;
				this.currentVideoLength = msg.length;

				socket.broadcast.emit('update_dashboard', msg);
			});

			onMessage(socket, 'fallback_update', msg => this.reportPlayback(socket.id, msg));

			onMessage(socket, 'update_playing_state', isPlaying => {
				if (this.playback) this.playback.isPlaying = isPlaying;
				socket.broadcast.emit('update_playing_state', isPlaying);
			});

			socket.on('request_video_time', () => {
				socket.emit('request_video_time', {
					progress: this.currentVideoTime,
					length: this.currentVideoLength,
					playerActive: this.playerSockets.size > 0,
				});
			});

			onMessage(socket, 'update_video_length', async data => {
				try {
					const updated = await VideoDatabase.updateVideoLengthIfZero(data.id, data.length);

					if (updated) {
						pino.info(`Socket: Successfully updated length for video ${data.id} to ${data.length}.`);
					}
				} catch (error) {
					pino.error({ err: error }, `Socket: Error updating video length for ID ${data.id}`);
				}
			});

			// A player link only plays. It must not control the other players or see the whole queue.
			if (isPlayerLink(socket)) return;
			socket.join(PASSWORD_ROOM);

			onMessage(socket, 'set_video_time', time => {
				this.currentVideoTime = time;

				socket.broadcast.emit('set_video_time', time);
			});

			socket.on('skip_video', async () => {
				// More clicks while the next video is prepared mean the same skip
				if (this.preparingSkip) return;

				this.preparingSkip = true;
				const notice = setTimeout(() => this.io.emit('skip_preparing', true), SKIP_NOTICE_DELAY);
				await Promise.race([VideoQueue.prepareNextVideo(), sleep(MAX_SKIP_DELAY, undefined, { ref: false })])
					.catch(error => pino.error({ err: error }, 'Socket: Error preparing the next video'));
				this.preparingSkip = false;
				clearTimeout(notice);
				this.io.emit('skip_preparing', false);

				this.resetCurrentVideoTime();

				socket.broadcast.emit('skip_video');
			});

			socket.on('refresh_video', () => {
				socket.broadcast.emit('refresh_video');
			});
		});
	}

	static removePlayer(id) {
		if (this.leader.id === id) this.leader = {};
		if (this.playerSockets.delete(id)) {
			if (!this.playerSockets.size) this.playersLeftAt = Date.now();
			this.io.emit('player_status', { active: this.playerSockets.size > 0 });
		}
		if (this.obsPlayers.delete(id)) this.broadcastObsState();
	}

	static get obsState() {
		const [player = null] = [...this.obsPlayers.values()].sort((a, b) => b.level - a.level);
		return { ...Config.data.obs, player };
	}

	// Runs on every config change, most of which have nothing to do with OBS
	static broadcastObsState() {
		const state = JSON.stringify(this.obsState);
		if (!this.io || state === this.sentObsState) return;

		this.sentObsState = state;
		this.io.emit('obs_state', this.obsState);
	}

	// OBS takes the lead from browser windows: it is what viewers see, so it should never have to jump
	static claimLead(id, { playId, isObs }) {
		if (playId && playId !== VideoQueue.getCurrentVideo().play_id) return false;

		const leader = this.leader;
		const isTaken = leader.id && leader.id !== id
			&& leader.playId === playId
			&& Date.now() - leader.seenAt < LEAD_TIMEOUT_MS;
		if (isTaken && !(isObs && !leader.isObs)) return false;

		this.leader = { id, playId, isObs, seenAt: Date.now() };
		return true;
	}

	// Two players can show different stand-in videos, or only one of them shows one. Then the first one counts, or the one in OBS.
	static reportPlayback(socketId, msg) {
		const playId = msg.playId ?? undefined;
		if (playId !== VideoQueue.getCurrentVideo().play_id) return;

		const last = this.playback;
		const isTaken = last && last.socketId !== socketId
			&& (last.id || msg.id)
			&& last.playId === playId
			&& Date.now() - last.seenAt < LEAD_TIMEOUT_MS;
		if (isTaken && !(msg.isObs && !last.isObs)) return;

		const isSameVideo = last && last.playId === playId && last.id === msg.id;
		this.playback = { ...msg, playId, socketId, seenAt: Date.now(), startedAt: isSameVideo ? last.startedAt : Date.now() };
	}

	static get currentVideoTime() {
		return this.current_video_time;
	}

	static set currentVideoTime(time) {
		this.current_video_time = time;
	}

	static get currentVideoLength() {
		return this.current_video_length;
	}

	static set currentVideoLength(length) {
		this.current_video_length = length;
	}

	static resetCurrentVideoTime() {
		this.current_video_time = 0;
		this.current_video_length = 0;
	}

	static broadcastQueueHistoryUpdate() {
		ScheduleExport.request();
		if (!this.io) return;

		this.io.to(PASSWORD_ROOM).emit('queue_history_update', {
			queue: VideoQueue.getData(),
			history: HistoryQueue.getData(),
		});
	}

	static async broadcastPlan() {
		if (!this.io) return;

		try {
			const request = this.planRequest = Symbol('plan');
			const plan = await RandomPlan.getPreview();
			const content = JSON.stringify(plan);
			// A later call has newer data
			if (!this.io || request !== this.planRequest || content === this.sentPlan) return;

			this.sentPlan = content;
			this.io.to(PASSWORD_ROOM).emit('plan_update', plan);
		} catch (error) {
			pino.error({ err: error }, 'Socket: Could not send the planned videos');
		}
	}

	static async close() {
		Config.onChange = undefined;
		if (this.io) {
			await this.io.close();
			this.io = false;
		}
		this.playerSockets.clear();
		this.obsPlayers.clear();
		this.sentObsState = undefined;
		this.sentPlan = undefined;
		this.leader = {};
		this.playback = null;
		this.playersLeftAt = 0;
		this.resetCurrentVideoTime();
	}
}
