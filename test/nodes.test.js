const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const { test } = require('node:test');
const { Pudding } = require('../dist/nodes/Pudding/Pudding.node.js');
const { PuddingTrigger } = require('../dist/nodes/PuddingTrigger/PuddingTrigger.node.js');

/** Runs the node once with `params`, answering its calls from `answers` ("METHOD /path" → data). */
async function run(params, answers) {
	const calls = [];
	const context = {
		getInputData: () => [{ json: {} }],
		getNodeParameter: (name, _i, fallback) => params[name] ?? fallback,
		getNode: () => ({ id: 'n', name: 'Pudding' }),
		getExecutionId: () => '7',
		continueOnFail: () => false,
		getCredentials: async () => ({ baseUrl: 'https://api.example.com/' }),
		helpers: {
			httpRequestWithAuthentication: async (_credential, request) => {
				calls.push(request);
				const answer = answers[`${request.method} ${request.url.replace('https://api.example.com/api/v1', '')}`];
				return typeof answer === 'function' ? answer(request) : { data: answer };
			},
		},
	};
	const [items] = await new Pudding().execute.call(context);
	return { calls, rows: items.map((item) => item.json) };
}

test('creates or updates a contact, with custom fields as an object', async () => {
	const { calls } = await run(
		{ resource: 'contact', operation: 'upsert', email: 'a@example.com', additionalFields: { customFields: '{"tier":"gold"}' } },
		{ 'POST /contacts/upsert': { id: 'c1' } },
	);
	assert.deepEqual(calls[0].body, { email: 'a@example.com', customFields: { tier: 'gold' } });
});

test('logs a call', async () => {
	const { calls } = await run(
		{ resource: 'call', operation: 'log', source: 'pbx', externalId: '42', phone: '+442079460000', additionalFields: { startedAt: '2026-12-14T09:30:00+01:00', createContact: true } },
		{ 'POST /calls': { id: 'a1' } },
	);
	assert.deepEqual(calls[0].body, { source: 'pbx', externalId: '42', phone: '+442079460000', startedAt: '2026-12-14T08:30:00.000Z', createContact: true });
});

test('reads a list page by page', async () => {
	const { calls, rows } = await run(
		{ resource: 'deal', operation: 'getAll', returnAll: true, filters: {} },
		{ 'GET /deals': ({ qs }) => ({ data: [{ id: qs.page }], meta: { hasMore: qs.page < 3 } }) },
	);
	assert.equal(calls.length, 3);
	assert.deepEqual(rows.map((row) => row.id), [1, 2, 3]);
});

test('simplifies a record unless the raw one is asked for', async () => {
	const raw = { company: { id: 'r1', name: 'Tesco PLC', qualityFlags: [] }, isUnlocked: false };
	const get = (simple) => run({ resource: 'ukCompany', operation: 'get', id: 'r1', simple }, { 'GET /registry/companies/r1': raw });
	assert.deepEqual((await get(true)).rows, [{ id: 'r1', name: 'Tesco PLC' }]);
	assert.deepEqual((await get(false)).rows, [raw]);
});

test('runs a tool, and the same run again reuses its job', async () => {
	const params = { resource: 'tool', operation: 'run', tool: '/api/v1/tools/seo-audit', input: '{"url":"https://example.com"}', wait: true, waitMinutes: 1 };
	const answers = { 'POST /tools/seo-audit': { jobId: 'j1' }, 'GET /jobs/j1': { status: 'COMPLETED' }, 'GET /jobs/j1/results': [{ a: 1 }, { a: 2 }] };
	const first = await run(params, answers);
	const again = await run(params, answers);
	const other = await run({ ...params, input: '{"url":"https://example.org"}' }, answers);
	const key = ({ calls }) => calls[0].headers['Idempotency-Key'];
	assert.deepEqual(first.rows, [{ a: 1 }, { a: 2 }]);
	assert.equal(key(first), key(again));
	assert.notEqual(key(first), key(other));
});

test('the trigger takes only calls signed by Pudding', async () => {
	const body = '{"event":"contact.created"}';
	const receive = async (signature) => {
		let status;
		const response = { status: (code) => ((status = code), response), send: () => response, end: () => response };
		const result = await new PuddingTrigger().webhook.call({
			getWorkflowStaticData: () => ({ secret: 's' }),
			getRequestObject: () => ({ headers: { 'x-webhook-timestamp': '1', 'x-webhook-signature': signature }, rawBody: Buffer.from(body) }),
			getResponseObject: () => response,
			getBodyData: () => JSON.parse(body),
			helpers: { returnJsonArray: (json) => [{ json }] },
		});
		return status ?? result.workflowData[0][0].json.event;
	};
	assert.equal(await receive(`sha256=${createHmac('sha256', 's').update(`1.${body}`).digest('hex')}`), 'contact.created');
	assert.equal(await receive('sha256=00'), 401);
});
