import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class RoofManagerApi implements ICredentialType {
	name = 'roofManagerApi';

	displayName = 'Roof Manager API';

	icon: Icon = { light: 'file:../icons/roofmanager.svg', dark: 'file:../icons/roofmanager.dark.svg' };

	documentationUrl = 'https://www.roofmanager.ca/ai-connector';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'Create one in Roof Manager under Settings → API. A key starting rm_test_ returns free sample reports; rm_live_ orders real reports.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://www.roofmanager.ca/v1',
			url: '/account',
		},
	};
}
