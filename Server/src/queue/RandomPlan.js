import PlaylistDatabase from '#db/PlaylistDatabase.js';
import RandomPlaylistDatabase from '#db/RandomPlaylistDatabase.js';
import Config from '#utils/Config.js';
import { PATHS } from '#utils/Paths.js';

import AbstractQueue from './AbstractQueue.js';

const PLANNED_SECONDS = 24 * 60 * 60;
// Short clips would otherwise fill thousands of lines
export const MAX_PLANNED = 200;

// What is drawn as one: a single video, or a playlist with all its videos
const loadGroups = {
	videos: async () => (await RandomPlaylistDatabase.getLengths()).map(video => ({ key: video.id, videos: [video] })),
	playlists: async () => Array.from(
		Map.groupBy(await PlaylistDatabase.getAllLengths(), video => video.playlistId),
		([key, videos]) => ({ key, videos }),
	),
};

// The random videos that play after the queue, drawn ahead while the schedule export is on
class RandomPlan extends AbstractQueue {
	constructor() {
		super(PATHS.randomPlan);
	}

	getDefaultData() {
		return {
			mode: '',
			// Keys of the groups that had their turn. Nothing repeats until all of them had.
			drawn: [],
			// { id, group }
			items: [],
		};
	}

	// Empty while nothing is planned
	get mode() {
		if (!Config.data.stream_info.schedule_enabled) return '';
		if (Config.useEntireRandomPlaylist) return 'playlists';
		return Config.useRandomPlaylist ? 'videos' : '';
	}

	// Drops what is no longer in the library and fills the plan up to 24 hours from now.
	// secondsBefore is how long the current video and the queue still take. Returns whether another video is first now.
	async update(secondsBefore, currentId) {
		const mode = this.mode;
		const groups = mode ? await loadGroups[mode]() : [];

		// Nothing may wait from here to the save, since the next video can be taken at any time
		const before = JSON.stringify(this.db.data);
		const oldFirst = this.getAll()[0]?.id;
		if (this.db.data.mode !== mode) this.db.data = { ...this.getDefaultData(), mode };

		const lengths = new Map(groups.map(({ key, videos }) => [key, new Map(videos.map(({ id, length }) => [id, length]))]));
		const items = this.getAll().filter(({ id, group }) => lengths.get(group)?.has(id));
		this.db.data.items = items;

		let seconds = items.reduce((sum, { id, group }) => sum + lengths.get(group).get(id), secondsBefore);
		// Always at least one, so that it can be prepared
		while (groups.length && (!items.length || (seconds < PLANNED_SECONDS && items.length < MAX_PLANNED))) {
			const { key, videos } = this.draw(groups, currentId);
			for (const { id, length } of videos) {
				items.push({ id, group: key });
				seconds += length;
			}
		}

		if (JSON.stringify(this.db.data) !== before) await this.save();
		return items[0]?.id !== oldFirst;
	}

	draw(groups, currentId) {
		const { data } = this.db;
		const last = data.drawn.at(-1) ?? currentId;
		const drawn = new Set(data.drawn);
		let waiting = groups.filter(({ key }) => !drawn.has(key));
		if (!waiting.length) {
			data.drawn = [];
			waiting = groups;
		}
		if (waiting.length > 1) waiting = waiting.filter(({ key }) => key !== last);

		const group = waiting[Math.floor(Math.random() * waiting.length)];
		data.drawn.push(group.key);
		return group;
	}
}

export default new RandomPlan();
