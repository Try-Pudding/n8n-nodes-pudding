import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	ILoadOptionsFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

export interface Answer {
	data: IDataObject | IDataObject[];
	meta?: { hasMore?: boolean };
}

interface RequestOptions {
	body?: IDataObject;
	qs?: IDataObject;
	headers?: IDataObject;
	itemIndex?: number;
}

/** One call to Pudding. n8n shows the message of a refusal, which says what to do about it. */
export async function puddingRequest(
	this: IExecuteFunctions | IHookFunctions | ILoadOptionsFunctions,
	method: IHttpRequestMethods,
	path: string,
	{ body, qs, headers, itemIndex }: RequestOptions = {},
): Promise<Answer> {
	const { baseUrl } = await this.getCredentials<{ baseUrl: string }>('puddingApi', itemIndex);
	try {
		return await this.helpers.httpRequestWithAuthentication.call(this, 'puddingApi', {
			method,
			url: `${baseUrl.replace(/\/+$/, '')}/api/v1${path}`,
			json: true,
			...(body && { body }),
			...(qs && { qs }),
			...(headers && { headers }),
		});
	} catch (error) {
		throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex });
	}
}

/** The rows of a list, page by page, up to `limit`. */
export async function puddingList(
	this: IExecuteFunctions,
	path: string,
	qs: IDataObject,
	limit: number,
	itemIndex: number,
): Promise<IDataObject[]> {
	const rows: IDataObject[] = [];
	for (let page = 1; rows.length < limit; page++) {
		const { data, meta } = await puddingRequest.call(this, 'GET', path, {
			qs: { ...qs, page, limit: Math.min(100, limit) },
			itemIndex,
		});
		rows.push(...(data as IDataObject[]));
		if (!meta?.hasMore) break;
	}
	return rows.slice(0, limit);
}
