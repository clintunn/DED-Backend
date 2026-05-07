/** Retries flaky Prisma/Postgres timeouts during e2e cleanup (busy local DBs). */

function isTransientDbError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const code =
    'code' in error && typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code
      : '';
  const message =
    'message' in error && typeof (error as { message?: unknown }).message === 'string'
      ? (error as { message: string }).message
      : '';
  return (
    code === 'ETIMEDOUT' ||
    code === 'P1008' ||
    message.includes('ETIMEDOUT') ||
    message.includes('Timed out fetching a new connection') ||
    message.includes('Unable to start a transaction in the given time')
  );
}

export async function withDbRetry<T>(fn: () => Promise<T>, attempts = 4): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e: unknown) {
      last = e;
      if (isTransientDbError(e) && i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 750 * (i + 1)));
        continue;
      }
      throw e;
    }
  }
  throw last;
}
