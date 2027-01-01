import Config from '#utils/Config.js';

const hasPassword = ctx => Config.isAuthorized(ctx.headers.authorization || ctx.cookies.get('password'));

export default async function checkPassword(ctx, next) {
	if (!hasPassword(ctx)) {
		ctx.status = 401;
		return;
	}

	return next();
}

// For the few routes that a player link may use as well
export async function checkPlayer(ctx, next) {
	if (!hasPassword(ctx) && !Config.isPlayerKey(ctx.cookies.get('player_key'))) {
		ctx.status = 401;
		return;
	}

	return next();
}
