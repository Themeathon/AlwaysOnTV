import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
	const listeners = new Map();
	const answer = (fn, args) => {
		const response = Promise.resolve().then(() => fn(...args));
		response.json = () => response.then(({ json }) => json());
		return response;
	};
	return {
		listeners,
		dashPlayers: [],
		queue: vi.fn(),
		get: vi.fn(),
		asyncEmit: vi.fn(),
		answer,
		obsControl: { showFallbackScene: vi.fn(), videoEnded: vi.fn(), videosPlay: vi.fn(), stop: vi.fn() },
		obsCallbacks: null,
		socket: {
			emit: vi.fn(),
			on: (event, handler) => listeners.set(event, handler),
			off: event => listeners.delete(event),
		},
	};
});

vi.mock('@/ky', () => ({
	API_URL: '/',
	queue: (...args) => mocks.answer(mocks.queue, args),
	default: { get: (...args) => mocks.answer(mocks.get, args) },
}));
vi.mock('@/socket', () => ({ socket: mocks.socket, asyncEmit: mocks.asyncEmit }));
vi.mock('@/obs', () => ({ controlObs: callbacks => { mocks.obsCallbacks = callbacks; return mocks.obsControl; } }));
vi.mock('@/event-bus', () => ({ default: { $emit: vi.fn() } }));
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('dashjs', () => {
	const MediaPlayer = () => ({
		create() {
			const handlers = {};
			const player = {
				alive: true,
				on: (event, handler) => { handlers[event] = handler; },
				fire: (event, payload) => handlers[event]?.(payload),
				initialize: vi.fn((video, url) => { player.url = url; }),
				seek: vi.fn(),
				reset: vi.fn(() => { player.alive = false; }),
			};
			mocks.dashPlayers.push(player);
			return player;
		},
	});
	MediaPlayer.events = { STREAM_INITIALIZED: 'initialized', PLAYBACK_NOT_ALLOWED: 'notAllowed', ERROR: 'error' };
	return { MediaPlayer };
});

import emitter from '@/event-bus';
import VideoPlayer from '@/views/VideoPlayer.vue';

const reply = data => ({ status: 200, json: async () => data });
const play = n => ({ id: `video-${n}`, play_id: `play-${n}`, source_type: 'youtube', video_quality: 720 });
const local = n => ({ id: `local-${n}`, play_id: `play-${n}`, source_type: 'local', stream_url: `/stream/${n}` });
const deferred = () => {
	const result = {};
	result.promise = new Promise((resolve, reject) => { Object.assign(result, { resolve, reject }); });
	return result;
};

// Behaves like the server: advances once per play, and always when no play is named
const server = {
	videos: [], index: 0, health: null, fallback: null,
	current: () => server.videos[server.index],
	advance(playId) {
		if (!playId || playId === server.current().play_id) server.index++;
		return server.current();
	},
};
const nextRequests = () => mocks.queue.mock.calls.filter(([route]) => route === 'next').map(([, { json }]) => json.playId);
const requests = route => mocks.queue.mock.calls.filter(call => call[0] === route).length;
const alive = () => mocks.dashPlayers.filter(player => player.alive);
const trigger = (event, payload) => mocks.listeners.get(event)(payload);

let wrapper;
const mountPlayer = async () => {
	wrapper = mount(VideoPlayer, { global: { stubs: { VSnackbar: true, VBtn: true } } });
	await flushPromises();
	return wrapper.find('video').element;
};

