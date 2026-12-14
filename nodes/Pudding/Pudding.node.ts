import { createHash } from 'crypto';
import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError, sleep } from 'n8n-workflow';
import { puddingList, puddingRequest } from '../transport';
import { canSimplify, nodeProperties, OPERATIONS, SIMPLE_FIELDS, type Operation } from './operations';

const POLL_MS = 5000;

export class Pudding implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Pudding',
		name: 'pudding',
		icon: { light: 'file:../../icons/pudding.svg', dark: 'file:../../icons/pudding.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Find, research and manage leads in Pudding',
		defaults: { name: 'Pudding' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'puddingApi', required: true }],
		properties: nodeProperties(),
	};

	methods = {
		loadOptions: {
			async getStages(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const { data } = await puddingRequest.call(this, 'GET', '/deals/pipelines');
				const pipelines = (data as IDataObject).pipelines as Array<{ name: string; stages: Array<{ id: string; name: string }> }>;
				return pipelines.flatMap((p) => p.stages.map((stage) => ({ name: stage.name, value: stage.id, description: p.name })));
			},
			async getTools(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const { data } = await puddingRequest.call(this, 'GET', '/tools');
				return (data as IDataObject[]).map(({ name, path, creditsPerResult, inputSchema }) => {
					const { properties, required } = (inputSchema ?? {}) as { properties?: IDataObject; required?: string[] };
					const fields = Object.keys(properties ?? {}).map((field) => (required?.includes(field) ? `${field} (required)` : field));
					return {
						name: name as string,
						value: path as string,
						description: [creditsPerResult && `Credits a result: ${creditsPerResult}.`, fields.length && `Input: ${fields.join(', ')}.`].filter(Boolean).join(' '),
					};
				});
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const out: INodeExecutionData[] = [];
		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				const op = OPERATIONS.find((o) => o.resource === resource && o.operation === operation);
				if (!op) throw new NodeOperationError(this.getNode(), `Unknown operation: ${operation}`, { itemIndex: i });
				const found = op.runsTool ? await runTool.call(this, i) : await runOperation.call(this, op, i);
				const simplify = canSimplify(op) && (this.getNodeParameter('simple', i, true) as boolean);
				for (const json of [found].flat()) out.push({ json: simplify ? simplified(resource, json) : json, pairedItem: { item: i } });
			} catch (error) {
				if (!this.continueOnFail()) throw new NodeOperationError(this.getNode(), error, { itemIndex: i });
				out.push({ json: { error: error.message }, pairedItem: { item: i } });
			}
		}
		return [out];
	}
}

function simplified(resource: string, record: IDataObject): IDataObject {
	// Getting one UK company answers { company, isUnlocked }
	const from = resource === 'ukCompany' && record.company ? (record.company as IDataObject) : record;
	return Object.fromEntries(SIMPLE_FIELDS[resource].filter((field) => field in from).map((field) => [field, from[field]]));
}

/** Text in a JSON field as an object. */
function parsed(this: IExecuteFunctions, value: unknown, name: string, i: number): IDataObject {
	if (typeof value !== 'string') return (value ?? {}) as IDataObject;
	try {
		return JSON.parse(value || '{}') as IDataObject;
	} catch {
		throw new NodeOperationError(this.getNode(), `${name} is not valid JSON`, { itemIndex: i });
	}
}

async function runOperation(this: IExecuteFunctions, op: Operation, i: number): Promise<IDataObject | IDataObject[]> {
	const path = op.path.replace('{id}', () => encodeURIComponent(this.getNodeParameter('id', i) as string));
	const given: IDataObject = {};
	for (const { name } of op.required ?? []) given[name] = this.getNodeParameter(name, i) as string;
	if (op.optional) Object.assign(given, this.getNodeParameter(op.list ? 'filters' : 'additionalFields', i, {}));

	for (const key of ['createdAfter', 'updatedAfter', 'startedAt']) {
		if (given[key]) given[key] = new Date(given[key] as string).toISOString();
	}
	if (op.list) {
		const limit = this.getNodeParameter('returnAll', i) ? Infinity : (this.getNodeParameter('limit', i) as number);
		return await puddingList.call(this, path, given, limit, i);
	}
	if (given.customFields !== undefined) given.customFields = parsed.call(this, given.customFields, 'Custom Fields', i);
	if (typeof given.contactIds === 'string') given.contactIds = given.contactIds.split(',').map((id) => id.trim()).filter(Boolean);
	const { data } = await puddingRequest.call(this, op.method, path, { ...(op.method !== 'GET' && op.method !== 'DELETE' && { body: given }), itemIndex: i });
	return data ?? { success: true };
}

async function runTool(this: IExecuteFunctions, i: number): Promise<IDataObject | IDataObject[]> {
	const path = (this.getNodeParameter('tool', i) as string).replace(/^\/api\/v1/, '');
	const body = parsed.call(this, this.getNodeParameter('input', i), 'Input', i);
	// The same request again in this execution finds the job it started instead of paying for another
	const request = createHash('sha256').update(`${path}${i}${JSON.stringify(body)}`).digest('hex').slice(0, 32);
	const headers = { 'Idempotency-Key': `n8n-${this.getExecutionId()}-${this.getNode().id}-${request}` };
	const { data } = await puddingRequest.call(this, 'POST', path, { body, headers, itemIndex: i });
	const started = data as IDataObject;
	if (!started.jobId || !this.getNodeParameter('wait', i)) return started;

	const until = Date.now() + (this.getNodeParameter('waitMinutes', i) as number) * 60_000;
	for (;;) {
		const job = (await puddingRequest.call(this, 'GET', `/jobs/${started.jobId}`, { itemIndex: i })).data as IDataObject;
		if (job.status === 'COMPLETED') return (await puddingRequest.call(this, 'GET', `/jobs/${started.jobId}/results`, { itemIndex: i })).data;
		if (job.status === 'FAILED' || job.status === 'CANCELLED') {
			throw new NodeOperationError(this.getNode(), `The tool did not finish: ${job.error ?? job.status}`, { itemIndex: i, description: `Job ${started.jobId}. Credits it did not use were given back.` });
		}
		if (Date.now() > until) {
			throw new NodeOperationError(this.getNode(), 'The tool is still working', { itemIndex: i, description: `Get the results of job ${started.jobId} later, or wait longer.` });
		}
		await sleep(POLL_MS);
	}
}
