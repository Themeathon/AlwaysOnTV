import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';

const NAMES = ['chromium', 'chromium-browser', 'google-chrome-stable', 'google-chrome'];

export function findBrowser() {
	if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
	return (process.env.PATH || '').split(path.delimiter)
		.flatMap(dir => NAMES.map(name => path.join(dir, name)))
		.find(file => fs.existsSync(file));
}

// Runs in the page. Only looks at what the user can reach: the topmost open dialog, or else the page
const PAGE_HELPERS = `window.e2e = {
	visible: el => el.getClientRects().length > 0 && !el.closest('[inert]') && getComputedStyle(el).visibility !== 'hidden',
	text: el => el.textContent.trim().replace(/\\s+/g, ' '),
	scope: () => [...document.querySelectorAll('.v-dialog.v-overlay--active')].at(-1) ?? document,
	button: text => [...e2e.scope().querySelectorAll('button, a.v-btn, .v-list-item, .v-tab, .v-expansion-panel-title')].find(el => e2e.visible(el) && !el.disabled && e2e.text(el) === text),
	field: label => [...e2e.scope().querySelectorAll('.v-input')].filter(e2e.visible).find(el => [...el.querySelectorAll('label')].some(l => e2e.text(l) === label))?.querySelector('input, textarea'),
};`;

// Without a screen the browser reports no mouse, and the page would show its touch version
const MOUSE = '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4';

