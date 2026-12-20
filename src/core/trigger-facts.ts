import { isRecord } from './definition.js';

export const TRIGGER_KINDS = [
  'recurrence',
  'slidingWindow',
  'manual',
  'powerApps',
  'virtualAgent',
  'powerPages',
  'requestHttp',
  'http',
  'connector',
  'connectorWebhook',
  'connectorNotification',
  'webhook',
  'teamsWebhook',
  'unknown',
] as const;

type TriggerKind = (typeof TRIGGER_KINDS)[number];
type ConnectorKind = 'connector' | 'connectorWebhook' | 'connectorNotification';
type TriggerFact = { kind: TriggerKind; connector?: string; operationId?: string };

function requestKind(kind: unknown): TriggerKind {
  switch (kind) {
    case 'PowerApp':
    case 'PowerAppV2':
      return 'powerApps';
    case 'Button':
      return 'manual';
    case 'Http':
      return 'requestHttp';
    case 'VirtualAgent':
      return 'virtualAgent';
    case 'PowerPages':
      return 'powerPages';
    case 'TeamsWebhook':
      return 'teamsWebhook';
    default:
      return 'unknown';
  }
}

function connectorFact(kind: ConnectorKind, inputs: unknown): TriggerFact {
  if (!isRecord(inputs) || !isRecord(inputs.host)) return { kind };
  const { apiId, operationId } = inputs.host;
  const connector = typeof apiId === 'string' ? /\/apis\/([\w-]+)\/?$/.exec(apiId)?.[1] : undefined;
  const fact: TriggerFact = { kind };
  if (connector) fact.connector = connector;
  if (typeof operationId === 'string' && /^[\w.-]+$/.test(operationId))
    fact.operationId = operationId;
  return fact;
}

export function triggerFact(trigger: unknown): TriggerFact {
  if (!isRecord(trigger)) return { kind: 'unknown' };
  switch (trigger.type) {
    case 'Recurrence':
      return { kind: 'recurrence' };
    case 'SlidingWindow':
      return { kind: 'slidingWindow' };
    case 'Request':
      return { kind: requestKind(trigger.kind) };
    case 'Http':
      return { kind: 'http' };
    case 'HttpWebhook':
      return { kind: 'webhook' };
    case 'ApiConnection':
    case 'OpenApiConnection':
      return connectorFact('connector', trigger.inputs);
    case 'ApiConnectionWebhook':
    case 'OpenApiConnectionWebhook':
      return connectorFact('connectorWebhook', trigger.inputs);
    case 'ApiConnectionNotification':
    case 'OpenApiConnectionNotification':
      return connectorFact('connectorNotification', trigger.inputs);
    default:
      return { kind: 'unknown' };
  }
}

export function summarizeTriggers(definition: unknown): TriggerFact[] {
  if (!isRecord(definition) || !isRecord(definition.triggers)) return [];
  return Object.values(definition.triggers).map(triggerFact);
}
