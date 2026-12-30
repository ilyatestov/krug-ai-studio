import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { startSpan } from '../telemetry.ts';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(
    process.env['SQL_HOST'] &&
      process.env['SQL_USER'] &&
      process.env['SQL_PASSWORD'] &&
      process.env['SQL_DB_NAME']
  );
}

function extractSqlOp(queryArg: unknown): string {
  const raw =
    typeof queryArg === 'string'
      ? queryArg
      : queryArg && typeof queryArg === 'object' && 'text' in queryArg && typeof (queryArg as { text?: unknown }).text === 'string'
        ? (queryArg as { text: string }).text
        : '';
  const verb = raw.trim().split(/\s+/)[0]?.toUpperCase() || 'QUERY';
  return /^[A-Z_]{1,20}$/.test(verb) ? verb : 'QUERY';
}

function instrumentPoolQuery(target: Pool): void {
  const marker = target as unknown as { __krugOtelWrapped?: boolean };
  if (marker.__krugOtelWrapped) return;
  marker.__krugOtelWrapped = true;
  const origQuery = target.query.bind(target) as (...args: unknown[]) => unknown;
  (target as unknown as { query: (...args: unknown[]) => unknown }).query = (...args: unknown[]) => {
    const op = extractSqlOp(args[0]);
    const hasCallback = typeof args[args.length - 1] === 'function';
    const span = startSpan(`db.query:${op}`, 'CLIENT', {
      'db.system': 'postgresql',
      'db.operation': op,
    });
    if (hasCallback) {
      const cb = args[args.length - 1] as (err: unknown, res: unknown) => void;
      args[args.length - 1] = (err: unknown, res: unknown) => {
        if (err) {
          span.setError(err);
          span.end('ERROR');
        } else {
          span.end('OK');
        }
        cb(err, res);
      };
      return origQuery(...args);
    }
    try {
      const result = origQuery(...args);
      if (result && typeof (result as Promise<unknown>).then === 'function') {
        return (result as Promise<unknown>).then(
          (val) => {
            span.end('OK');
            return val;
          },
          (err) => {
            span.setError(err);
            span.end('ERROR');
            throw err;
          }
        );
      }
      span.end('OK');
      return result;
    } catch (err) {
      span.setError(err);
      span.end('ERROR');
      throw err;
    }
  };
}

function isTransientIdleDbError(err: unknown): boolean {
  const anyErr = err as { code?: unknown; message?: unknown };
  const code = typeof anyErr?.code === 'string' ? anyErr.code : '';
  const msg = typeof anyErr?.message === 'string' ? anyErr.message : '';
  if (['ECONNRESET', 'EPIPE', 'ETIMEDOUT', 'ECONNREFUSED', '57P01', '57P02', '57P03', '08003', '08006'].includes(code)) {
    return true;
  }
  return /connection terminated unexpectedly|terminating connection due to administrator command|server closed the connection unexpectedly/i.test(msg);
}

type ErrorListenerClient = {
  on?: (event: string, listener: (err: unknown) => void) => unknown;
  removeListener?: (event: string, listener: (err: unknown) => void) => unknown;
};

function logPoolClientError(scope: 'idle' | 'active', err: unknown): void {
  const code = err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const message = err instanceof Error ? err.message : String(err);
  const label = scope === 'idle' ? 'Idle SQL pool client' : 'Checked-out SQL pool client';
  if (isTransientIdleDbError(err)) {
    // pg.Pool discards dead idle clients and marks errored active clients non-queryable (_queryable = false).
    console.warn(`[db] ${label} closed transiently (${code || 'disconnect'}): ${message}`);
    return;
  }
  console.error(`[db] Unexpected error on ${label.toLowerCase()} (${code || 'unknown'}): ${message}`);
}

export function attachPoolErrorHandlers(target: Pick<Pool, 'on'>): void {
  const marker = target as unknown as { __krugErrorHandlersAttached?: boolean };
  if (marker.__krugErrorHandlersAttached) return;
  marker.__krugErrorHandlersAttached = true;

  const activeClientListeners = new WeakMap<object, (err: unknown) => void>();

  const detachActiveListener = (client: unknown) => {
    if (!client || typeof client !== 'object') return;
    const listener = activeClientListeners.get(client);
    if (!listener) return;
    activeClientListeners.delete(client);
    const emitter = client as ErrorListenerClient;
    if (typeof emitter.removeListener === 'function') {
      emitter.removeListener('error', listener);
    }
  };

  // Handles errors forwarded by pg-pool for idle clients.
  target.on('error', (err) => {
    logPoolClientError('idle', err);
  });

  // pg-pool removes its idleListener right after emitting 'acquire', leaving checked-out clients
  // with no 'error' listener. Attach a transient listener so unexpected disconnects reject active
  // queries cleanly instead of triggering process uncaughtException crashes.
  target.on('acquire', (client: unknown) => {
    if (!client || typeof client !== 'object') return;
    const emitter = client as ErrorListenerClient;
    if (typeof emitter.on !== 'function' || activeClientListeners.has(client)) return;
    const listener = (err: unknown) => {
      logPoolClientError('active', err);
    };
    activeClientListeners.set(client, listener);
    emitter.on('error', listener);
  });

  // pg-pool re-attaches its idleListener before emitting 'release', so detaching here never leaves
  // the client unprotected and prevents duplicate idle logging or listener leaks.
  target.on('release', (_err: unknown, client: unknown) => {
    detachActiveListener(client);
  });

  target.on('remove', (client: unknown) => {
    detachActiveListener(client);
  });
}

export const createPool = (): Pool => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env['SQL_HOST'],
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      max: Number(process.env['KRUG_PG_POOL_MAX'] || 10),
      idleTimeoutMillis: Number(process.env['KRUG_PG_IDLE_TIMEOUT_MS'] || 15000),
      connectionTimeoutMillis: Number(process.env['KRUG_PG_CONNECT_TIMEOUT_MS'] || 15000),
      statement_timeout: Number(process.env['KRUG_PG_STATEMENT_TIMEOUT_MS'] || 10000),
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
    });
  }
  attachPoolErrorHandlers(global._postgresPool);
  instrumentPoolQuery(global._postgresPool);
  return global._postgresPool;
};

export const pool = createPool();
export const db = drizzle(pool, { schema });
export type KrugDatabase = typeof db;
