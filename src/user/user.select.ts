import { Prisma } from 'generated/prisma/client';

export const publicUserSelect = {
  id: true,
  email: true,
  role: true,
  organizationId: true,
  createdAt: true,
  lastLoginAt: true,
} satisfies Prisma.UserSelect;

export const minimalUserSelect = {
  id: true,
  email: true,
} satisfies Prisma.UserSelect;