beforeEach(() => {
	vi.useFakeTimers();
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
	vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
	vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});

	mocks.listeners.clear();
	mocks.dashPlayers.length = 0;
	for (const mock of Object.values(mocks.obsControl)) mock.mockReset();
	mocks.socket.emit.mockReset();
	mocks.asyncEmit.mockReset().mockResolvedValue({ progress: 0 });
	Object.assign(server, { videos: [1, 2, 3, 4].map(play), index: 0, health: { playback: { state: 'ok' } }, fallback: local(9) });
	mocks.queue.mockReset().mockImplementation((route, options) => {
		if (route === 'current') return reply(server.current());
		if (route === 'next') return reply(server.advance(options.json.playId));
		return reply(server.fallback);
	});
	mocks.get.mockReset().mockImplementation((route, options) => reply(
		route === 'youtube/health' ? server.health : { type: 'dash', path: `mpd/${options.searchParams.videoId}` },
	));
});

afterEach(() => {
	wrapper?.unmount();
	wrapper = undefined;
	vi.restoreAllMocks();
	vi.useRealTimers();
});

describe('VideoPlayer.vue', () => {
	describe('retrying after an error', () => {
		it('skips the failed play after five seconds, once', async () => {
			await mountPlayer();
			alive()[0].fire('error', new Error('broken'));
			await flushPromises();
			expect(nextRequests()).toEqual([]);

			await vi.advanceTimersByTimeAsync(5000);
			expect(nextRequests()).toEqual(['play-1']);
			await vi.advanceTimersByTimeAsync(60_000);
			expect(nextRequests()).toEqual(['play-1']);
			expect(alive().map(({ url }) => url)).toEqual(['/api/mpd/video-2']);
		});

		it('keeps the video when the server is down', async () => {
			await mountPlayer();
			mocks.get.mockImplementationOnce(() => { throw new Error('offline'); });
			alive()[0].fire('error', new Error('offline'));
			await vi.advanceTimersByTimeAsync(5000);
			expect(nextRequests()).toEqual([]);
			expect(alive().map(({ url }) => url)).toEqual(['/api/mpd/video-1']);
		});

		it('advances only once when someone skips before the retry', async () => {
			await mountPlayer();
			alive()[0].fire('error', new Error('broken'));
			await flushPromises();
			await vi.advanceTimersByTimeAsync(2000);

			trigger('skip_video');
			await vi.advanceTimersByTimeAsync(60_000);

			expect(nextRequests()).toEqual(['play-1']);
			expect(server.index).toBe(1);
			expect(alive().map(({ url }) => url)).toEqual(['/api/mpd/video-2']);
		});

		it('does not retry after a refresh or after following another player', async () => {
			await mountPlayer();
			alive()[0].fire('error', new Error('broken'));
			await flushPromises();
			trigger('refresh_video');
			await vi.advanceTimersByTimeAsync(10_000);
			expect(nextRequests()).toEqual([]);

			alive()[0].fire('error', new Error('broken'));
			await flushPromises();
			server.index = 1;
			trigger('update_dashboard', { time: 3, playId: 'play-2' });
			await vi.advanceTimersByTimeAsync(10_000);
			expect(nextRequests()).toEqual([]);
			expect(server.index).toBe(1);
		});

		it.each([
			['a playback error', async () => { alive()[0].fire('error', new Error('broken')); }],
			['a failed request', async () => {
				mocks.queue.mockImplementation(() => { throw new Error('offline'); });
				trigger('refresh_video');
			}],
			['a bot check', async () => {
				server.health = { playback: { state: 'bot_check' } };
				alive()[0].fire('error', new Error('broken'));
			}],
		])('stops when the player closes after %s', async (name, fail) => {
			await mountPlayer();
			await fail();
			await flushPromises();
			wrapper.unmount();
			mocks.queue.mockClear();

			await vi.advanceTimersByTimeAsync(120_000);
			expect(mocks.queue).not.toHaveBeenCalled();
			expect(vi.getTimerCount()).toBe(0);
		});
	});

	describe('closing the player while something is loading', () => {
		it('starts nothing when the resume time arrives too late', async () => {
			const time = deferred();
			mocks.asyncEmit.mockReturnValue(time.promise);
			await mountPlayer();
			wrapper.unmount();
			time.resolve({ progress: 5 });
			await flushPromises();
			expect(mocks.queue).not.toHaveBeenCalled();
			expect(vi.getTimerCount()).toBe(0);
		});

		it('starts no freeze check when the first video arrives too late', async () => {
			const current = deferred();
			mocks.queue.mockReturnValue(current.promise);
			await mountPlayer();
			wrapper.unmount();
			current.resolve(reply(play(1)));
			await flushPromises();
			expect(mocks.get).not.toHaveBeenCalled();
			expect(vi.getTimerCount()).toBe(0);
		});

		it('schedules nothing when the health check answers too late', async () => {
			const health = deferred();
			await mountPlayer();
			mocks.get.mockReturnValue(health.promise);
			alive()[0].fire('error', new Error('broken'));
			await flushPromises();
			wrapper.unmount();
			health.resolve(reply({ playback: { state: 'ok' } }));
			await flushPromises();
			expect(vi.getTimerCount()).toBe(0);
		});
	});

	describe('overlapping loads', () => {
		it('ignores an old answer that arrives after a newer one', async () => {
			await mountPlayer();
			const old = deferred();
			mocks.queue.mockReturnValueOnce(old.promise);
			trigger('refresh_video');
			await flushPromises();
			trigger('skip_video');
			await flushPromises();

			old.resolve(reply(play(1)));
			await flushPromises();
			expect(alive().map(({ url }) => url)).toEqual(['/api/mpd/video-2']);

			// The old answer must not bring its playId back either
			trigger('skip_video');
			await flushPromises();
			expect(nextRequests()).toEqual(['play-1', 'play-2']);
			expect(server.index).toBe(2);
		});

		it('creates one dash.js player when two sources arrive out of order', async () => {
			const sources = [deferred(), deferred()];
			let count = 0;
			mocks.get.mockImplementation(() => sources[count++].promise);
			await mountPlayer();
			trigger('skip_video');
			await flushPromises();

			sources[1].resolve(reply({ type: 'dash', path: 'mpd/video-2' }));
			await flushPromises();
			sources[0].resolve(reply({ type: 'dash', path: 'mpd/video-1' }));
			await flushPromises();

			expect(mocks.dashPlayers.map(({ url }) => url)).toEqual(['/api/mpd/video-2']);
		});

		it('ignores late errors of a dash.js player that was replaced', async () => {
			await mountPlayer();
			const [old] = alive();
			trigger('skip_video');
			await flushPromises();
			old.fire('error', new Error('aborted'));
			await vi.advanceTimersByTimeAsync(60_000);

			expect(mocks.get).not.toHaveBeenCalledWith('youtube/health');
			expect(nextRequests()).toEqual(['play-1']);
			expect(alive()).toHaveLength(1);
		});

		it('does not start a fallback video when someone skips during the health check', async () => {
			await mountPlayer();
			const health = deferred();
			mocks.get.mockReturnValueOnce(health.promise);
			alive()[0].fire('error', new Error('broken'));
			await flushPromises();
			trigger('skip_video');
			await flushPromises();

			health.resolve(reply({ playback: { state: 'bot_check' }, local_media_fallback: true }));
			await flushPromises();
			expect(requests('fallback')).toBe(0);
			expect(alive().map(({ url }) => url)).toEqual(['/api/mpd/video-2']);
		});

		it('ignores a fallback video that arrives after a skip', async () => {
			const video = await mountPlayer();
			server.health = { playback: { state: 'bot_check' }, local_media_fallback: true };
			const fallback = deferred();
			mocks.queue.mockReturnValueOnce(fallback.promise);
			alive()[0].fire('error', new Error('broken'));
			await flushPromises();
			expect(requests('fallback')).toBe(1);

			trigger('skip_video');
			await flushPromises();
			fallback.resolve(reply(local(9)));
			await flushPromises();
			expect(video.getAttribute('src')).toBe(null);
			expect(alive().map(({ url }) => url)).toEqual(['/api/mpd/video-2']);
		});

		it('still advances when a refresh replaces a skip that has no answer yet', async () => {
			await mountPlayer();
			mocks.queue.mockReturnValueOnce(deferred().promise);
			trigger('skip_video');
			await flushPromises();
			trigger('refresh_video');
			await flushPromises();
			expect(server.index).toBe(1);
			expect(alive().map(({ url }) => url)).toEqual(['/api/mpd/video-2']);
		});

		it('does not pause the other players when autoplay of a replaced video is refused', async () => {
			server.videos = [local(1), local(2)];
			const muted = deferred();
			HTMLMediaElement.prototype.play
				.mockRejectedValueOnce(Object.assign(new Error('blocked'), { name: 'NotAllowedError' }))
				.mockReturnValueOnce(muted.promise);
			await mountPlayer();
			trigger('skip_video');
			muted.reject(new Error('aborted'));
			await flushPromises();
			expect(mocks.socket.emit).not.toHaveBeenCalledWith('update_playing_state', false);
		});
	});

	describe('skipping', () => {
		it('does not advance on top of the other players while its first video is loading', async () => {
			const time = deferred();
			mocks.asyncEmit.mockReturnValue(time.promise);
			await mountPlayer();

			// Another player leaves play 1
			server.advance('play-1');
			trigger('skip_video');
			await flushPromises();
			time.resolve({ progress: 50 });
			await flushPromises();

			expect(server.index).toBe(1);
			expect(alive().map(({ url }) => url)).toEqual(['/api/mpd/video-2']);
			expect(requests('current')).toBe(1);
		});

		it('advances a video from an old queue file, which has no playId', async () => {
			delete server.videos[0].play_id;
			await mountPlayer();
			trigger('skip_video');
			await flushPromises();
			expect(server.index).toBe(1);
		});

		it('starts the next video at the beginning, also when the last one never started', async () => {
			mocks.asyncEmit.mockResolvedValue({ progress: 50 });
			await mountPlayer();
			expect(alive()[0].initialize.mock.calls[0][3]).toBe(50);
			trigger('skip_video');
			await flushPromises();
			expect(alive()[0].initialize.mock.calls[0][3]).toBe(undefined);
		});
	});

	describe('a video that is stuck', () => {
		// One reload or skip happens after a little more than a minute
		const waitForFreezeCheck = () => vi.advanceTimersByTimeAsync(65_000);
		const setState = (video, state) => {
			for (const [key, value] of Object.entries(state)) Object.defineProperty(video, key, { configurable: true, writable: true, value });
		};
		const showFrame = (video, currentTime) => {
			setState(video, { paused: false, currentTime });
			video.dispatchEvent(new Event('timeupdate'));
		};

		it('is reloaded three times and then skipped, even when it moves by seeks', async () => {
			const video = await mountPlayer();
			for (let reloads = 1; reloads <= 4; reloads++) {
				expect(requests('current')).toBe(reloads);
				expect(nextRequests()).toEqual([]);
				video.dispatchEvent(new Event('playing'));
				for (let second = 0; second < 65; second++) {
					video.dispatchEvent(new Event('seeking'));
					showFrame(video, 30 + second);
					showFrame(video, 30 + second);
					await vi.advanceTimersByTimeAsync(1000);
				}
			}
			expect(requests('current')).toBe(4);
			expect(nextRequests()).toEqual(['play-1']);
			expect(alive().map(({ url }) => url)).toEqual(['/api/mpd/video-2']);
		});

		it('gets three new reloads once it has really played again, and so does the next play', async () => {
			const video = await mountPlayer();
			const freeze = async () => {
				video.dispatchEvent(new Event('playing'));
				showFrame(video, 30);
				await waitForFreezeCheck();
			};
			for (let i = 0; i < 3; i++) await freeze();
			for (let time = 30; time < 37; time += 0.25) showFrame(video, time);

			for (let i = 0; i < 3; i++) await freeze();
			expect(nextRequests()).toEqual([]);
			expect(alive()[0].initialize.mock.calls[0][3]).toBe(30);
			await freeze();
			expect(nextRequests()).toEqual(['play-1']);

			await freeze();
			expect(nextRequests()).toEqual(['play-1']);
		});

		it('is skipped after three reloads when it never starts', async () => {
			mocks.asyncEmit.mockResolvedValue({ progress: 50 });
			server.videos[0] = local(1);
			const video = await mountPlayer();
			setState(video, { paused: false });
			for (let i = 0; i < 3; i++) {
				await waitForFreezeCheck();
				expect(nextRequests()).toEqual([]);
				expect(video.getAttribute('src')).toBe('/stream/1#t=50');
			}
			await waitForFreezeCheck();
			expect(nextRequests()).toEqual(['play-1']);

			// dash.js leaves the <video> paused until the stream is ready
			setState(video, { paused: true });
			for (let i = 0; i < 4; i++) await waitForFreezeCheck();
			expect(nextRequests()).toEqual(['play-1', 'play-2']);
		});

		it('is reloaded when dash.js gave up and removed the source', async () => {
			const video = await mountPlayer();
			alive()[0].fire('initialized');
			video.dispatchEvent(new Event('playing'));
			setState(video, { currentTime: 42 });
			alive()[0].fire('error', new Error('decode'));
			setState(video, { currentTime: 0, paused: true, networkState: 0 });
			await waitForFreezeCheck();
			expect(requests('current')).toBe(2);
			expect(alive()[0].initialize.mock.calls[0][3]).toBe(42);
		});

		it('is not assumed while a fallback video is loading for a minute; another one is tried instead', async () => {
			server.health = { playback: { state: 'bot_check' }, local_media_fallback: true };
			const video = await mountPlayer();
			alive()[0].fire('error', new Error('broken'));
			await flushPromises();
			setState(video, { paused: false });
			for (let i = 0; i < 5; i++) await waitForFreezeCheck();
			expect(requests('fallback')).toBe(6);
			expect(server.index).toBe(0);
		});

		it.each([
			['paused while playing', video => {
				video.dispatchEvent(new Event('playing'));
				setState(video, { paused: true, networkState: 1 });
				video.dispatchEvent(new Event('pause'));
			}],
			['paused while loading', video => {
				setState(video, { paused: true, networkState: 2 });
				video.dispatchEvent(new Event('pause'));
			}],
			['blocked by the browser', async video => {
				HTMLMediaElement.prototype.play.mockRejectedValue(Object.assign(new Error('blocked'), { name: 'NotAllowedError' }));
				setState(video, { paused: true, networkState: 1 });
				alive()[0].fire('initialized');
				alive()[0].fire('notAllowed');
			}],
		])('is not assumed when it is %s', async (name, stop) => {
			const video = await mountPlayer();
			await stop(video);
			for (let i = 0; i < 5; i++) await waitForFreezeCheck();
			expect(mocks.queue).toHaveBeenCalledTimes(1);
		});

		it('switches the OBS scene after five minutes in which nothing really played', async () => {
			server.health = { playback: { state: 'bot_check' } };
			mocks.get.mockImplementation(route => {
				if (route === 'youtube/health') return reply(server.health);
				throw new Error('blocked');
			});
			await mountPlayer();
			await vi.advanceTimersByTimeAsync(4.9 * 60_000);
			expect(mocks.obsControl.showFallbackScene).not.toHaveBeenCalled();
			await vi.advanceTimersByTimeAsync(0.2 * 60_000);
			expect(mocks.obsControl.showFallbackScene).toHaveBeenCalledTimes(1);
		});

		it('tells OBS about the end of a video, and starts the next one over after a restart', async () => {
			const video = await mountPlayer();
			expect(mocks.obsControl.videoEnded).not.toHaveBeenCalled();
			video.dispatchEvent(new Event('ended'));
			await flushPromises();
			expect(mocks.obsControl.videoEnded).toHaveBeenCalledTimes(1);

			mocks.obsCallbacks.onRestarted();
			expect(alive()[0].seek).toHaveBeenCalledWith(0);
		});

		it('reports that videos play again only after 30 seconds without a longer break', async () => {
			const video = await mountPlayer();
			const playFor = async seconds => {
				video.dispatchEvent(new Event('playing'));
				for (let i = 0; i < seconds; i++) {
					showFrame(video, video.currentTime + 1);
					await vi.advanceTimersByTimeAsync(1000);
				}
			};
			setState(video, { currentTime: 0 });
			await playFor(25);
			await vi.advanceTimersByTimeAsync(30_000);
			await playFor(25);
			expect(mocks.obsControl.videosPlay).not.toHaveBeenCalled();
			await playFor(7);
			expect(mocks.obsControl.videosPlay).toHaveBeenCalledTimes(1);
		});

		it('does not switch the OBS scene while videos play or someone paused them', async () => {
			const video = await mountPlayer();
			video.dispatchEvent(new Event('playing'));
			for (let time = 0; time < 600; time++) {
				showFrame(video, time);
				await vi.advanceTimersByTimeAsync(1000);
			}
			setState(video, { paused: true, networkState: 1 });
			video.dispatchEvent(new Event('pause'));
			await vi.advanceTimersByTimeAsync(60 * 60_000);
			expect(mocks.obsControl.showFallbackScene).not.toHaveBeenCalled();
		});

		it('is not assumed while waiting for a bot check or for a video in the queue', async () => {
			const video = await mountPlayer();
			setState(video, { paused: false });
			server.health = { playback: { state: 'bot_check' } };
			mocks.get.mockImplementation(route => {
				if (route === 'youtube/health') return reply(server.health);
				throw new Error('bot check');
			});
			trigger('refresh_video');
			await vi.advanceTimersByTimeAsync(400_000);
			mocks.queue.mockImplementation(() => { throw new Error('No items in the queue'); });
			await vi.advanceTimersByTimeAsync(400_000);
			expect(nextRequests()).toEqual([]);
		});
	});

	describe('errors of the <video> element', () => {
		it('reloads a broken file once at its position, then skips it, once', async () => {
			server.videos = [local(1), local(2)];
			const video = await mountPlayer();
			video.currentTime = 42;
			video.dispatchEvent(new Event('error'));
			await vi.advanceTimersByTimeAsync(5000);
			expect(nextRequests()).toEqual([]);
			expect(video.getAttribute('src')).toBe('/stream/1#t=42');

			video.dispatchEvent(new Event('error'));
			await vi.advanceTimersByTimeAsync(4900);
			expect(nextRequests()).toEqual([]);
			await vi.advanceTimersByTimeAsync(30_000);
			expect(nextRequests()).toEqual(['play-1']);
			expect(video.getAttribute('src')).toBe('/stream/2');
		});

		it('skips a broken download too, but not on top of a manual skip', async () => {
			mocks.get.mockImplementation((route, options) => reply({ type: 'file', path: `file/${options.searchParams.videoId}` }));
			const video = await mountPlayer();
			video.dispatchEvent(new Event('error'));
			trigger('skip_video');
			await vi.advanceTimersByTimeAsync(30_000);
			expect(nextRequests()).toEqual(['play-1']);

			for (let i = 0; i < 2; i++) {
				video.dispatchEvent(new Event('error'));
				await vi.advanceTimersByTimeAsync(5000);
			}
			expect(nextRequests()).toEqual(['play-1', 'play-2']);
		});

		it('keeps the video when the server restarts', async () => {
			server.videos = [local(1), local(2)];
			const video = await mountPlayer();
			const online = mocks.queue.getMockImplementation();
			mocks.queue.mockRejectedValue(new Error('offline'));
			video.dispatchEvent(new Event('error'));
			await vi.advanceTimersByTimeAsync(20_000);
			mocks.queue.mockImplementation(online);
			await vi.advanceTimersByTimeAsync(5000);
			expect(nextRequests()).toEqual([]);
			expect(video.getAttribute('src')).toBe('/stream/1');
		});

		it('reports the fallback video apart from the queue, which keeps its resume point', async () => {
			server.health = { playback: { state: 'bot_check' }, local_media_fallback: true };
			const video = await mountPlayer();
			alive()[0].fire('error', new Error('blocked'));
			await flushPromises();
			mocks.socket.emit.mockClear();
			video.dispatchEvent(new Event('timeupdate'));
			expect(mocks.socket.emit.mock.calls).toEqual([['fallback_update', expect.objectContaining({ id: 'local-9', playId: 'play-1' })]]);
		});

		it('tries another fallback video after a delay and keeps the YouTube video in the queue', async () => {
			server.health = { playback: { state: 'bot_check' }, local_media_fallback: true };
			const video = await mountPlayer();
			alive()[0].fire('error', new Error('broken'));
			await flushPromises();
			server.fallback = local(8);
			video.dispatchEvent(new Event('error'));
			await vi.advanceTimersByTimeAsync(4900);
			expect(requests('fallback')).toBe(1);
			await vi.advanceTimersByTimeAsync(30_000);
			expect(requests('fallback')).toBe(2);
			expect(video.getAttribute('src')).toBe('/stream/8');
			expect(server.index).toBe(0);
		});

		it('ignores errors without a source and those dash.js handles', async () => {
			const video = await mountPlayer();
			video.setAttribute('src', 'blob:dash');
			video.dispatchEvent(new Event('error'));
			mocks.queue.mockReturnValueOnce(deferred().promise);
			trigger('refresh_video');
			video.dispatchEvent(new Event('error'));
			await vi.advanceTimersByTimeAsync(30_000);
			expect(nextRequests()).toEqual([]);
		});
	});

	it('resumes a local file where the server left off, and follows a player that moved on', async () => {
		server.videos = [local(1), local(2)];
		mocks.asyncEmit.mockResolvedValue({ progress: 12 });
		const video = await mountPlayer();
		expect(video.getAttribute('src')).toBe('/stream/1#t=12');

		video.dispatchEvent(new Event('playing'));
		server.index = 1;
		trigger('update_dashboard', { time: 7, playId: 'play-2' });
		await flushPromises();
		expect(video.getAttribute('src')).toBe('/stream/2#t=7');
		expect(nextRequests()).toEqual([]);
	});

	it('plays local videos during a bot check and returns to the queue once it is over', async () => {
		server.health = { playback: { state: 'bot_check' }, local_media_fallback: true };
		const video = await mountPlayer();
		alive()[0].fire('error', new Error('Sign in to confirm you are not a bot'));
		await flushPromises();
		expect(video.getAttribute('src')).toBe('/stream/9');
		expect(alive()).toHaveLength(0);

		video.dispatchEvent(new Event('ended'));
		await flushPromises();
		expect(requests('fallback')).toBe(2);

		server.health = { playback: { state: 'ok' } };
		video.dispatchEvent(new Event('ended'));
		await flushPromises();
		expect(server.index).toBe(0);
		expect(alive().map(({ url }) => url)).toEqual(['/api/mpd/video-1']);
	});

	it('shows the navigation again when the player closes', async () => {
		localStorage.setItem('navbar_hidden', 'true');
		await mountPlayer();
		expect(emitter.$emit).toHaveBeenLastCalledWith('navbar_update', true);
		wrapper.unmount();
		expect(emitter.$emit).toHaveBeenLastCalledWith('navbar_update', false);
		localStorage.removeItem('navbar_hidden');
	});
});
