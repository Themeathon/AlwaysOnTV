import fs from 'node:fs/promises';
import path from 'node:path';

import { PATHS } from '#utils/Paths.js';
import pino from '#utils/Pino.js';

// Never throws: a leftover picture is no reason to fail a request that already changed the database
export async function deleteThumbnailFile(thumbnailUrl) {
	if (!thumbnailUrl?.startsWith('/thumbnails/')) return;

	try {
		await fs.unlink(path.join(PATHS.thumbnailsDir, path.basename(thumbnailUrl)));
	} catch (error) {
		if (error.code !== 'ENOENT') pino.warn({ err: error }, `Could not delete the thumbnail ${thumbnailUrl}`);
	}
}
