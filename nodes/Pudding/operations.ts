import type { IHttpRequestMethods, INodeProperties, INodePropertyOptions } from 'n8n-workflow';

type Field = Omit<INodeProperties, 'displayOptions'>;

export interface Operation {
	resource: string;
	operation: string;
	/** Shown in the operation list. */
	label: string;
	action: string;
	description: string;
	method: IHttpRequestMethods;
	/** Below /api/v1; `{id}` is the node's ID field. */
	path: string;
	/** Asked for always. */
	required?: Field[];
	/** Under "Additional Fields", or "Filters" for a list. */
	optional?: Field[];
	/** Answers a list: the node asks how many, and sends each row as an item. */
	list?: boolean;
	/** Starts a job, and waits for it when asked to. */
	runsTool?: boolean;
}

const text = (displayName: string, name: string, extra: Partial<Field> = {}): Field => ({
	displayName,
	name,
	type: 'string',
	default: '',
	...extra,
});
const email = text('Email', 'email', { placeholder: 'name@email.com' });
const domain = text('Domain', 'domain', { placeholder: 'acme.com' });
const since: Field[] = [
	{ displayName: 'Created After', name: 'createdAfter', type: 'dateTime', default: '', description: 'Only those added after this moment' },
	{ displayName: 'Updated After', name: 'updatedAfter', type: 'dateTime', default: '', description: 'Only those added or changed after this moment' },
];
const search = text('Search', 'search');
const ownerId = text('Owner ID', 'ownerId', { description: 'The teammate it is assigned to' });
const customFields: Field = {
	displayName: 'Custom Fields',
	name: 'customFields',
	type: 'json',
	default: '{}',
	description: 'Your own fields, as JSON. Those you leave out stay as they are.',
};

const contactDetails = [
	text('First Name', 'firstName'),
	text('Last Name', 'lastName'),
	text('Job Title', 'title'),
	text('Phone', 'phone'),
	text('LinkedIn URL', 'linkedin'),
	text('Company ID', 'companyId'),
	ownerId,
	customFields,
];
const companyDetails = [
	text('Industry', 'industry'),
	text('Website', 'website'),
	text('Number of Employees', 'employeeCount'),
	text('Phone', 'phone'),
	text('City', 'city'),
	text('Country', 'country'),
	text('Description', 'description'),
	ownerId,
	customFields,
];
const dealDetails: Field[] = [
	{ displayName: 'Value', name: 'value', type: 'number', default: 0 },
	text('Currency', 'currency', { default: 'GBP' }),
	{
		displayName: 'Stage Name or ID',
		name: 'stageId',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getStages' },
		default: '',
		description: 'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
	},
	text('Company ID', 'companyId'),
	text('Description', 'description'),
	ownerId,
];
const dealStatus: Field = {
	displayName: 'Status',
	name: 'status',
	type: 'options',
	options: [{ name: 'Open', value: 'OPEN' }, { name: 'Won', value: 'WON' }, { name: 'Lost', value: 'LOST' }],
	default: 'OPEN',
};

/** The operations every kind of record has. */
const records = (resource: string, one: string, many: string, path: string, filters: Field[], update: Field[]): Operation[] => [
	{ resource, operation: 'get', label: 'Get', action: `Get a ${one}`, description: `Get a ${one} by its ID`, method: 'GET', path: `${path}/{id}` },
	{
		resource, operation: 'getAll', label: 'Get Many', action: `Get many ${many}`, description: `Get many ${many}`,
		method: 'GET', path, list: true, optional: filters,
	},
	{ resource, operation: 'update', label: 'Update', action: `Update a ${one}`, description: `Change a ${one}`, method: 'PATCH', path: `${path}/{id}`, optional: update },
	{ resource, operation: 'delete', label: 'Delete', action: `Delete a ${one}`, description: `Delete a ${one}`, method: 'DELETE', path: `${path}/{id}` },
];

