import { clearTimeout, setTimeout } from 'node:timers';
import { setTimeout as sleep } from 'node:timers/promises';

import Joi from 'joi';
import { Server } from 'socket.io';

import Config from '#utils/Config.js';
import { isCrossOrigin } from '#utils/CrossOrigin.js';
import pino from '#utils/Pino.js';

import VideoDatabase from './db/VideoDatabase.js';
import HistoryQueue from './queue/HistoryQueue.js';
import VideoQueue from './queue/VideoQueue.js';

// A leading player that is silent for this long (stalled, blocked) hands over to another one that plays
const LEAD_TIMEOUT_MS = 3000;
// A skip waits this long for the next video at most
const MAX_SKIP_DELAY = 15_000;
// Shorter waits need no message on the dashboard
const SKIP_NOTICE_DELAY = 500;

const MESSAGES = {
	playback_update: Joi.object({
		time: Joi.number().min(0).required(),
		length: Joi.number().min(0).required(),
		isPlaying: Joi.bool(),
		playId: Joi.string().allow(null),
		isObs: Joi.bool(),
	}).required(),
	set_video_time: Joi.number().min(0).required(),
	update_playing_state: Joi.bool().required(),
	update_video_length: Joi.object({
		id: Joi.string().required(),
		length: Joi.number().greater(0).required(),
	}).required(),
};

// An exception in a socket handler ends the whole process, so handlers only ever see valid messages
function onMessage(socket, event, handler) {
	socket.on(event, data => {
		const { value, error } = MESSAGES[event].validate(data, { convert: false, stripUnknown: true });
		if (error) return pino.warn(`Socket: Ignored an invalid ${event} message: ${error.message}`);

		return handler(value);
	});
}

export default class Socket {
	static {
		this.io = false;

		this.current_video_time = 0;
		this.current_video_length = 0;
		this.playerSockets = new Set();
		// The one player whose position counts; the dashboard and all other players follow it
		this.leader = {};
	}

	static setup(server) {
		this.io = new Server(server, {
			allowRequest: (req, callback) => callback('Requests from other websites are not allowed', !isCrossOrigin(req)),
		});

		this.io.use((socket, next) => {
			if (Config.isAuthorized(socket.handshake.auth?.password)) return next();

			next(new Error('Unauthorized'));
		});

		// Closing only the connection makes clients reconnect on their own, with the password they have by then
		Config.onChange = () => {
			for (const socket of this.io.sockets.sockets.values()) {
				if (!Config.isAuthorized(socket.handshake.auth?.password)) socket.conn.close();
			}
		};

		this.io.on('connection', socket => {
			socket.on('player_register', () => {
				this.playerSockets.add(socket.id);
				this.io.emit('player_status', { active: this.playerSockets.size > 0 });
			});

			socket.on('player_unregister', () => {
				if (this.leader.id === socket.id) this.leader = {};
				if (this.playerSockets.delete(socket.id)) {
					this.io.emit('player_status', { active: this.playerSockets.size > 0 });
				}
			});

			socket.on('disconnect', () => {
				if (this.leader.id === socket.id) this.leader = {};
				if (this.playerSockets.delete(socket.id)) {
					this.io.emit('player_status', { active: this.playerSockets.size > 0 });
				}
			});

			onMessage(socket, 'playback_update', msg => {
				if (!this.claimLead(socket.id, msg)) return;

				this.currentVideoTime = msg.time;
				this.currentVideoLength = msg.length;

				socket.broadcast.emit('update_dashboard', msg);
			});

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

			onMessage(socket, 'update_playing_state', isPlaying => {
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
		});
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
		if (!this.io) return;

		this.io.emit('queue_history_update', {
			queue: VideoQueue.getData(),
			history: HistoryQueue.getData(),
		});
	}

	static async close() {
		Config.onChange = undefined;
		if (this.io) {
			await this.io.close();
			this.io = false;
		}
		this.playerSockets.clear();
		this.leader = {};
		this.resetCurrentVideoTime();
	}
}
