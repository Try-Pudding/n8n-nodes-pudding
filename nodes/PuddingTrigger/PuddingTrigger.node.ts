import { createHmac, timingSafeEqual } from 'crypto';
import type {
	IDataObject,
	IHookFunctions,
	ILoadOptionsFunctions,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';
import { puddingRequest } from '../transport';

export class PuddingTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Pudding Trigger',
		name: 'puddingTrigger',
		icon: { light: 'file:../../icons/pudding.svg', dark: 'file:../../icons/pudding.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["events"].join(", ")}}',
		description: 'Starts the workflow when something happens in Pudding',
		defaults: { name: 'Pudding Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'puddingApi', required: true }],
		webhooks: [{ name: 'default', httpMethod: 'POST', responseMode: 'onReceived', path: 'webhook' }],
		properties: [
			{
				displayName: 'Event Names or IDs',
				name: 'events',
				type: 'multiOptions',
				typeOptions: { loadOptionsMethod: 'getEvents' },
				required: true,
				default: [],
				description: 'Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
		],
	};

	methods = {
		loadOptions: {
			async getEvents(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const { data } = await puddingRequest.call(this, 'GET', '/webhooks/events');
				return (data as IDataObject[]).map(({ event, description }) => ({ name: description as string, value: event as string, description: event as string }));
			},
		},
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const saved = this.getWorkflowStaticData('node');
				if (!saved.subscriptionId) return false;
				const { data } = await puddingRequest.call(this, 'GET', '/webhooks/subscriptions');
				const url = this.getNodeWebhookUrl('default');
				const wanted = [...(this.getNodeParameter('events') as string[])].sort().join();
				return (data as IDataObject[]).some(
					(s) => s.id === saved.subscriptionId && s.active && s.url === url && [...(s.events as string[])].sort().join() === wanted,
				);
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const saved = this.getWorkflowStaticData('node');
				// One left over from other events or another address
				if (saved.subscriptionId) await unsubscribe.call(this, saved);
				const { data } = await puddingRequest.call(this, 'POST', '/webhooks/subscriptions', {
					body: { url: this.getNodeWebhookUrl('default'), events: this.getNodeParameter('events') as string[] },
				});
				const { id, secret } = data as IDataObject;
				Object.assign(saved, { subscriptionId: id, secret });
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				return await unsubscribe.call(this, this.getWorkflowStaticData('node'));
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		if (!isFromPudding.call(this)) {
			this.getResponseObject().status(401).send('Unauthorized').end();
			return { noWebhookResponse: true };
		}
		return { workflowData: [this.helpers.returnJsonArray(this.getBodyData())] };
	}
}

async function unsubscribe(this: IHookFunctions, saved: IDataObject): Promise<boolean> {
	if (!saved.subscriptionId) return true;
	try {
		await puddingRequest.call(this, 'DELETE', `/webhooks/subscriptions/${saved.subscriptionId}`);
	} catch (error) {
		// Already gone is what we wanted
		if (String(error.httpCode) !== '404') return false;
	}
	delete saved.subscriptionId;
	delete saved.secret;
	return true;
}

/** Signed with the secret Pudding gave when this workflow subscribed. */
function isFromPudding(this: IWebhookFunctions): boolean {
	const { secret } = this.getWorkflowStaticData('node');
	const request = this.getRequestObject();
	const header = (name: string) => String(request.headers[name] ?? '');
	if (typeof secret !== 'string' || !request.rawBody) return false;
	const expected = Buffer.from(`sha256=${createHmac('sha256', secret).update(`${header('x-webhook-timestamp')}.`).update(request.rawBody).digest('hex')}`);
	const given = Buffer.from(header('x-webhook-signature'));
	return given.length === expected.length && timingSafeEqual(given, expected);
}
