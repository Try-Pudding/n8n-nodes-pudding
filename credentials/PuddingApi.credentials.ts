import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class PuddingApi implements ICredentialType {
	name = 'puddingApi';

	displayName = 'Pudding API';

	icon: Icon = { light: 'file:../icons/pudding.svg', dark: 'file:../icons/pudding.dark.svg' };

	documentationUrl = 'https://app.trypudding.co.uk/docs/api';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			description: 'In Pudding, open Settings, then API & MCP, and create a key for n8n',
		},
		{
			displayName: 'Address',
			name: 'baseUrl',
			type: 'string',
			default: 'https://api.trypudding.co.uk',
			description: 'Leave as it is, unless Pudding told you to use another address',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey}}' } },
	};

	test: ICredentialTestRequest = {
		request: { baseURL: '={{$credentials.baseUrl}}/api/v1', url: '/me' },
	};
}
