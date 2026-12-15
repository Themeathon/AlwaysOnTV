// Consecutive yt-dlp failures before playback counts as broken. One private or deleted video must not trip it.
const FAILURE_THRESHOLD = 3;

export const BOT_CHECK_PATTERN = /confirm you.?re not a bot/i;

export default class PlaybackHealth {
	static botCheck = null;
	static failures = 0;
	static lastError = null;

	static recordSuccess () {
		this.botCheck = null;
		this.failures = 0;
		this.lastError = null;
	}

	static recordBotCheck (withCookies) {
		this.botCheck = { at: Date.now(), with_cookies: withCookies };
	}

	static recordFailure (message) {
		this.failures++;
		this.lastError = message;
	}

	// New cookies or a new yt-dlp deserve a fresh attempt before the banner comes back
	static reset () {
		this.recordSuccess();
	}

	static get state () {
		if (this.botCheck) return 'bot_check';
		if (this.failures >= FAILURE_THRESHOLD) return 'failing';
		return 'ok';
	}

	static toJSON () {
		return {
			state: this.state,
			bot_check_with_cookies: this.botCheck?.with_cookies ?? false,
			failures: this.failures,
			last_error: this.lastError,
		};
	}
}
