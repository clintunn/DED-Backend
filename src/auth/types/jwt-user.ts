import { Role } from '../../../generated/prisma/client';

export interface JwtUser {
  userId: string;
  email: string;
  organizationId: string;
  role: Role;
}
