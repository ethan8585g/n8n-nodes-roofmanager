import { createHmac, timingSafeEqual } from 'crypto';
import type {
	IDataObject,
	IHookFunctions,
	IHttpRequestMethods,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes } from 'n8n-workflow';

const BASE_URL = 'https://www.roofmanager.ca/v1';
const MAX_AGE_SECONDS = 5 * 60;

const EVENTS: Array<{ name: string; value: string; description: string }> = [
	{ name: 'All Events', value: '*', description: 'Every event this API key may see' },
	{ name: 'Calendar Event Created', value: 'calendar.event_created', description: 'A calendar event was added' },
	{ name: 'Customer Created', value: 'customer.created', description: 'A customer was added' },
	{ name: 'Customer Note Added', value: 'customer.note_added', description: 'A call, text or note was logged' },
	{ name: 'Customer Stage Changed', value: 'customer.stage_changed', description: 'A customer moved stage' },
	{ name: 'Customer Updated', value: 'customer.updated', description: 'A customer was edited' },
	{ name: 'Door Appointment Assigned', value: 'door.appointment_assigned', description: 'A door appointment was assigned to a rep' },
	{ name: 'Door Appointment Booked', value: 'door.appointment_booked', description: 'An appointment was booked from a door' },
	{ name: 'Door Appointment Status Changed', value: 'door.appointment_status_changed', description: 'A door appointment moved' },
	{ name: 'Door Pin Created', value: 'door.pin_created', description: 'A door was dropped on the map' },
	{ name: 'Door Status Changed', value: 'door.status_changed', description: 'A door was knocked or its result changed' },
	{ name: 'Estimate Failed', value: 'estimate.failed', description: 'An instant estimate could not be made' },
	{ name: 'Estimate Ready', value: 'estimate.ready', description: 'An instant estimate is ready' },
	{ name: 'Invoice Created', value: 'invoice.created', description: 'An invoice was created' },
	{ name: 'Invoice Paid', value: 'invoice.paid', description: 'An invoice was paid' },
	{ name: 'Invoice Sent', value: 'invoice.sent', description: 'An invoice was sent' },
	{ name: 'Invoice Status Changed', value: 'invoice.status_changed', description: 'An invoice changed status' },
	{ name: 'Job Completed', value: 'job.completed', description: 'A job was completed' },
	{ name: 'Job Created', value: 'job.created', description: 'A job was created' },
	{ name: 'Job Scheduled', value: 'job.scheduled', description: 'A job was scheduled' },
	{ name: 'Job Status Changed', value: 'job.status_changed', description: 'A job changed status' },
	{ name: 'Job Updated', value: 'job.updated', description: 'A job was edited' },
	{ name: 'Lead Assigned', value: 'lead.assigned', description: 'A lead was assigned' },
	{ name: 'Lead Created', value: 'lead.created', description: 'A lead was added' },
	{ name: 'Lead Status Changed', value: 'lead.status_changed', description: 'A lead changed status' },
	{ name: 'Lead Updated', value: 'lead.updated', description: 'A lead was edited' },
	{ name: 'Proposal Accepted', value: 'proposal.accepted', description: 'A homeowner accepted a proposal' },
	{ name: 'Proposal Created', value: 'proposal.created', description: 'A proposal was created' },
	{ name: 'Proposal Declined', value: 'proposal.declined', description: 'A homeowner declined a proposal' },
	{ name: 'Proposal Sent', value: 'proposal.sent', description: 'A proposal was sent' },
	{ name: 'Proposal Status Changed', value: 'proposal.status_changed', description: 'A proposal changed status' },
	{ name: 'Report Failed', value: 'report.failed', description: 'A roof report could not be produced (the credit was returned)' },
	{ name: 'Report Ready', value: 'report.ready', description: 'A roof report was delivered' },
	{ name: 'Task Completed', value: 'task.completed', description: 'A task was completed' },
	{ name: 'Task Created', value: 'task.created', description: 'A task was added' },
	{ name: 'Task Updated', value: 'task.updated', description: 'A task was edited' },
	{ name: 'Turf Assigned', value: 'turf.assigned', description: 'A door-to-door area was assigned' },
	{ name: 'Turf Created', value: 'turf.created', description: 'A door-to-door area was created' },
];

