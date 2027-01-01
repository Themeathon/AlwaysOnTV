// Uses the built web interface in a real browser against the real server. Run `npm run build` first.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { after, before, describe, it } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { findBrowser, launchBrowser } from './browser.js';

const CLIENT_DIR = fileURLToPath(new URL('..', import.meta.url));
const SERVER_DIR = path.resolve(CLIENT_DIR, '..', 'Server');
// Characters that break when a cookie or header is not encoded
const PASSWORD = 'pass; word=1 %41"+& пароль 🔑';

const browserPath = findBrowser();
// GitHub's runners come with Chrome, so a missing one there must not pass as a skipped test
if (!browserPath && process.env.RUNNER_ENVIRONMENT === 'github-hosted') throw new Error('No Chromium or Chrome found. Set CHROME_PATH.');

describe('web interface', { skip: !browserPath && 'no Chromium or Chrome found, set CHROME_PATH' }, () => {
	const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aotv-e2e-'));
	const library = path.join(tmpDir, 'library');
	let server;
	let browser;
	let page;
	let url;
	let password = PASSWORD;

	const api = async (method, route, body) => {
		const res = await fetch(`${url}/api/${route}`, {
			method,
			headers: { 'authorization': encodeURIComponent(password), 'content-type': 'application/json' },
			body: body && JSON.stringify(body),
		});
		return (await res.json()).data;
	};

	const toggleKey = label => page.eval(l => window.e2e.field(l).closest('.v-input').querySelector('.v-input__append .v-icon').click(), label);

	// These two run in the page
	const pressK = () => { window.dispatchEvent(new KeyboardEvent('keypress', { key: 'k' })); };
	// Exactly these bars exist, the video fills the room they leave, and nothing scrolls
	const videoFits = (...bars) => {
		const box = selector => document.querySelector(selector)?.getBoundingClientRect();
		const { left, top, right, bottom } = box('video');
		const { scrollHeight, clientHeight, scrollWidth, clientWidth } = document.documentElement;
		const room = [box('.sidebar')?.right ?? 0, box('.topbar')?.bottom ?? 0, innerWidth, box('.bottombar')?.top ?? innerHeight];
		return ['.sidebar', '.topbar', '.bottombar'].filter(box).join() === bars.join()
			&& [left, top, right, bottom].every((edge, i) => Math.abs(edge - room[i]) < 1)
			&& scrollHeight === clientHeight && scrollWidth === clientWidth;
	};

	before(async () => {
		assert.ok(fs.existsSync(path.join(CLIENT_DIR, 'dist', 'index.html')), 'Client/dist is missing, run "npm run build" first');

		// A separate copy of the server, so the test never touches this checkout's data or web files
		const serverCopy = path.join(tmpDir, 'Server');
		for (const entry of ['index.js', 'package.json', 'src']) fs.cpSync(path.join(SERVER_DIR, entry), path.join(serverCopy, entry), { recursive: true });
		fs.cpSync(path.join(CLIENT_DIR, 'dist'), path.join(serverCopy, 'public'), { recursive: true });
		fs.symlinkSync(path.join(SERVER_DIR, 'node_modules'), path.join(serverCopy, 'node_modules'), 'junction');

		fs.mkdirSync(library);
		for (let i = 1; i <= 14; i++) fs.copyFileSync(path.join(CLIENT_DIR, 'e2e', 'clip.webm'), path.join(library, `Clip ${String(i).padStart(2, '0')}.webm`));

		const probe = net.createServer().listen(0, '127.0.0.1');
		await new Promise(resolve => { probe.once('listening', resolve); });
		const { port } = probe.address();
		await new Promise(resolve => { probe.close(resolve); });
		url = `http://127.0.0.1:${port}`;

		fs.mkdirSync(path.join(serverCopy, 'data'));
		fs.writeFileSync(path.join(serverCopy, 'data', 'config.json'), JSON.stringify({
			password: PASSWORD,
			server: { port },
			update_check: { enabled: false },
			local_media: { base_paths: [library] },
			twitch: { client_id: 'id', client_secret: 'secret' },
		}));

		// Stand-ins for ffmpeg and ffprobe, so the test also runs where they are not installed.
		// Clip 03 is longer than a day, so the queue always has a second day behind it.
		const binDir = path.join(tmpDir, 'bin');
		fs.mkdirSync(binDir);
		fs.writeFileSync(path.join(binDir, 'ffprobe'), '#!/bin/sh\nsleep 0.05\ncase "$*" in *"Clip 03"*) echo 90000;; *) echo 20;; esac\n', { mode: 0o755 });
		fs.writeFileSync(path.join(binDir, 'ffmpeg'), '#!/bin/sh\nfor last; do :; done\n[ "$last" = -version ] || printf png > "$last"\n', { mode: 0o755 });

		const env = { ...process.env, PATH: `${binDir}${path.delimiter}${process.env.PATH}`, AOTV_LOG_SILENT: '1' };
		delete env.NODE_ENV;
		delete env.NODE_TEST_CONTEXT;
		server = spawn(process.execPath, ['index.js'], { cwd: serverCopy, env, stdio: 'ignore' });
		for (let i = 0; ; i++) {
			if (await fetch(url).then(res => res.ok, () => false)) break;
			if (i > 200) throw new Error('The server did not start');
			await sleep(50);
		}

		browser = await launchBrowser(browserPath, path.join(tmpDir, 'profile'));
		page = await browser.newPage();
	});

	after(async () => {
		await browser?.close();
		if (server && server.exitCode === null) {
			const exited = new Promise(resolve => { server.once('exit', resolve); });
			server.kill();
			await exited;
		}
		fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
	});

	it('asks for the password, rejects a wrong one, and remembers the right one', async () => {
		await page.goto(`${url}/`);
		await page.see('Enter the web password to continue.');
		await page.fill('Password', 'wrong');
		await page.click('Log in');
		await page.see('Incorrect password');
		await page.fill('Password', PASSWORD);
		await page.click('Log in');
		await page.see('Queue');

		await page.reload();
		await page.see('Queue');
		assert.equal(await page.eval(() => decodeURIComponent(document.cookie.match(/password=([^;]*)/)[1])), PASSWORD);
	});

	it('keeps the sidebar collapsed after a reload', async () => {
		const sidebarIs = width => page.waitFor(`a sidebar of ${width}px`, w => document.querySelector('.sidebar').getBoundingClientRect().width === w, width);
		await sidebarIs(224);
		await page.clickOn('[aria-label="Hide sidebar"]');
		await sidebarIs(68);
		await page.reload();
		await sidebarIs(68);
		await page.clickOn('[aria-label="Show sidebar"]');
		await sidebarIs(224);
	});

	it('scans local videos and lists, pages, filters and switches the view', async () => {
		await page.goto(`${url}/videos`);
		await page.click('Add all Local Videos');
		await page.see('Clip 01');
		await page.waitFor('all 14 videos', () => fetch('/api/videos', { headers: { authorization: document.cookie.split('password=')[1] } }).then(res => res.json()).then(({ data }) => data.length === 14));
		await page.reload();
		await page.see('Clip 01');

		const shown = () => page.eval(() => new Set([...document.querySelectorAll('body *')].filter(el => !el.childElementCount && window.e2e.visible(el)).map(window.e2e.text).filter(text => /^Clip \d+$/.test(text))).size);
		const firstPage = await shown();
		assert.ok(firstPage > 0 && firstPage < 14, `the first page shows ${firstPage} videos`);
		await page.clickOn('.v-pagination__next button');
		await page.waitFor('the second page', () => document.querySelector('.v-pagination__item--is-active')?.textContent.trim() === '2');

		await page.fill('Search', 'clip 07');
		await page.see('Clip 07');
		await page.gone('Clip 08');
		await page.clickOn('button.v-btn:has(.mdi-view-list)');
		await page.see('Clip 07');
	});

	it('renames a video and uploads a thumbnail', async () => {
		const picture = path.join(tmpDir, 'picture.png');
		fs.writeFileSync(picture, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));

		await page.clickOn('.mdi-pencil-outline');
		await page.see('Edit Video');
		await page.fill('New Title', 'Clip 07 — edited ü');
		await page.upload('Upload Custom Thumbnail', picture);
		await page.click('Save');
		await page.see('Successfully edited video.');
		await page.see('Clip 07 — edited ü');

		const video = (await api('GET', 'videos')).find(({ title }) => title === 'Clip 07 — edited ü');
		const saved = Buffer.from(await (await fetch(`${url}${video.thumbnail_url}`)).arrayBuffer());
		assert.deepEqual(saved, fs.readFileSync(picture));
	});

	it('asks once before it deletes a video', async () => {
		await page.clickOn('.mdi-delete-outline');
		await page.see('Do you really want to delete');
		assert.equal(await page.eval(() => document.querySelectorAll('.v-dialog.v-overlay--active').length), 1);
		await page.click('Cancel');
		await page.waitFor('the dialog to close', () => window.e2e.scope() === document);
	});

	it('looks up a YouTube link once per pause in typing', async () => {
		await page.mock('/api/youtube/get-video', { id: 'dQw4w9WgXcQ', title: 'Looked up', thumbnail_url: '', length: 212, age_restricted: false });
		await page.click('Add YouTube video');
		for (const text of ['dQw4', 'dQw4w9', 'dQw4w9WgXcQ']) await page.fill('YouTube URL / Video ID', text);
		await page.waitFor('the looked-up title', () => window.e2e.field('Video Title')?.value === 'Looked up');
		assert.equal(page.requests.filter(request => request === 'POST /api/youtube/get-video').length, 1);
		await page.click('Close');
	});

	it('creates, finds, fills, renames and queues a playlist', async () => {
		await page.goto(`${url}/playlists`);
		for (const name of ['Morning', 'Evening']) {
			await page.click('Create playlist');
			await page.fill('Playlist name', name);
			await page.click('Add');
			await page.see(name);
			await page.waitFor('the dialog to close', () => window.e2e.scope() === document);
		}
		await page.fill('Search playlists', 'even');
		await page.gone('Morning');
		await page.see('Evening');

		const { id } = (await api('GET', 'playlists')).find(({ title }) => title === 'Evening');
		// Opened directly, so the server has to answer the deep link with the web interface
		await page.goto(`${url}/playlists/${id}`);
		await page.see('Evening');
		await page.click('Add video to Playlist');
		await page.see('Clip 02');
		await page.fill('Video Name', 'Clip 02');
		await page.gone('Clip 03');
		await page.waitFor('the video in the list', () => { const el = [...window.e2e.scope().querySelectorAll('.v-list-item')].find(item => item.textContent.includes('Clip 02')); el?.click(); return Boolean(el); });
		await page.waitFor('the selected video', () => window.e2e.field('Video')?.value === 'Clip 02');
		await page.click('Add');
		await page.waitFor('the dialog to close', () => window.e2e.scope() === document);
		await page.see('Clip 02');

		await page.clickOn('.mdi-pencil');
		await page.fill('New Name', 'Late night');
		await page.waitFor('the rename button', () => { const el = window.e2e.button('Rename') ?? window.e2e.button('Save'); el?.click(); return Boolean(el); });
		await page.see('Late night');

		await page.click('Queue Playlist');
		await page.waitFor('the confirm button', () => { const el = [...window.e2e.scope().querySelectorAll('.v-card-actions button')].at(-1); if (window.e2e.scope() === document) return false; el?.click(); return Boolean(el); });
		await page.waitFor('the queued video', () => fetch('/api/queue', { headers: { authorization: document.cookie.split('password=')[1] } }).then(res => res.json()).then(({ data }) => data.current_video.title === 'Clip 02'));
	});

	it('says that a playlist does not exist', async () => {
		await page.goto(`${url}/playlists/9999`);
		await page.waitFor('the reason', () => document.querySelector('.v-alert')?.textContent.includes("Couldn't find playlist with ID 9999"));
		await page.gone('Estimated length');
		await page.click('All playlists');
		await page.see('Late night');
	});

	// Where a row that is being dragged would go
	const previewAt = position => page.waitFor(`the dragged row at position ${position}`, p => document.querySelector('.drag-preview')?.dataset.position === p, String(position));
	const rowTitles = () => page.eval(() => [...document.querySelectorAll('.v-virtual-scroll .v-list-item-title')].map(window.e2e.text));
	const ROW = '.v-virtual-scroll .v-list-item';
	// Left of the middle, where no message covers the list
	const row = n => page.point(ROW, n, 0.25);
	const pickUp = async n => {
		const { x, y } = await row(n);
		await page.mouseDown({ x, y });
		await page.mouseMove({ x, y: y + 9 });
	};

	it('moves videos in a playlist with the mouse, also to places further down', async () => {
		const { id } = (await api('GET', 'playlists')).find(({ title }) => title === 'Late night');
		const titles = async () => { const { videos, videoInfo } = await api('GET', `playlists/id/${id}`); return videos.map(video => videoInfo[video.id].title); };
		const others = (await api('GET', 'videos')).filter(({ title }) => title !== 'Clip 02');
		await api('PUT', `playlists/id/${id}/video`, { videoId: others.map(video => video.id) });
		await page.toFront();
		await page.resize(1600, 700);
		await page.goto(`${url}/playlists/${id}`);
		const [a, b, c, ...rest] = await titles();
		assert.equal(rest.length, 11);
		assert.equal(await page.eval(() => document.querySelector('.v-virtual-scroll .mdi-youtube')), null);

		await pickUp(0);
		const third = await row(2);
		await page.mouseMove(third);
		await previewAt(2);
		await page.mouseUp(third);
		await page.see('Moved video from position 1 to 3.');
		assert.deepEqual(await titles(), [b, c, a, ...rest]);
		await page.reload();
		assert.deepEqual((await rowTitles()).slice(0, 3), [b, c, a]);

		// The last places are not on the page before the list has scrolled there
		assert.ok((await rowTitles()).length < 14);
		await pickUp(0);
		const edge = await page.point('.v-virtual-scroll', 0, 0.25, 0.98);
		await page.mouseMove(edge);
		await previewAt(13);
		await page.mouseUp(edge);
		await page.see('Moved video from position 1 to 14.');
		assert.deepEqual(await titles(), [c, a, ...rest, b]);

		// And back up, from the scrolled list
		await page.waitFor('the end of the list', () => {
			const list = document.querySelector('.v-virtual-scroll');
			list.scrollTop = list.scrollHeight;
			const last = [...list.querySelectorAll('.v-list-item')].at(-1);
			return last.dataset.position === '13' && last.getBoundingClientRect().bottom <= list.getBoundingClientRect().bottom + 1;
		});
		await pickUp(await page.eval(() => document.querySelectorAll('.v-virtual-scroll .v-list-item').length - 1));
		const top = await page.point('.v-virtual-scroll', 0, 0.25, 0.02);
		await page.mouseMove(top);
		await previewAt(0);
		await page.mouseUp(top);
		await page.see('Moved video from position 14 to 1.');
		assert.deepEqual(await titles(), [b, c, a, ...rest]);
	});

	it('shows the buttons of a card for the keyboard too', async () => {
		await page.goto(`${url}/playlists`);
		const buttons = () => page.eval(() => [...document.querySelectorAll('.card-grid .v-overlay .v-btn')].filter(window.e2e.visible).length);
		assert.equal(await buttons(), 0);
		await page.eval(() => document.querySelectorAll('.card-grid [tabindex]')[1].focus());
		await page.waitFor('the buttons', () => window.e2e.visible(document.querySelector('.card-grid .v-overlay .mdi-delete-outline')));
		assert.equal(await buttons(), 3);
	});

	it('shows the random playlist', async () => {
		await page.goto(`${url}/playlists/random`);
		await page.see('Clip 02');
		assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.sidebar .v-list-item--active')].map(window.e2e.text)), ['Playlists']);
	});

	it('searches Twitch once per pause in typing and adds nothing by itself', async () => {
		await page.goto(`${url}/games`);
		await page.see('Retro');
		await page.fill('Search games', 'zzz');
		await page.gone('Retro');
		await page.fill('Search games', 'retro');
		await page.see('Retro');

		await page.mock('/api/twitch/search-games', [{ id: '26936', name: 'Music', box_art_url: '' }]);
		await page.click('Add game');
		for (const text of ['m', 'mus', 'music']) await page.fill('Search by Name or ID', text);
		await page.waitFor('the search result', () => window.e2e.scope().textContent.includes('Music'));
		assert.equal(page.requests.filter(request => request === 'POST /api/twitch/search-games').length, 1);
		await page.click('Close');
	});

	// Before any player is open, which would take videos off the queue meanwhile
	describe('queue on the dashboard', () => {
		const numbers = ['03', '04', '06', '08', '11', '12', '13', '14'];
		let desktop;
		// What the schedule shows from top to bottom: "day" for a heading, otherwise the number of the clip
		const plan = tab => tab.eval(() => [...document.querySelector('.timeline').children].map(el => (el.matches('h2') ? 'day' : el.querySelector('.row-title').textContent.trim().slice(-2))));
		const times = () => desktop.eval(() => [...document.querySelectorAll('.slot time')].map(el => el.textContent.match(/\d\d:\d\d/g)));
		const target = () => desktop.eval(() => [...document.querySelectorAll('.slot')].findIndex(el => el.classList.contains('drag-preview')));
		const queued = async () => (await api('GET', 'queue')).items.map(({ title }) => title.slice(-2));
		const over = async point => {
			await desktop.mouseMove(point);
			// The rows slide to their place first
			await sleep(220);
		};
		const grab = async n => {
			const { x, y } = await desktop.point('.slot', n, 0.4);
			await desktop.mouseDown({ x, y });
			await desktop.mouseMove({ x: x + 4, y: y + 4 });
			await over({ x: x + 12, y: y + 8 });
		};
		const start = ['day', '03', 'day', ...numbers.slice(1)];

		before(async () => {
			desktop = await browser.newPage();
			await desktop.resize(1440, 1000);
			await desktop.startAtNoon();
			await desktop.goto(`${url}/`);
			await desktop.toFront();
		});
		after(async () => {
			assert.deepEqual(desktop.errors, []);
			await api('DELETE', 'queue');
			await page.toFront();
		});

		it('queues several videos at once, in the order they were picked', async () => {
			await desktop.click('Video');
			await desktop.see('Clip 03');
			await desktop.clickOn('button:has(.mdi-checkbox-multiple-marked)');
			for (const number of numbers) {
				await desktop.fill('Video Name', `Clip ${number}`);
				await desktop.waitFor(`only Clip ${number}`, text => { const items = [...window.e2e.scope().querySelectorAll('.v-virtual-scroll .v-list-item')]; if (items.length !== 1 || !items[0].textContent.includes(text)) return false; items[0].click(); return true; }, `Clip ${number}`);
			}
			await desktop.click('Add Selected Videos');
			await desktop.see('Successfully added 8 videos to queue.');
			assert.deepEqual(await queued(), numbers);
			assert.deepEqual(await plan(desktop), start);
			// It catches the mouse until it has faded out
			await desktop.waitFor('the dialog to be gone', () => !document.querySelector('.v-overlay__scrim'));
		});

		it('moves a video along with the mouse, with times and day headings', async () => {
			const planned = await times();
			await desktop.eval(() => {
				window.slid = 0;
				document.addEventListener('transitionrun', ({ target: el, propertyName }) => { if (propertyName === 'transform' && el.matches('.slot')) window.slid++; });
			});
			await grab(0);
			assert.equal(await desktop.eval(() => getComputedStyle(document.elementFromPoint(700, 40)).cursor), 'grabbing');
			assert.equal(await target(), -1);

			await over(await desktop.point('.slot', 2, 0.4, 0.7));
			assert.equal(await target(), 2);
			const preview = ['day', '04', '06', '03', 'day', ...numbers.slice(3)];
			assert.deepEqual(await plan(desktop), preview);
			const moved = await times();
			assert.equal(moved[0][0], planned[0][0]);
			assert.ok(moved.slice(1).every(([from], i) => from === moved[i][1]), JSON.stringify(moved));
			assert.ok(await desktop.eval(() => window.slid) >= 2, 'the other rows slide');

			await over({ x: 700, y: 40 });
			assert.equal(await target(), -1);
			assert.deepEqual([await plan(desktop), await times()], [start, planned]);

			const third = await desktop.point('.slot', 2, 0.4, 0.8);
			await over(third);
			await desktop.mouseUp(third);
			await desktop.see('Moved video from position 1 to 3.');
			assert.deepEqual(await plan(desktop), preview);
			assert.deepEqual(await queued(), ['04', '06', '03', ...numbers.slice(3)]);

			await grab(2);
			const first = await desktop.point('.slot', 0, 0.4);
			await over(first);
			await desktop.mouseUp(first);
			await desktop.see('Moved video from position 3 to 1.');
			assert.deepEqual([await plan(desktop), await queued()], [start, numbers]);
		});

		it('goes one way while the mouse does, and Escape puts everything back', async () => {
			await grab(0);
			const [from, to] = [await desktop.point('.slot', 0, 0.4), await desktop.point('.slot', 5, 0.4)];
			const seen = [];
			for (let i = 1; i <= 40; i++) {
				await desktop.mouseMove({ x: from.x, y: from.y + (to.y - from.y) * i / 40 });
				await sleep(25);
				seen.push(Math.max(0, await target()));
			}
			assert.ok(seen.every((n, i) => !i || n >= seen[i - 1]) && seen.at(-1) >= 4, seen.join());

			await desktop.press('Escape');
			await desktop.waitFor('the drag to end', () => !document.documentElement.classList.contains('is-dragging'));
			assert.deepEqual([await plan(desktop), await target()], [start, -1]);
			await desktop.mouseUp(to);
			await sleep(200);
			assert.deepEqual(await queued(), numbers);
		});

		it('scrolls along at the edge of the window', async () => {
			await desktop.resize(1440, 560);
			await sleep(300);
			await grab(0);
			for (let i = 0; i < 12; i++) {
				await desktop.mouseMove({ x: 600, y: 530 + i % 2 * 6 });
				await sleep(100);
			}
			await desktop.waitFor('the last place', n => document.querySelectorAll('.slot')[n].classList.contains('drag-preview'), numbers.length - 1);
			assert.ok(await desktop.eval(() => document.querySelector('.v-main__scroller').scrollTop) > 100);
			await desktop.press('Escape');
			await desktop.mouseUp({ x: 600, y: 530 });
		});

		it('has buttons instead of dragging on a phone', async () => {
			const phone = await browser.newPage();
			await phone.usePhone();
			await phone.startAtNoon();
			await phone.goto(`${url}/`);
			assert.equal(await phone.eval(() => document.querySelectorAll('.drag-row').length), 0);
			const disabled = label => phone.eval(name => [...document.querySelectorAll(`[aria-label="${name}"]`)].flatMap((el, i) => (el.disabled ? [i] : [])), label);
			assert.deepEqual([await disabled('Move up'), await disabled('Move down')], [[0], [numbers.length - 1]]);

			const press = (n, label) => phone.eval((i, name) => document.querySelectorAll(`[aria-label="${name}"]`)[i].click(), n, label);
			await press(0, 'Move down');
			await phone.see('Moved video from position 1 to 2.');
			assert.deepEqual((await queued()).slice(0, 3), ['04', '03', '06']);
			await press(1, 'Move up');
			await phone.see('Moved video from position 2 to 1.');
			assert.deepEqual(await plan(phone), start);
			assert.deepEqual(phone.errors, []);
		});
	});

	it('moves games with the mouse, but not during a search', async () => {
		const titles = async () => (await api('GET', 'games')).map(({ title }) => title);
		assert.deepEqual(await titles(), ['Always On', 'Retro']);
		await page.goto(`${url}/games`);
		await page.clickOn('button.v-btn:has(.mdi-view-list)');
		await page.see('Twitch ID 27284');

		await pickUp(0);
		const second = await row(1);
		await page.mouseMove(second);
		await previewAt(1);
		await page.mouseUp(second);
		await page.see('Game moved successfully.');
		assert.deepEqual(await titles(), ['Retro', 'Always On']);
		await page.reload();
		assert.deepEqual(await rowTitles(), ['Retro', 'Always On']);

		// Both titles contain an o, and still nothing moves
		await page.fill('Search games', 'o');
		await page.waitFor('dragging to stop', () => !document.querySelector('.drag-row'));
		assert.equal((await rowTitles()).length, 2);
		await pickUp(0);
		const other = await row(1);
		await page.mouseMove(other);
		await sleep(400);
		await page.mouseUp(other);
		assert.deepEqual(await titles(), ['Retro', 'Always On']);

		await page.fill('Search games', '');
		await page.waitFor('dragging to work again', () => document.querySelectorAll('.drag-row').length === 2);
		await page.clickOn('button.v-btn:has(.mdi-view-grid)');
		await page.resize(1600, 1100);
	});

	it('plays the queue in the player and obeys the dashboard', async () => {
		await api('PUT', 'queue/video', { videoId: (await api('GET', 'videos')).find(({ title }) => title === 'Clip 05').id });
		await page.goto(`${url}/`);
		await page.see('Clip 02');
		await page.see('Clip 05');
		const playerButton = icon => page.waitFor(`an enabled ${icon} button`, name => { const el = document.querySelector(`.${name}`)?.closest('button'); if (!el || el.disabled || el.classList.contains('v-btn--loading')) return false; el.click(); return true; }, icon);

		const player = await browser.newPage();
		await player.goto(`${url}/video`);
		const playing = () => player.waitFor('the video to play', () => { const video = document.querySelector('video'); return video && !video.paused && video.currentTime > 0.3; });
		await playing();
		await player.see('Want to show this player on your stream?');
		await player.click('No thanks');

		await playerButton('mdi-pause');
		await player.waitFor('the player to pause', () => document.querySelector('video').paused);
		await page.toFront();
		await page.waitFor('the focused slider', () => { const el = document.querySelector('.seek-times').parentElement.querySelector('[role="slider"]'); el.focus(); return !el.closest('.v-input--disabled') && el.ariaLabel === 'Position' && document.activeElement === el; });
		await page.press('ArrowRight');
		await player.waitFor('the player to jump to a full second', () => { const { currentTime } = document.querySelector('video'); return currentTime > 0 && Number.isInteger(currentTime); });
		await player.toFront();
		await playerButton('mdi-play');
		await playing();

		const source = await player.eval(() => document.querySelector('video').src);
		await playerButton('mdi-skip-next');
		await player.waitFor('the next video', old => document.querySelector('video').src !== old, source);
		await playing();
		assert.equal((await api('GET', 'history')).items[0].title, 'Clip 05');

		await player.waitFor('the video beside the sidebar', videoFits, '.sidebar');
		await player.eval(pressK);
		await player.waitFor('the video to cover the window', videoFits);
		// The choice is saved, so later tests need the sidebar back
		await player.eval(pressK);
		await player.waitFor('the sidebar to return', videoFits, '.sidebar');
		assert.deepEqual(player.errors, []);
	});

	it('skips a local video whose file was deleted', async () => {
		const videos = await api('GET', 'videos');
		for (const title of ['Clip 09', 'Clip 10']) await api('PUT', 'queue/video', { videoId: videos.find(video => video.title === title).id });
		const current = async () => (await api('GET', 'queue')).current_video;
		while ((await current()).title !== 'Clip 09') await api('POST', 'queue/next', { playId: (await current()).play_id });
		// Only now, since the server does not even start a video without a file
		fs.rmSync(path.join(library, 'Clip 09.webm'));

		const player = await browser.newPage();
		await player.goto(`${url}/video`);
		await player.waitFor('the next video to play', () => { const video = document.querySelector('video'); return video && !video.paused && video.currentTime > 0.3; });
		assert.equal((await current()).title, 'Clip 10');
	});

	it('plays with a player link alone, and shows nothing but the video', async () => {
		const confirmAll = () => { window.confirm = () => true; };
		await page.goto(`${url}/settings?tab=obs`);
		await page.eval(confirmAll);
		await page.click('Create player link');
		assert.equal(await page.value('Player link'), `${url}/video?key=••••••••`);
		await toggleKey('Player link');
		await page.waitFor('the key', () => !window.e2e.field('Player link').value.includes('•'));
		const link = await page.value('Player link');
		assert.ok(link.startsWith(`${url}/video?key=`), link);
		await toggleKey('Player link');
		await page.waitFor('the hidden key', () => window.e2e.field('Player link').value.includes('•'));

		const [href, dragged] = await page.eval(() => {
			const button = window.e2e.button('Drag me into OBS');
			const dataTransfer = new DataTransfer();
			button.dispatchEvent(new DragEvent('dragstart', { dataTransfer }));
			return [button.href, dataTransfer.getData('text/uri-list')];
		});
		assert.equal(href, `${url}/video`);
		assert.equal(dragged, `${link}&layer-name=Always%20On%20TV&layer-width=1920&layer-height=1080`);

		// As on http://192.168.1.50:8085, where browsers have no navigator.clipboard
		await page.eval(() => {
			Object.defineProperty(navigator, 'clipboard', { value: undefined });
			document.addEventListener('copy', () => { window.copied = document.activeElement.value; });
		});
		// Browsers copy only after a real click
		const copyButton = await page.eval(() => {
			const button = window.e2e.button('Copy');
			button.scrollIntoView({ block: 'center' });
			const { x, y, width, height } = button.getBoundingClientRect();
			return { x: x + width / 2, y: y + height / 2 };
		});
		await page.mouseDown(copyButton);
		await page.mouseUp(copyButton);
		assert.equal(await page.waitFor('the copied link', () => window.copied), link);
		await page.see('Copied.');
		await toggleKey('Player link');

		const obs = await launchBrowser(browserPath, path.join(tmpDir, 'obs-profile'));
		try {
			const player = await obs.newPage();
			await player.beforeLoad(() => {
				window.seen = [];
				new MutationObserver(() => {
					for (const selector of ['.sidebar', '.topbar', '.bottombar', '.login', '.v-snackbar', 'video[controls]']) {
						if (document.querySelector(selector)) window.seen.push(selector);
					}
				}).observe(document, { subtree: true, childList: true, attributes: true });
			});
			const plays = async () => {
				await player.waitFor('the video to play', () => { const video = document.querySelector('video'); return video && !video.paused && video.currentTime > 0.3; });
				assert.deepEqual(await player.eval(() => [window.seen, localStorage.length]), [[], 0]);
				assert.ok(await player.eval(videoFits));
			};
			await player.goto(link);
			await plays();
			await player.reload();
			await plays();

			await player.eval(pressK);
			await player.waitFor('the sidebar', videoFits, '.sidebar');
			assert.equal(await player.eval(() => localStorage.length), 0);
			await player.click('Settings');
			await player.see('Enter the web password to continue.');
			await player.goto(`${url}/video`);
			await player.see('Enter the web password to continue.');

			await player.goto(link);
			await plays();
			await page.click('New link');
			await player.see('This player link is no longer valid.');
			assert.equal(await player.eval(() => document.querySelector('video')), null);
			await player.reload();
			await player.see('This player link is no longer valid.');
			await page.waitFor('the new link', old => window.e2e.field('Player link').value !== old, link);
			await player.goto(await page.value('Player link'));
			await plays();

			await page.click('Delete link');
			await player.see('This player link is no longer valid.');
			await page.see('Create player link');
			assert.deepEqual(player.errors, []);
		} finally {
			await obs.close();
		}
	});

	it('writes what the player shows into the files and the web address, with the original date', async () => {
		const info = name => path.join(tmpDir, 'Server', 'data', 'stream-info', name);
		const read = name => { try { return fs.readFileSync(info(name), 'utf8'); } catch { return null; } };
		const until = async (what, check) => {
			for (let i = 0; i < 200; i++) {
				if (await check()) return;
				await sleep(50);
			}
			throw new Error(`Timed out waiting for ${what}`);
		};

		await page.toFront();
		await page.goto(`${url}/settings?tab=stream-info`);
		for (const label of ['Write text files', 'Web address']) {
			await page.toggle(label);
		}
		await page.see('Save to get the address.');
		await page.click('Save');
		assert.equal(await page.value('Address'), `${url}/api/stream-info?key=••••••••`);
		await toggleKey('Address');
		await page.waitFor('the key', () => !window.e2e.field('Address').value.includes('•'));
		const address = await page.value('Address');
		assert.equal(await page.value('Folder'), path.dirname(info('title.txt')));

		const player = await browser.newPage();
		await player.goto(`${url}/video`);
		await player.waitFor('the video to play', () => { const video = document.querySelector('video'); return video && !video.paused && video.currentTime > 0.3; });
		const { current_video } = await api('GET', 'queue');
		await until('the title', () => read('title.txt') === current_video.title);
		const firstTime = read('elapsed.txt');
		await until('the time to go on', () => read('elapsed.txt') !== firstTime);
		assert.match(read('elapsed.txt'), /^0:\d\d$/);

		await page.toFront();
		await page.goto(`${url}/videos`);
		await page.fill('Search', current_video.title);
		await page.clickOn('.mdi-pencil-outline');
		await page.type('Original date', '14032016');
		await page.see('14 Mar 2016. When this was');
		await page.click('Save');
		await page.see('Successfully edited video.');
		await until('the date', () => read('recorded.txt') === '14 Mar 2016');
		const answer = await (await fetch(address)).json();
		assert.deepEqual([answer.current.title, answer.current.recorded_at, answer.current.recorded_at_is_manual], [current_video.title, '2016-03-14', true]);
		assert.equal(await (await fetch(address.replace('?', '/recorded?'))).text(), '14 Mar 2016');

		// Empty again, once the dialog has faded out
		await page.waitFor('the dialog to close', () => !document.querySelector('.v-date-input'));
		await page.clickOn('.mdi-pencil-outline');
		await page.waitFor('the saved date', () => window.e2e.field('Original date')?.value === '14/03/2016');
		await page.fill('Original date', '');
		await page.click('Save');
		await until('the empty date', () => read('recorded.txt') === '');

		await player.goto(`${url}/settings`);
		assert.deepEqual([...page.errors, ...player.errors], []);
	});

	it('uses the chosen formats everywhere at once, also in the calendar', async () => {
		const queued = (await api('GET', 'videos')).find(({ title }) => title === 'Clip 05');
		// The dashboard starts the first one if nothing is playing
		for (let i = 0; i < 2; i++) await api('PUT', 'queue/video', { videoId: queued.id });
		const watcher = await browser.newPage();
		await watcher.toFront();
		await watcher.goto(`${url}/`);
		await watcher.waitFor('the queue', () => document.querySelector('.slot time'));
		const start = () => watcher.eval(() => window.e2e.text(document.querySelector('.slot time')));
		assert.match(await start(), /^\d\d:\d\dto \d\d:\d\d$/);

		await page.toFront();
		await page.goto(`${url}/settings?tab=formats`);
		for (const [label, option] of [['Date format', 'Mar 14, 2016'], ['Clock', '12 hours (9:45 PM)'], ['First day of the week', 'Sunday']]) {
			await page.waitFor(label, l => { const el = window.e2e.field(l)?.closest('.v-field'); el?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); return Boolean(el); }, label);
			await page.click(option);
		}
		await page.click('Save');
		await page.see('Successfully updated settings.');
		// Without a reload
		await watcher.toFront();
		await watcher.waitFor('the other clock', () => /^\d{1,2}:\d\d [AP]Mto \d{1,2}:\d\d [AP]M$/.test(window.e2e.text(document.querySelector('.slot time'))));
		await watcher.waitFor('the month first', () => /^\w+day, \w+ \d+$/.test(window.e2e.text(document.querySelector('.timeline h2'))));

		await page.toFront();
		await page.goto(`${url}/videos`);
		await page.fill('Search', 'Clip 05');
		await page.gone('Clip 06');
		await page.clickOn('.mdi-pencil-outline');
		await page.type('Original date', '03142016');
		await page.press('Enter');
		await page.waitFor('the calendar', () => document.querySelector('.v-date-picker-month__day--selected'));
		const weekday = await page.eval(() => document.querySelector('.v-date-picker-month__weekday').textContent.trim());
		assert.match(weekday, /^S/);
		await page.waitFor('the 31st', () => { const el = document.querySelector('button[data-v-date="2016-03-31"]'); el?.click(); return Boolean(el); });
		await page.waitFor('the picked date', () => window.e2e.field('Original date').value === '03/31/2016');
		await page.click('Save');
		await page.see('Successfully edited video.');
		assert.equal((await api('GET', 'videos')).find(({ id }) => id === queued.id).recorded_at, '2016-03-31');
		assert.deepEqual([...page.errors, ...watcher.errors], []);

		await api('DELETE', 'queue');
		await api('POST', 'settings', { formats: { date: 'D MMM YYYY', clock: '24h', week_start: 1 } });
	});

	it('saves settings only when something changed, and keeps the session after a password change', async () => {
		await page.goto(`${url}/settings`);
		await page.see('Settings');
		const canSave = () => page.eval(() => Boolean(window.e2e.button('Save')));
		await page.waitFor('the settings', () => window.e2e.visible(document.querySelector('.v-tab')));
		await sleep(300);
		assert.equal(await canSave(), false);

		await page.waitFor('the local media tab', () => { const el = [...document.querySelectorAll('.v-tab')].find(tab => /local/i.test(tab.textContent)); el?.click(); return Boolean(el); });
		assert.equal(await page.value('Path 1'), library);
		await page.fill('Path 1', '/somewhere/else');
		await page.waitFor('Save to be enabled', () => window.e2e.button('Save'));
		await page.fill('Path 1', library);
		await page.waitFor('Save to be disabled', () => !window.e2e.button('Save'));

		await page.waitFor('the security tab', () => { const el = [...document.querySelectorAll('.v-tab')].find(tab => /security|password/i.test(tab.textContent)); el?.click(); return Boolean(el); });
		password = 'changed; ещё 🔒';
		await page.fill('New Password', password);
		await page.click('Save');
		await page.see('Successfully updated settings.');

		await page.reload();
		await page.see('Settings');
		await page.gone('Enter the web password');
		assert.equal(await page.eval(() => decodeURIComponent(document.cookie.match(/password=([^;]*)/)[1])), password);
	});

	it('asks before unsaved settings are lost', async () => {
		const tab = await browser.newPage();
		await tab.toFront();
		await tab.goto(`${url}/playlists`);
		const open = async () => {
			await tab.click('Settings');
			await tab.waitFor('the settings', () => document.querySelector('.save-bar') && !document.querySelector('.save-bar .v-btn--loading'));
		};
		const quit = () => tab.waitFor('the videos link', () => { const el = [...document.querySelectorAll('.sidebar .v-list-item')].find(item => window.e2e.text(item) === 'Videos'); el?.click(); return Boolean(el); });
		const isAt = route => tab.waitFor(route, target => location.pathname === target && window.e2e.scope() === document, route);
		const change = () => tab.waitFor('a checkbox', () => { const el = document.querySelector('[data-tab="playback"] .v-checkbox input'); el?.click(); return Boolean(el); });

		await open();
		await change();
		await quit();
		await tab.see('Leave without saving?');
		await tab.click('Stay');
		await isAt('/settings');
		await tab.see('Unsaved changes');

		await tab.eval(() => history.back());
		await tab.see('Leave without saving?');
		await tab.click('Leave');
		await isAt('/playlists');

		// A player link is saved at once. It is no unsaved change, and keeps those that are there.
		const openObs = () => tab.click('OBS Setup');
		const hasUnsaved = () => tab.eval(() => document.querySelector('.save-bar').textContent.includes('Unsaved changes'));
		await open();
		await openObs();
		await tab.click('Create player link');
		await tab.see('Player link created.');
		assert.equal(await hasUnsaved(), false);
		await change();
		await tab.see('Unsaved changes');
		await tab.click('Delete link');
		await tab.see('Player link deleted.');
		assert.equal(await hasUnsaved(), true);
		await change();
		await tab.gone('Unsaved changes');
		await quit();
		await isAt('/videos');

		// Chrome only asks on pages that were used
		await open();
		await change();
		await tab.press('Shift');
		await tab.mouseDown({ x: 1, y: 1 });
		await tab.mouseUp({ x: 1, y: 1 });
		await tab.reload();
		assert.deepEqual(tab.dialogs, ['confirm', 'beforeunload']);
		assert.deepEqual(tab.errors, []);
		await page.toFront();
	});

	const checkSearch = async tab => {
		await tab.goto(`${url}/settings`);
		// Makes the page longer than the window
		for (const label of ['Restart the stream on a schedule', 'Switch the scene when videos stop playing']) {
			await tab.toggle(label);
		}
		await tab.waitFor('the missing scene name', () => document.querySelector('.save-bar').textContent.includes('A value is missing under Stream Automation'));
		// The last and the first setting of the longest tab, and one in another tab
		for (const text of ['switch back automatically', 'let alwaysontv control', 'password to open', 'e']) {
			await tab.fill('Search settings', text);
			await tab.waitFor(`the match for "${text}" between the bars`, words => {
				const box = selector => document.querySelector(selector).getBoundingClientRect();
				const match = [...document.querySelectorAll('.setting-item--match')].find(window.e2e.visible);
				if (!match?.textContent.toLowerCase().includes(words)) return false;
				const { top, bottom, left, width } = match.getBoundingClientRect();
				return top >= box('.search-bar').bottom && bottom <= box('.save-bar').top && match.contains(document.elementFromPoint(left + width / 2, top + 8));
			}, text);
		}
	};

	it('scrolls to the setting that a search finds', async () => {
		// Chrome draws no frames in a tab behind another one, and the hint changes with a transition
		const tab = await browser.newPage();
		await checkSearch(tab);
		assert.deepEqual(tab.errors, []);
	});

	const checkLayout = async () => {
		for (const route of ['', 'playlists', 'playlists/random', 'videos', 'games', 'settings', 'video']) {
			await page.goto(`${url}/${route}`);
			const layout = await page.eval(() => {
				const { scrollHeight, clientHeight, scrollWidth, clientWidth } = document.documentElement;
				const wide = [...document.querySelectorAll('.v-main *')].filter(el => window.e2e.visible(el) && !el.closest('.v-slide-group') && el.getBoundingClientRect().right > innerWidth + 1);
				return { down: scrollHeight - clientHeight, sideways: scrollWidth - clientWidth, wide: wide.map(el => el.className) };
			});
			assert.deepEqual(layout, { down: 0, sideways: 0, wide: [] }, `/${route}`);
		}
	};

	it('never scrolls the page itself, only the area between the bars', checkLayout);

	it('fits on a phone and offers every action without a mouse', async () => {
		await page.usePhone();
		await checkLayout();

		await page.goto(`${url}/videos`);
		await page.clickOn('[aria-label="Actions"]');
		await page.waitFor('the edit entry', () => { const el = [...document.querySelectorAll('.sheet .v-list-item')].find(item => item.textContent.includes('Edit Video')); el?.click(); return Boolean(el); });
		await page.see('New Title');
		assert.equal(await page.eval(() => document.querySelector('.v-dialog.v-overlay--active .v-card').getBoundingClientRect().right <= innerWidth), true);
	});

	it('opens the actions of a video and the page of a playlist with a tap', async () => {
		await page.goto(`${url}/videos`);
		await page.clickOn('button.v-btn:has(.mdi-view-grid)');
		await page.clickOn('.card-grid .v-img');
		await page.waitFor('the sheet', () => document.querySelector('.sheet .v-list-item-title'));
		assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.sheet .v-list-item-title')].map(window.e2e.text)), ['Queue Video', 'Add To Playlist', 'Edit Video', 'Delete Video']);

		await page.goto(`${url}/playlists`);
		await page.waitFor('the playlist card', () => { const card = [...document.querySelectorAll('.card-grid .v-card')].find(el => el.textContent.includes('Late night')); card?.querySelector('.v-img').click(); return Boolean(card); });
		await page.waitFor('the playlist', () => /^\/playlists\/\d+$/.test(location.pathname));
		await page.see('Estimated length');
	});

	it('moves videos in a playlist with buttons on a phone', async () => {
		const { id } = (await api('GET', 'playlists')).find(({ title }) => title === 'Late night');
		const order = async () => (await api('GET', `playlists/id/${id}`)).videos.map(video => video.id);
		const [first, second, ...rest] = await order();
		await page.goto(`${url}/playlists/${id}`);
		assert.equal(await page.eval(() => document.querySelector('.drag-row')), null);
		assert.equal(await page.eval(() => document.querySelector('[aria-label="Move up"]').disabled), true);
		await page.clickOn('[aria-label="Move down"]');
		await page.see('Moved video from position 1 to 2.');
		assert.deepEqual(await order(), [second, first, ...rest]);
		await page.clickOn('[aria-label="Move up"]:not(:disabled)');
		await page.see('Moved video from position 2 to 1.');
		assert.deepEqual(await order(), [first, second, ...rest]);
	});

	it('scrolls to the setting that a search finds on a phone', () => checkSearch(page));

	it('reaches every page and link on a phone', async () => {
		await page.goto(`${url}/`);
		for (const [title, route] of [['Playlists', '/playlists'], ['Videos', '/videos'], ['Games', '/games'], ['Settings', '/settings'], ['Dashboard', '/']]) {
			await page.waitFor(`${title} in the bottom bar`, name => {
				const el = [...document.querySelectorAll('.bottombar .v-btn')].find(button => window.e2e.text(button) === name);
				const { left, top, width, height } = el.getBoundingClientRect();
				if (!el.contains(document.elementFromPoint(left + width / 2, top + height / 2))) return false;
				el.click();
				return true;
			}, title);
			await page.waitFor(route, target => location.pathname === target, route);
		}

		await page.clickOn('[aria-label="More"]');
		await page.see('Video Player');
		assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.v-menu .v-list-item')].map(el => [window.e2e.text(el), el.href])), [
			['Video Player', `${url}/video`],
			['Guide', 'https://themeathon.github.io/AlwaysOnTV/'],
			['Help & Discussions', 'https://github.com/Themeathon/AlwaysOnTV/discussions'],
			['Support us on Ko-fi', 'https://ko-fi.com/alwaysontv'],
		]);
		await page.click('Video Player');
		await page.waitFor('the player', () => location.pathname === '/video' && document.querySelector('video'));
	});

	it('fits the video between the bars of a phone, and on the whole screen without them', async () => {
		await page.goto(`${url}/video`);
		await page.waitFor('the video between the bars', videoFits, '.topbar', '.bottombar');
		await page.eval(pressK);
		await page.waitFor('the video to cover the screen', videoFits);
		await page.eval(pressK);
		await page.waitFor('the bars to return', videoFits, '.topbar', '.bottombar');
	});

	it('ran without errors in the page', () => {
		assert.deepEqual(page.errors, []);
	});
});
