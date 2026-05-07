export const EVENTS_QUEUE = 'events';
export const PROCESS_EVENT_JOB = 'process-event';
export const ENQUEUE_DOWNSTREAM_JOB = 'enqueue-downstream';
export const RETRY_WEBHOOK_JOB = 'retry-webhook';

export type ProcessEventJobData = {
  eventId: string;
  organizationId: string;
  eventTypeId: string;
  userId: string;
};

export type DownstreamJobData = {
  eventId: string;
  organizationId: string;
  actionTypeName: string;
  ruleName: string;
};
