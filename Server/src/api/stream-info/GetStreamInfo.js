import StreamInfo from '#utils/StreamInfo.js';

import AbstractEndpoint from '../AbstractEndpoint.js';

// Nightbot only accepts answers below 400 characters
const MAX_TEXT_LENGTH = 399;

class GetStreamInfo extends AbstractEndpoint {
	setup() {
		this.add(this.getStreamInfo);
	}

	// Without the usual { status, data }, so that it is the same as info.json
	async getStreamInfo(ctx) {
		const info = await StreamInfo.getInfo();
		const { name } = ctx.params;
		if (!name) {
			ctx.body = info;
			return;
		}

		const texts = StreamInfo.getTexts(info);
		if (!Object.hasOwn(texts, name)) return super.error(ctx, `There is no "${name}". Available: ${Object.keys(texts).join(', ')}`, 404);

		ctx.status = 200;
		ctx.type = 'text/plain; charset=utf-8';
		ctx.body = [...texts[name]].slice(0, MAX_TEXT_LENGTH).join('');
	}
}

export default new GetStreamInfo().middlewares();
