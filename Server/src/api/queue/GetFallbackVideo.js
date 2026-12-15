import AbstractEndpoint from '../AbstractEndpoint.js';
import VideoDatabase from '#db/VideoDatabase.js';

// A random local video to play while YouTube playback is broken. Leaves the queue untouched.
class GetFallbackVideo extends AbstractEndpoint {
	setup () {
		this.add(this.getFallbackVideo);
	}

	async getFallbackVideo (ctx, next) {
		const video = await VideoDatabase.getRandomLocalVideo();
		if (!video) return super.error(ctx, 'No local videos to fall back to', 404);

		return super.success(ctx, next, {
			...video,
			stream_url: `/api/local-media/local/${video.id}`,
		});
	}
}

export default new GetFallbackVideo().middlewares();