// A small Chrome DevTools Protocol client, enough to use the web interface like a person would
export async function launchBrowser(binary, profileDir) {
	const child = spawn(binary, [
		'--headless=new', MOUSE, '--no-sandbox', '--remote-debugging-port=0', `--user-data-dir=${profileDir}`,
		'--window-size=1600,1100', '--autoplay-policy=no-user-gesture-required', '--mute-audio', 'about:blank',
	], { stdio: ['ignore', 'ignore', 'pipe'] });

	const endpoint = await new Promise((resolve, reject) => {
		let output = '';
		child.stderr.on('data', data => {
			output += data;
			const match = output.match(/ws:\/\/\S+/);
			if (match) resolve(match[0]);
		});
		child.once('error', reject);
		child.once('exit', () => reject(new Error(`The browser did not start: ${output}`)));
	});

	const ws = new WebSocket(endpoint);
	await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });

	let lastId = 0;
	const pending = new Map();
	const pages = new Map();
	const send = (method, params = {}, sessionId = undefined) => new Promise((resolve, reject) => {
		const id = ++lastId;
		pending.set(id, { resolve, reject, method });
		ws.send(JSON.stringify({ id, method, params, sessionId }));
	});
	ws.onmessage = ({ data }) => {
		const message = JSON.parse(data);
		if (!message.id) return pages.get(message.sessionId)?.onEvent(message);
		const { resolve, reject, method } = pending.get(message.id);
		pending.delete(message.id);
		if (message.error) reject(new Error(`${method}: ${message.error.message}`));
		else resolve(message.result);
	};

	return {
		async newPage() {
			const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
			const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
			const command = (method, params) => send(method, params, sessionId);
			const mocks = [];
			const inFlight = new Set();

			// Views attach their listeners after their first requests, so a click right after loading would be too early
			const settle = async () => {
				for (let quiet = 0, i = 0; quiet < 3 && i < 40; i++) {
					await sleep(50);
					quiet = inFlight.size ? 0 : quiet + 1;
				}
			};

			const page = {
				errors: [],
				requests: [],
				dialogs: [],

				onEvent({ method, params }) {
					if (method === 'Runtime.exceptionThrown') page.errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
					// The browser's own questions, such as the one before a reload, stop the page until they are answered
					if (method === 'Page.javascriptDialogOpening') {
						page.dialogs.push(params.type);
						command('Page.handleJavaScriptDialog', { accept: true });
					}
					if (method === 'Network.requestWillBeSent') {
						page.requests.push(`${params.request.method} ${new URL(params.request.url).pathname}`);
						// Requests cut off by a reload never report an end
						if (params.type === 'Document') inFlight.clear();
						if (params.request.url.includes('/api/')) inFlight.add(params.requestId);
					}
					if (method === 'Network.loadingFinished' || method === 'Network.loadingFailed') inFlight.delete(params.requestId);
					if (method === 'Fetch.requestPaused') {
						const mock = mocks.find(({ url }) => params.request.url.endsWith(url));
						command('Fetch.fulfillRequest', {
							requestId: params.requestId,
							responseCode: 200,
							responseHeaders: [{ name: 'content-type', value: 'application/json' }],
							body: btoa(JSON.stringify({ status: 'success', data: mock.data })),
						});
					}
				},

				async mock(url, data) {
					mocks.push({ url, data });
					await command('Fetch.enable', { patterns: mocks.map(mock => ({ urlPattern: `*${mock.url}` })) });
				},

				async eval(fn, ...args) {
					const { result, exceptionDetails } = await command('Runtime.evaluate', {
						expression: `(${fn})(...${JSON.stringify(args)})`,
						awaitPromise: true,
						returnByValue: true,
					});
					if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
					return result.value;
				},

				async waitFor(what, fn, ...args) {
					for (let i = 0; i < 200; i++) {
						const value = await page.eval(fn, ...args).catch(() => null);
						if (value) return value;
						await sleep(50);
					}
					const shown = await page.eval(() => window.e2e.text(document.body)).catch(() => '');
					throw new Error(`Timed out waiting for ${what}. The page shows: ${shown.slice(0, 1500)}`);
				},

				// Chrome draws no frames in a tab behind another one, and menus and dragged rows wait for a frame
				toFront: () => command('Page.bringToFront'),
				resize: (width, height) => command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }),

				// A real mouse, unlike click(). Needs toFront() first.
				mouseDown: ({ x, y }) => command('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 }),
				mouseMove: ({ x, y }) => command('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 }),
				mouseUp: ({ x, y }) => command('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 }),
				// A point in the nth element; (0.5, 0.5) is its middle
				point: (selector, n = 0, right = 0.5, down = 0.5) => page.eval((s, i, r, d) => {
					const { left, top, width, height } = document.querySelectorAll(s)[i].getBoundingClientRect();
					return { x: left + width * r, y: top + height * d };
				}, selector, n, right, down),
				press: async key => {
					await command('Input.dispatchKeyEvent', { type: 'keyDown', key });
					await command('Input.dispatchKeyEvent', { type: 'keyUp', key });
				},

				// Runs in every new page before its own code
				beforeLoad: fn => command('Page.addScriptToEvaluateOnNewDocument', { source: `(${fn})()` }),

				// The clock starts at noon with every page, so no test runs over midnight
				startAtNoon: () => command('Page.addScriptToEvaluateOnNewDocument', { source: `{
					const now = Date.now.bind(Date);
					const offset = new Date().setHours(12, 0, 5, 0) - now();
					Date.now = () => now() + offset;
				}` }),

				async usePhone() {
					await page.toFront();
					await command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
					await command('Emulation.setTouchEmulationEnabled', { enabled: true });
					await command('Emulation.setEmulatedMedia', { features: [{ name: 'hover', value: 'none' }] });
				},

				async goto(url) {
					await command('Page.navigate', { url });
					await page.waitFor(`${url} to load`, target => location.href === target && document.readyState === 'complete' && document.querySelector('#app')?.children.length > 0, url);
					await settle();
				},

				reload: async () => {
					await page.eval(() => { window.stale = true; });
					await command('Page.reload');
					await page.waitFor('the reload', () => !window.stale && document.readyState === 'complete');
					await settle();
				},

				see: text => page.waitFor(`text "${text}"`, t => [...document.querySelectorAll('body *')].some(el => el.childElementCount === 0 && window.e2e.visible(el) && window.e2e.text(el).includes(t)), text),
				gone: text => page.waitFor(`text "${text}" to disappear`, t => ![...document.querySelectorAll('body *')].some(el => el.childElementCount === 0 && window.e2e.visible(el) && window.e2e.text(el).includes(t)), text),

				click: text => page.waitFor(`button "${text}"`, t => { const el = window.e2e.button(t); el?.click(); return Boolean(el); }, text),
				clickOn: selector => page.waitFor(selector, s => { const el = [...window.e2e.scope().querySelectorAll(s)].find(window.e2e.visible); el?.click(); return Boolean(el); }, selector),

				toggle: label => page.waitFor(`the switch "${label}"`, text => {
					const input = [...document.querySelectorAll('.v-switch')].find(el => !el.closest('[inert]') && el.textContent.includes(text))?.querySelector('input');
					input?.click();
					return Boolean(input);
				}, label),

				fill: (label, text) => page.waitFor(`field "${label}"`, (l, t) => {
					const el = window.e2e.field(l);
					if (!el || el.disabled) return false;
					Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, t);
					el.dispatchEvent(new Event('input', { bubbles: true }));
					return true;
				}, label, text),
				// Real keys, for fields that format the text while someone types. Replaces what is in the field.
				async type(label, text) {
					await page.waitFor(`field "${label}"`, l => { const el = window.e2e.field(l); el?.focus(); el?.select(); return Boolean(el); }, label);
					for (const key of text) {
						await command('Input.dispatchKeyEvent', { type: 'keyDown', key, text: key });
						await command('Input.dispatchKeyEvent', { type: 'keyUp', key });
					}
				},
				value: label => page.waitFor(`field "${label}"`, l => window.e2e.field(l)?.value, label),

				async upload(label, file) {
					await page.waitFor(`field "${label}"`, l => Boolean(window.e2e.field(l)), label);
					const { result } = await command('Runtime.evaluate', { expression: `e2e.field(${JSON.stringify(label)})` });
					await command('DOM.setFileInputFiles', { files: [file], objectId: result.objectId });
				},

				async screenshot(file) {
					const { data } = await command('Page.captureScreenshot');
					fs.writeFileSync(file, data, 'base64');
				},
			};
			pages.set(sessionId, page);

			await command('Page.enable');
			await command('Runtime.enable');
			await command('Network.enable');
			await command('Page.addScriptToEvaluateOnNewDocument', { source: PAGE_HELPERS });
			return page;
		},

		async close() {
			const exited = new Promise(resolve => { child.once('exit', resolve); });
			await send('Browser.close').catch(() => child.kill());
			await exited;
		},
	};
}