export const OPERATIONS: Operation[] = [
	{
		resource: 'contact', operation: 'upsert', label: 'Create or Update', action: 'Create or update a contact',
		description: 'Create a contact, or update the one with this email',
		method: 'POST', path: '/contacts/upsert', required: [email], optional: contactDetails,
	},
	...records('contact', 'contact', 'contacts', '/contacts', [search, text('Phone', 'phone', { description: 'However it is written' }), ...since, ownerId], [email, ...contactDetails]),
	{
		resource: 'company', operation: 'upsert', label: 'Create or Update', action: 'Create or update a company',
		description: 'Create a company, or update the one with this domain',
		method: 'POST', path: '/companies/upsert', required: [domain, text('Name', 'name')], optional: companyDetails,
	},
	...records('company', 'company', 'companies', '/companies', [search, ...since, ownerId], [text('Name', 'name'), domain, ...companyDetails]),
	{
		resource: 'deal', operation: 'create', label: 'Create', action: 'Create a deal', description: 'Create a deal',
		method: 'POST', path: '/deals', required: [text('Name', 'name')], optional: [text('Contact ID', 'primaryContactId'), ...dealDetails, customFields],
	},
	...records('deal', 'deal', 'deals', '/deals', [search, ...since, text('Company ID', 'companyId'), ownerId], [text('Name', 'name'), dealStatus, text('Contact ID', 'primaryContactId'), ...dealDetails]),
	{
		resource: 'list', operation: 'getAll', label: 'Get Many', action: 'Get many lists', description: 'Get many lists',
		method: 'GET', path: '/lists', list: true,
	},
	{
		resource: 'list', operation: 'addContacts', label: 'Add Contacts', action: 'Add contacts to a list', description: 'Add contacts to a list',
		method: 'POST', path: '/lists/{id}/members', required: [text('Contact IDs', 'contactIds', { description: 'One, or several with commas between them' })],
	},
	{
		resource: 'call', operation: 'log', label: 'Log', action: 'Log a call', description: 'Put a phone call on someone’s timeline, or update one logged before',
		method: 'POST', path: '/calls',
		required: [
			text('Source', 'source', { placeholder: 'my-phone-system', description: 'The app the call comes from, in small letters' }),
			text('Call ID', 'externalId', { description: 'The call’s ID in that app. The same ID again updates the call.' }),
			text('Phone', 'phone', { placeholder: '+442079460000', description: 'The other person’s number' }),
		],
		optional: [
			{ displayName: 'Add as a Contact', name: 'createContact', type: 'boolean', default: true, description: 'Whether to add the caller when nobody has this number' },
			email,
			text('First Name', 'firstName'),
			text('Last Name', 'lastName'),
			{ displayName: 'Direction', name: 'direction', type: 'options', default: 'inbound', options: [{ name: 'Inbound', value: 'inbound' }, { name: 'Outbound', value: 'outbound' }] },
			{
				displayName: 'Result', name: 'result', type: 'options', default: 'answered',
				options: [{ name: 'Answered', value: 'answered' }, { name: 'Missed', value: 'missed' }, { name: 'Voicemail', value: 'voicemail' }],
			},
			{ displayName: 'Started At', name: 'startedAt', type: 'dateTime', default: '' },
			{ displayName: 'Length (Seconds)', name: 'durationSeconds', type: 'number', default: 0 },
			text('Summary', 'summary'),
			text('Outcome', 'outcome'),
			text('Recording URL', 'recordingUrl'),
			text('Link to the Call', 'url'),
		],
	},
	{
		resource: 'email', operation: 'verify', label: 'Verify', action: 'Verify an email address', description: 'Check that an email address exists. Costs credits.',
		method: 'POST', path: '/validate', required: [email],
	},
	{
		resource: 'email', operation: 'enrichContact', label: 'Find Person', action: 'Find who an email belongs to', description: 'Find out who an email address belongs to. Costs credits.',
		method: 'POST', path: '/enrich/contact', required: [email],
	},
	{
		resource: 'email', operation: 'enrichCompany', label: 'Find Company', action: 'Find company details', description: 'Find details of the company behind a domain. Costs credits.',
		method: 'POST', path: '/enrich/company', required: [domain],
	},
	{
		resource: 'ukCompany', operation: 'getAll', label: 'Search', action: 'Search UK companies', description: 'Search the UK company register',
		method: 'GET', path: '/registry/companies', list: true,
		optional: [
			search, text('City', 'city'), text('County', 'county'), text('Postcode', 'postcode'), text('Industry', 'industry'), text('SIC Code', 'sicCode'),
			text('Company Number', 'companyNumber'),
			{ displayName: 'Fewest Employees', name: 'employeesMin', type: 'number', default: 0 },
			{ displayName: 'Most Employees', name: 'employeesMax', type: 'number', default: 0 },
		],
	},
	{
		resource: 'ukCompany', operation: 'get', label: 'Get', action: 'Get a UK company', description: 'Get a UK company by its ID',
		method: 'GET', path: '/registry/companies/{id}',
	},
	{
		resource: 'ukCompany', operation: 'unlock', label: 'Unlock', action: 'Unlock a UK company', description: 'Show a UK company’s contact details. Costs credits.',
		method: 'POST', path: '/registry/companies/{id}/unlock',
	},
	{
		resource: 'tool', operation: 'run', label: 'Run', action: 'Run a research tool', description: 'Run an SEO audit, an ad library search or another research tool. Costs credits.',
		method: 'POST', path: '', runsTool: true,
	},
	{
		resource: 'tool', operation: 'jobResults', label: 'Get Results', action: 'Get the results of a job', description: 'Get what a finished job found',
		method: 'GET', path: '/jobs/{id}/results',
	},
];

