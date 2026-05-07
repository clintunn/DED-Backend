# derin-backend

NestJS API for multi-tenant organizations: JWT auth, invites, users, events, rules, and notifications. Data layer is **PostgreSQL** with **Prisma 7** (client generated under `generated/prisma`).

## Requirements

- Node.js 20+
- Yarn
- PostgreSQL

## Setup

1. Copy environment template and fill in values:

   ```bash
   cp .env.example .env
   ```

2. Install dependencies:

   ```bash
   yarn install
   ```

3. Apply migrations and seed catalog rows (`EventType`, `ActionType`) used by events and rules:

   ```bash
   npx prisma migrate deploy
   yarn db:seed
   ```

## Tests

- Unit: `yarn test`
- E2E (auth; **destructive** DB reset): `yarn test:e2e:auth` (requires `DATABASE_URL`, `JWT_SECRET_KEY` or `JWT_SECRET`, and a disposable database)

## Scripts

| Script | Purpose |
|--------|---------|
| `yarn build` | Compile to `dist/` |
| `yarn db:seed` | Run `prisma/seed.ts` |
| `yarn test:e2e:auth` | Auth e2e with `E2E_ALLOW_DB_RESET=true` |