async function apiRequest(
	ctx: IHookFunctions,
	method: IHttpRequestMethods,
	path: string,
	body?: IDataObject,
): Promise<IDataObject> {
	try {
		return (await ctx.helpers.httpRequestWithAuthentication.call(ctx, 'roofManagerApi', {
			method,
			url: `${BASE_URL}${path}`,
			body,
			json: true,
		})) as IDataObject;
	} catch (error) {
		throw new NodeApiError(ctx.getNode(), error as JsonObject);
	}
}

/** Standard Webhooks: v1,<base64 HMAC-SHA256(key, "<id>.<timestamp>.<body>")>, key = base64 part of whsec_… */
function signatureValid(secret: string, id: string, timestamp: string, body: string, header: string): boolean {
	const key = Buffer.from(secret.startsWith('whsec_') ? secret.slice(6) : secret, 'base64');
	const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest();
	for (const part of header.split(' ')) {
		const [version, sig] = part.split(',');
		if (version !== 'v1' || !sig) continue;
		const given = Buffer.from(sig, 'base64');
		if (given.length === expected.length && timingSafeEqual(given, expected)) return true;
	}
	return false;
}

export class RoofManagerTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Roof Manager Trigger',
		name: 'roofManagerTrigger',
		icon: { light: 'file:../../icons/roofmanager.svg', dark: 'file:../../icons/roofmanager.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["events"].join(", ")}}',
		description: 'Starts the workflow when something happens in Roof Manager, such as a roof report being delivered',
		defaults: { name: 'Roof Manager Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'roofManagerApi', required: true }],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'webhook',
			},
		],
		properties: [
			{
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				required: true,
				default: ['report.ready'],
				description:
					'The events to listen to. The API key needs the Events & webhooks permission, plus the permission for each event (for example Roof reports for Report Ready).',
				options: EVENTS,
			},
		],
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const webhookData = this.getWorkflowStaticData('node');
				if (webhookData.webhookId === undefined) return false;
				const res = await apiRequest(this, 'GET', '/webhooks');
				const list = (res.webhooks as IDataObject[] | undefined) ?? [];
				const url = this.getNodeWebhookUrl('default');
				const found = list.find((w) => w.id === webhookData.webhookId && w.url === url);
				if (!found || found.status !== 'active') {
					delete webhookData.webhookId;
					delete webhookData.secret;
					return false;
				}
				return true;
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const webhookData = this.getWorkflowStaticData('node');
				const events = this.getNodeParameter('events') as string[];
				const res = await apiRequest(this, 'POST', '/webhooks', {
					url: this.getNodeWebhookUrl('default'),
					events: events.includes('*') ? ['*'] : events,
					description: `n8n: ${this.getWorkflow().name ?? 'workflow'}`.slice(0, 200),
				});
				if (!res.id) return false;
				webhookData.webhookId = res.id;
				webhookData.secret = res.secret;
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const webhookData = this.getWorkflowStaticData('node');
				if (webhookData.webhookId !== undefined) {
					try {
						await apiRequest(this, 'DELETE', `/webhooks/${encodeURIComponent(String(webhookData.webhookId))}`);
					} catch (error) {
						this.logger.warn(
							`Roof Manager: could not remove webhook ${String(webhookData.webhookId)}: ${(error as Error).message}`,
						);
						return false;
					}
					delete webhookData.webhookId;
					delete webhookData.secret;
				}
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const req = this.getRequestObject();
		const webhookData = this.getWorkflowStaticData('node');
		const secret = webhookData.secret as string | undefined;

		if (secret) {
			const id = String(req.headers['webhook-id'] ?? '');
			const timestamp = String(req.headers['webhook-timestamp'] ?? '');
			const signature = String(req.headers['webhook-signature'] ?? '');
			const raw = req.rawBody ? req.rawBody.toString() : JSON.stringify(req.body);
			const age = Math.abs(Date.now() / 1000 - Number(timestamp));
			if (!id || !signature || !Number.isFinite(age) || age > MAX_AGE_SECONDS || !signatureValid(secret, id, timestamp, raw, signature)) {
				const res = this.getResponseObject();
				res.status(401).send('Invalid signature');
				return { noWebhookResponse: true };
			}
		}

		return { workflowData: [this.helpers.returnJsonArray(req.body as IDataObject)] };
	}
}