/** What Simplify keeps. A record has up to a hundred fields; n8n asks for ten at most. */
export const SIMPLE_FIELDS: Record<string, string[]> = {
	contact: ['id', 'firstName', 'lastName', 'email', 'title', 'phone', 'linkedin', 'companyId', 'createdAt', 'updatedAt'],
	company: ['id', 'name', 'domain', 'website', 'industry', 'employeeCount', 'city', 'country', 'phone', 'updatedAt'],
	deal: ['id', 'name', 'value', 'currency', 'status', 'stageId', 'companyId', 'primaryContactId', 'expectedCloseDate', 'updatedAt'],
	ukCompany: ['id', 'companyNumber', 'name', 'companyStatus', 'incorporationDate', 'city', 'postcode', 'sicDescriptions', 'employees', 'website'],
};
export const canSimplify = ({ resource, operation }: Operation) => resource in SIMPLE_FIELDS && (operation === 'get' || operation === 'getAll');

const RESOURCES: INodePropertyOptions[] = [
	{ name: 'Call', value: 'call' },
	{ name: 'Company', value: 'company' },
	{ name: 'Contact', value: 'contact' },
	{ name: 'Deal', value: 'deal' },
	{ name: 'Email', value: 'email' },
	{ name: 'List', value: 'list' },
	{ name: 'Research Tool', value: 'tool' },
	{ name: 'UK Company', value: 'ukCompany' },
];

const show = ({ resource, operation }: Operation) => ({ show: { resource: [resource], operation: [operation] } });

/** The fields of the node, drawn from OPERATIONS. */
export function nodeProperties(): INodeProperties[] {
	const properties: INodeProperties[] = [
		{ displayName: 'Resource', name: 'resource', type: 'options', noDataExpression: true, options: RESOURCES, default: 'contact' },
	];
	for (const { value } of RESOURCES) {
		const own = OPERATIONS.filter((o) => o.resource === value);
		const picker: INodeProperties = {
			displayName: 'Operation',
			name: 'operation',
			type: 'options',
			default: '',
			noDataExpression: true,
			displayOptions: { show: { resource: [value as string] } },
			options: own
				.map(({ label, operation, action, description }) => ({ name: label, value: operation, action, description }))
				.sort((a, b) => a.name.localeCompare(b.name)),
		};
		picker.default = own[0].operation;
		properties.push(picker);
	}
	for (const op of OPERATIONS) {
		const displayOptions = show(op);
		if (op.path.includes('{id}')) {
			properties.push({ displayName: op.resource === 'tool' ? 'Job ID' : 'ID', name: 'id', type: 'string', required: true, default: '', displayOptions });
		}
		for (const field of op.required ?? []) properties.push({ ...field, required: true, displayOptions });
		if (op.list) {
			properties.push(
				{ displayName: 'Return All', name: 'returnAll', type: 'boolean', default: false, description: 'Whether to return all results or only up to a given limit', displayOptions },
				{
					displayName: 'Limit', name: 'limit', type: 'number', typeOptions: { minValue: 1 }, default: 50, description: 'Max number of results to return',
					displayOptions: { show: { ...displayOptions.show, returnAll: [false] } },
				},
			);
		}
		if (canSimplify(op)) {
			properties.push({
				displayName: 'Simplify', name: 'simple', type: 'boolean', default: true,
				description: 'Whether to return a simplified version of the response instead of the raw data', displayOptions,
			});
		}
		if (op.optional) {
			properties.push({
				displayName: op.list ? 'Filters' : 'Additional Fields',
				name: op.list ? 'filters' : 'additionalFields',
				type: 'collection',
				placeholder: op.list ? 'Add Filter' : 'Add Field',
				default: {},
				options: [...op.optional].sort((a, b) => a.displayName.localeCompare(b.displayName)),
				displayOptions,
			});
		}
	}
	const run = { show: { resource: ['tool'], operation: ['run'] } };
	properties.push(
		{
			displayName: 'Tool Name or ID',
			name: 'tool',
			type: 'options',
			typeOptions: { loadOptionsMethod: 'getTools' },
			required: true,
			default: '',
			description: 'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			displayOptions: run,
		},
		{
			displayName: 'Input',
			name: 'input',
			type: 'json',
			default: '{\n  "url": "https://example.com"\n}',
			description: 'What the tool works on. The fields of each tool are in <a href="https://api.trypudding.co.uk/api/docs/">the API reference</a>.',
			displayOptions: run,
		},
		{
			displayName: 'Wait for the Result',
			name: 'wait',
			type: 'boolean',
			default: true,
			description: 'Whether to wait until the tool is done and return what it found. Off, you get a job ID at once.',
			displayOptions: run,
		},
		{
			displayName: 'Longest Wait (Minutes)',
			name: 'waitMinutes',
			type: 'number',
			typeOptions: { minValue: 1, maxValue: 60 },
			default: 10,
			description: 'After this the node stops with an error that names the job. The job goes on, so get its results later.',
			displayOptions: { show: { ...run.show, wait: [true] } },
		},
	);
	return properties;
}
