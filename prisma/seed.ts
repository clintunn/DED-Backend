import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is required for seeding');
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });

  const actionTypes = [
    {
      name: 'notify.user',
      description:
        'Send an in-app notification to an affected end user as recommended action',
    },
    {
      name: 'notify.admin',
      description:
        'Send an in-app notification to organization administrators as recommended action',
    },
    {
      name: 'notify.security',
      description:
        'Notify security stakeholders for suspicious or risky account activity',
    },
    {
      name: 'notify.ops',
      description:
        'Notify operations team for fulfillment, inventory, and systems issues',
    },
    {
      name: 'notify.support',
      description:
        'Notify support team to begin triage on customer support events',
    },
    {
      name: 'notify.manager',
      description:
        'Notify a manager or escalation owner when critical thresholds are reached',
    },
    {
      name: 'log.event',
      description:
        'Append a structured audit log entry linked to the triggering event',
    },
    {
      name: 'create.task',
      description:
        'Create a follow-up operational task in a queue or task tracker',
    },
    {
      name: 'escalate.ticket',
      description:
        'Escalate an existing ticket or incident to higher priority handling',
    },
    {
      name: 'sync.billing',
      description:
        'Sync billing-related records with finance or subscription systems',
    },
    {
      name: 'sync.crm_profile',
      description:
        'Sync customer profile updates to connected CRM or customer data platform',
    },
    {
      name: 'enqueue.job',
      description:
        'Queue background processing for downstream fulfillment or integration tasks',
    },
    {
      name: 'retry.webhook',
      description:
        'Retry failed webhook deliveries with backoff and tracking',
    },
  ];

  for (const at of actionTypes) {
    await prisma.actionType.upsert({
      where: { name: at.name },
      create: at,
      update: { description: at.description },
    });
  }

  const actionTypeRecords = await prisma.actionType.findMany({
    select: { id: true, name: true },
  });
  const actionTypeIdByName = new Map(
    actionTypeRecords.map((at) => [at.name, at.id]),
  );

  const eventTypes = [
    {
      name: 'user.registered',
      description:
        'A new user account was created. Recommended actions: notify.user, log.event',
      recommendedActionTypeName: 'notify.user',
    },
    {
      name: 'user.login_failed',
      description:
        'A user failed authentication. Recommended actions: notify.security, log.event',
      recommendedActionTypeName: 'notify.security',
    },
    {
      name: 'user.password_reset_requested',
      description:
        'A user requested password reset. Recommended actions: notify.user, log.event',
      recommendedActionTypeName: 'notify.user',
    },
    {
      name: 'user.profile_updated',
      description:
        'A user updated account profile details. Recommended actions: sync.crm_profile, log.event',
      recommendedActionTypeName: 'sync.crm_profile',
    },
    {
      name: 'invite.sent',
      description:
        'An organization invite was sent. Recommended actions: notify.user, log.event',
      recommendedActionTypeName: 'notify.user',
    },
    {
      name: 'invite.accepted',
      description:
        'An invite was accepted and user joined organization. Recommended actions: notify.admin, log.event',
      recommendedActionTypeName: 'notify.admin',
    },
    {
      name: 'rule.created',
      description:
        'A new automation rule was created. Recommended actions: notify.admin, log.event',
      recommendedActionTypeName: 'notify.admin',
    },
    {
      name: 'rule.disabled',
      description:
        'An existing automation rule was disabled. Recommended actions: notify.admin, create.task',
      recommendedActionTypeName: 'notify.admin',
    },
    {
      name: 'payment.succeeded',
      description:
        'A subscription or invoice payment completed. Recommended actions: notify.user, sync.billing',
      recommendedActionTypeName: 'notify.user',
    },
    {
      name: 'payment.failed',
      description:
        'A payment attempt failed. Recommended actions: notify.user, escalate.ticket',
      recommendedActionTypeName: 'escalate.ticket',
    },
    {
      name: 'subscription.renewal_due',
      description:
        'A subscription is near renewal date. Recommended actions: notify.user, create.task',
      recommendedActionTypeName: 'notify.user',
    },
    {
      name: 'subscription.cancelled',
      description:
        'A subscription was cancelled. Recommended actions: notify.admin, sync.billing',
      recommendedActionTypeName: 'sync.billing',
    },
    {
      name: 'order.created',
      description:
        'A new order was created in connected systems. Recommended actions: notify.ops, enqueue.job',
      recommendedActionTypeName: 'enqueue.job',
    },
    {
      name: 'order.fulfilled',
      description:
        'An order fulfillment was completed. Recommended actions: notify.user, log.event',
      recommendedActionTypeName: 'notify.user',
    },
    {
      name: 'shipment.delayed',
      description:
        'A shipment is delayed beyond SLA. Recommended actions: notify.user, escalate.ticket',
      recommendedActionTypeName: 'notify.user',
    },
    {
      name: 'inventory.low_stock',
      description:
        'Inventory dropped below reorder threshold. Recommended actions: notify.ops, create.task',
      recommendedActionTypeName: 'notify.ops',
    },
    {
      name: 'support.ticket_created',
      description:
        'A support ticket was created. Recommended actions: notify.support, log.event',
      recommendedActionTypeName: 'notify.support',
    },
    {
      name: 'support.ticket_escalated',
      description:
        'A support ticket was escalated. Recommended actions: notify.manager, escalate.ticket',
      recommendedActionTypeName: 'notify.manager',
    },
    {
      name: 'webhook.delivery_failed',
      description:
        'Outbound webhook delivery failed. Recommended actions: retry.webhook, notify.admin',
      recommendedActionTypeName: 'retry.webhook',
    },
    {
      name: 'system.signal',
      description:
        'Internal monitoring or health signal. Recommended actions: log.event, notify.ops',
      recommendedActionTypeName: 'log.event',
    },
  ];

  for (const et of eventTypes) {
    const recommendedActionTypeId = actionTypeIdByName.get(
      et.recommendedActionTypeName,
    );
    if (!recommendedActionTypeId) {
      throw new Error(
        `Missing action type for recommendation: ${et.recommendedActionTypeName}`,
      );
    }

    await prisma.eventType.upsert({
      where: { name: et.name },
      create: {
        name: et.name,
        description: et.description,
        recommendedActionTypeId,
      },
      update: {
        description: et.description,
        recommendedActionTypeId,
      },
    });
  }

  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
