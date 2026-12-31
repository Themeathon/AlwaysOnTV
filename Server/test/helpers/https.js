import http from 'node:http';
import https from 'node:https';

// Sends every https request of the app to `respond(request)` instead of the internet.
// request: { method, host, path, headers, body }; respond returns { status = 200, json }.
export async function interceptHttps(respond) {
	const requests = [];
	const server = http.createServer(async (req, res) => {
		let body = '';
		for await (const chunk of req) body += chunk;

		const request = { method: req.method, host: req.headers['x-test-host'], path: req.url, headers: req.headers, body };
		requests.push(request);

		const { status = 200, json } = await respond(request);
		res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(json));
	});
	await new Promise(resolve => { server.listen(0, '127.0.0.1', resolve); });

	const original = https.request;
	https.request = (url, options, callback) => http.request(
		`http://127.0.0.1:${server.address().port}${url.pathname}${url.search}`,
		{ ...options, agent: undefined, headers: { ...options.headers, 'x-test-host': url.host } },
		callback,
	);

	return {
		requests,
		stop() {
			https.request = original;
			server.closeAllConnections();
			server.close();
		},
	};
}
