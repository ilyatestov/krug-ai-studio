import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import http from 'node:http';
import type { PoolClient } from 'pg';
import { db } from '../src/store.ts';

let server: http.Server;
let baseUrl = '';
let pool: (typeof import('../src/db/index.ts'))['pool'];
let userId = 0;
let chatId = 0;
let messageId = 0;
let russianMessageId = 0;
const postedMessageIds: number[] = [];
const createdUserIds: number[] = [];
let lockClient: PoolClient | null = null;
const previousStatementTimeout = process.env.KRUG_PG_STATEMENT_TIMEOUT_MS;
const enabled = process.env.KRUG_RUN_POSTGRES_INTEGRATION_TESTS === '1' && Boolean(
  process.env.SQL_HOST && process.env.SQL_USER && process.env.SQL_PASSWORD && process.env.SQL_DB_NAME
);

async function request(path: string, token: string): Promise<{ status: number; json: any }> {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const raw = await response.text();
  let json: any = null;
  try {
    json = raw ? JSON.parse(raw) : null;
  } catch {
    json = { raw };
  }
  return { status: response.status, json };
}

async function postMessage(path: string, token: string, body: string): Promise<{ status: number; json: any }> {
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ body, msg_type: 'text' }),
  });
  const raw = await response.text();
  let json: any = null;
  try {
    json = raw ? JSON.parse(raw) : null;
  } catch {
    json = { raw };
  }
  return { status: response.status, json };
}

async function waitForLockWait(queryPattern: string, minimumCount = 1): Promise<void> {
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    const waiting = await pool.query(
      `SELECT pid FROM pg_stat_activity
       WHERE datname = current_database()
         AND state = 'active'
         AND wait_event_type = 'Lock'
         AND query ILIKE $1
         AND pid <> pg_backend_pid()
       LIMIT $2`,
      [`%${queryPattern}%`, minimumCount]
    );
    if ((waiting.rowCount ?? 0) >= minimumCount) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert.fail(`Timed out waiting for ${minimumCount} database lock wait(s) matching ${queryPattern}`);
}

describe('PostgreSQL message history and search fail closed', { skip: !enabled }, () => {
  let token = '';

  before(async () => {
    process.env.KRUG_ENABLE_DB_TESTS = '1';
    process.env.KRUG_SKIP_AUTO_LISTEN = '1';
    process.env.KRUG_PG_STATEMENT_TIMEOUT_MS = '500';

    const serverModule = await import('../server.ts');
    ({ pool } = await import('../src/db/index.ts'));
    const app = serverModule.createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const address = server.address();
        if (address && typeof address === 'object') baseUrl = `http://127.0.0.1:${address.port}`;
        resolve();
      });
    });

    const suffix = randomUUID().replace(/-/g, '').slice(0, 12);
    const username = `message_reads_${suffix}`;
    const password = 'StrongPassword123!';
    const registered = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const registration = await registered.json() as any;
    assert.equal(registered.status, 200, JSON.stringify(registration));
    userId = Number(registration.user?.id || registration.id);
    assert.ok(userId > 0);

    const login = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const loginResult = await login.json() as any;
    assert.equal(login.status, 200, JSON.stringify(loginResult));
    token = loginResult.token || loginResult.access_token;
    assert.ok(token);

    const chat = await pool.query(
      "INSERT INTO public.chats (kind, title, created_by) VALUES ('group', $1, $2) RETURNING id",
      [`message_reads_chat_${suffix}`, userId]
    );
    chatId = Number(chat.rows[0].id);
    await pool.query(
      "INSERT INTO public.chat_members (chat_id, user_id, role) VALUES ($1, $2, 'owner')",
      [chatId, userId]
    );
  });

  after(async () => {
    if (lockClient) {
      await lockClient.query('ROLLBACK').catch(() => {});
      lockClient.release();
      lockClient = null;
    }
    if (messageId > 0) await pool.query('DELETE FROM public.messages WHERE id = $1', [messageId]);
    if (russianMessageId > 0) await pool.query('DELETE FROM public.messages WHERE id = $1', [russianMessageId]);
    if (postedMessageIds.length > 0) await pool.query('DELETE FROM public.messages WHERE id = ANY($1::int[])', [postedMessageIds]);
    if (chatId > 0) await pool.query('DELETE FROM public.chats WHERE id = $1', [chatId]);
    if (userId > 0) await pool.query('DELETE FROM public.chats WHERE created_by = $1', [userId]);
    if (createdUserIds.length > 0) await pool.query('DELETE FROM public.users WHERE id = ANY($1::int[])', [createdUserIds]);
    if (userId > 0) await pool.query('DELETE FROM public.users WHERE id = $1', [userId]);
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
    delete process.env.KRUG_ENABLE_DB_TESTS;
    delete process.env.KRUG_SKIP_AUTO_LISTEN;
    if (previousStatementTimeout === undefined) delete process.env.KRUG_PG_STATEMENT_TIMEOUT_MS;
    else process.env.KRUG_PG_STATEMENT_TIMEOUT_MS = previousStatementTimeout;
  });

  it('serves history and both search endpoints from PostgreSQL on a cold message cache', async () => {
    const inserted = await pool.query(
      'INSERT INTO public.messages (chat_id, sender_id, body, msg_type) VALUES ($1, $2, $3, \'text\') RETURNING id',
      [chatId, userId, 'authoritative-needle cold-replica']
    );
    messageId = Number(inserted.rows[0].id);
    db.messages.delete(messageId);

    const [history, chatSearch, globalSearch] = await Promise.all([
      request(`/chats/${chatId}/messages?limit=20`, token),
      request(`/chats/${chatId}/messages/search?q=authoritative-needle`, token),
      request('/search?q=authoritative-needle', token),
    ]);

    assert.equal(history.status, 200, JSON.stringify(history.json));
    assert.ok(history.json.some((message: any) => message.id === messageId));
    assert.equal(chatSearch.status, 200, JSON.stringify(chatSearch.json));
    assert.ok(chatSearch.json.messages.some((message: any) => message.id === messageId));
    assert.equal(globalSearch.status, 200, JSON.stringify(globalSearch.json));
    assert.ok(globalSearch.json.messages.some((message: any) => message.id === messageId));

    const russianInserted = await pool.query(
      'INSERT INTO public.messages (chat_id, sender_id, body, msg_type) VALUES ($1, $2, $3, \'text\') RETURNING id',
      [chatId, userId, 'Во дворе стоят новые машины']
    );
    russianMessageId = Number(russianInserted.rows[0].id);
    const inflectionSearch = await request(`/chats/${chatId}/messages/search?q=${encodeURIComponent('машина')}`, token);
    assert.equal(inflectionSearch.status, 200, JSON.stringify(inflectionSearch.json));
    assert.ok(inflectionSearch.json.messages.some((message: any) => message.id === russianMessageId));
  });

  it('does not expose chat or global search results when revocation races with search', async () => {
    const marker = `search-revocation-race-${randomUUID()}`;
    const chat = await pool.query('SELECT title FROM public.chats WHERE id = $1', [chatId]);
    const query = String(chat.rows[0]?.title || '');
    assert.ok(query);
    const inserted = await pool.query(
      'INSERT INTO public.messages (chat_id, sender_id, body, msg_type) VALUES ($1, $2, $3, \'text\') RETURNING id',
      [chatId, userId, `${query} ${marker}`]
    );
    postedMessageIds.push(Number(inserted.rows[0].id));

    lockClient = await pool.connect();
    await lockClient.query('BEGIN');
    await lockClient.query(
      'SELECT user_id FROM public.chat_members WHERE chat_id = $1 AND user_id = $2 FOR UPDATE',
      [chatId, userId]
    );
    const chatSearch = request(`/chats/${chatId}/messages/search?q=${encodeURIComponent(query)}`, token);
    await waitForLockWait('chat_members');
    await lockClient.query('DELETE FROM public.chat_members WHERE chat_id = $1 AND user_id = $2', [chatId, userId]);
    await lockClient.query('COMMIT');
    lockClient.release();
    lockClient = null;

    const chatResult = await chatSearch;
    assert.equal(chatResult.status, 403, JSON.stringify(chatResult.json));

    await pool.query(
      "INSERT INTO public.chat_members (chat_id, user_id, role) VALUES ($1, $2, 'owner') ON CONFLICT (chat_id, user_id) DO UPDATE SET role = EXCLUDED.role",
      [chatId, userId]
    );
    lockClient = await pool.connect();
    await lockClient.query('BEGIN');
    await lockClient.query(
      'SELECT user_id FROM public.chat_members WHERE chat_id = $1 AND user_id = $2 FOR UPDATE',
      [chatId, userId]
    );
    const globalSearch = request(`/search?q=${encodeURIComponent(query)}`, token);
    await waitForLockWait('chat_members');
    await lockClient.query('DELETE FROM public.chat_members WHERE chat_id = $1 AND user_id = $2', [chatId, userId]);
    await lockClient.query('COMMIT');
    lockClient.release();
    lockClient = null;
    const globalResult = await globalSearch;

    assert.equal(globalResult.status, 200, JSON.stringify(globalResult.json));
    assert.equal(globalResult.json.messages.some((item: any) => String(item.body).includes(marker)), false);
    assert.equal(globalResult.json.chats.some((item: any) => item.id === chatId), false);

    await pool.query(
      "INSERT INTO public.chat_members (chat_id, user_id, role) VALUES ($1, $2, 'owner') ON CONFLICT (chat_id, user_id) DO UPDATE SET role = EXCLUDED.role",
      [chatId, userId]
    );
  });

  it('does not expose GraphQL chat history or chat listings after membership revocation', async () => {
    const marker = `graphql-revocation-race-${randomUUID()}`;
    const inserted = await pool.query(
      'INSERT INTO public.messages (chat_id, sender_id, body, msg_type) VALUES ($1, $2, $3, \'text\') RETURNING id',
      [chatId, userId, marker]
    );
    postedMessageIds.push(Number(inserted.rows[0].id));

    lockClient = await pool.connect();
    await lockClient.query('BEGIN');
    await lockClient.query(
      'SELECT user_id FROM public.chat_members WHERE chat_id = $1 AND user_id = $2 FOR UPDATE',
      [chatId, userId]
    );
    const graphqlHistory = fetch(`${baseUrl}/graphql`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `query { messages(chatId: ${chatId}, limit: 50) { id body } }`,
      }),
    }).then(async (response) => ({ status: response.status, json: await response.json() as any }));
    await waitForLockWait('chat-member-read-acl-lock');
    await lockClient.query(
      'DELETE FROM public.chat_members WHERE chat_id = $1 AND user_id = $2',
      [chatId, userId]
    );
    await lockClient.query('COMMIT');
    lockClient.release();
    lockClient = null;

    const historyResult = await graphqlHistory;
    assert.equal(historyResult.status, 400, JSON.stringify(historyResult.json));
    assert.ok(historyResult.json.errors?.some((error: any) =>
      String(error.message).includes('Доступ запрещен')));
    assert.equal(JSON.stringify(historyResult.json).includes(marker), false);

    const graphqlChats = fetch(`${baseUrl}/graphql`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'query { chats { id title } }' }),
    }).then(async (response) => ({ status: response.status, json: await response.json() as any }));
    const chatsResult = await graphqlChats;
    assert.equal(chatsResult.status, 200, JSON.stringify(chatsResult.json));
    assert.equal(chatsResult.json.data?.chats?.some((chat: any) => chat.id === chatId), false);

    await pool.query(
      "INSERT INTO public.chat_members (chat_id, user_id, role) VALUES ($1, $2, 'owner') ON CONFLICT (chat_id, user_id) DO UPDATE SET role = EXCLUDED.role",
      [chatId, userId]
    );
  });

  it('does not use a stale owner role for bulk message deletion after demotion', async () => {
    const secondUser = await pool.query(
      'INSERT INTO public.users (username, password_hash, salt) VALUES ($1, $2, $3) RETURNING id',
      [`bulk_demote_${randomUUID().replace(/-/g, '').slice(0, 12)}`, 'integration-test-hash', 'integration-test-salt']
    );
    const secondUserId = Number(secondUser.rows[0].id);
    createdUserIds.push(secondUserId);
    await pool.query(
      "INSERT INTO public.chat_members (chat_id, user_id, role) VALUES ($1, $2, 'member')",
      [chatId, secondUserId]
    );
    const inserted = await pool.query(
      'INSERT INTO public.messages (chat_id, sender_id, body, msg_type) VALUES ($1, $2, $3, \'text\') RETURNING id',
      [chatId, secondUserId, `bulk-demotion-race-${randomUUID()}`]
    );
    const insertedId = Number(inserted.rows[0].id);
    postedMessageIds.push(insertedId);

    lockClient = await pool.connect();
    await lockClient.query('BEGIN');
    await lockClient.query(
      'SELECT role FROM public.chat_members WHERE chat_id = $1 AND user_id = $2 FOR UPDATE',
      [chatId, userId]
    );
    const deleteResponse = fetch(`${baseUrl}/chats/${chatId}/messages/bulk-delete`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message_ids: [insertedId] }),
    }).then(async (response) => ({ status: response.status, json: await response.json() as any }));
    await waitForLockWait('chat-access-member-acl-lock');
    await lockClient.query(
      "UPDATE public.chat_members SET role = 'member' WHERE chat_id = $1 AND user_id = $2",
      [chatId, userId]
    );
    await lockClient.query('COMMIT');
    lockClient.release();
    lockClient = null;

    const demotedResult = await deleteResponse;
    assert.equal(demotedResult.status, 200, JSON.stringify(demotedResult.json));
    assert.equal(demotedResult.json.deleted, 0);
    const kept = await pool.query('SELECT id, is_deleted FROM public.messages WHERE id = $1', [insertedId]);
    assert.equal(Number(kept.rows[0]?.is_deleted), 0);

    await pool.query(
      "UPDATE public.chat_members SET role = 'owner' WHERE chat_id = $1 AND user_id = $2",
      [chatId, userId]
    );
  });

  it('does not expose chat tasks when membership revocation races with task listing', async () => {
    const marker = `task-revocation-race-${randomUUID()}`;
    await pool.query(
      'INSERT INTO public.chat_tasks (chat_id, title, created_by) VALUES ($1, $2, $3)',
      [chatId, marker, userId]
    );

    lockClient = await pool.connect();
    await lockClient.query('BEGIN');
    await lockClient.query(
      'SELECT user_id FROM public.chat_members WHERE chat_id = $1 AND user_id = $2 FOR UPDATE',
      [chatId, userId]
    );
    const taskListing = request(`/chats/${chatId}/tasks`, token);
    await waitForLockWait('task-member-acl-lock');
    await lockClient.query('DELETE FROM public.chat_members WHERE chat_id = $1 AND user_id = $2', [chatId, userId]);
    await lockClient.query('COMMIT');
    lockClient.release();
    lockClient = null;

    const result = await taskListing;
    assert.equal(result.status, 403, JSON.stringify(result.json));
    assert.equal(JSON.stringify(result.json).includes(marker), false);
    await pool.query(
      "INSERT INTO public.chat_members (chat_id, user_id, role) VALUES ($1, $2, 'owner') ON CONFLICT (chat_id, user_id) DO UPDATE SET role = EXCLUDED.role",
      [chatId, userId]
    );
  });

  it('does not expose the chat roster when membership revocation races with roster loading', async () => {
    const suffix = randomUUID().replace(/-/g, '');
    const peerResult = await pool.query(
      'INSERT INTO public.users (username, password_hash, salt) VALUES ($1, $2, $3) RETURNING id',
      [`roster_peer_${suffix}`, 'integration-test-hash', 'integration-test-salt']
    );
    const peerId = Number(peerResult.rows[0].id);
    createdUserIds.push(peerId);
    await pool.query(
      "INSERT INTO public.chat_members (chat_id, user_id, role) VALUES ($1, $2, 'member')",
      [chatId, peerId]
    );

    lockClient = await pool.connect();
    await lockClient.query('BEGIN');
    await lockClient.query(
      'SELECT user_id FROM public.chat_members WHERE chat_id = $1 AND user_id = $2 FOR UPDATE',
      [chatId, userId]
    );
    const rosterRequest = request(`/chats/${chatId}/members`, token);
    await waitForLockWait('chat-roster-member-acl-lock');
    await lockClient.query('DELETE FROM public.chat_members WHERE chat_id = $1 AND user_id = $2', [chatId, userId]);
    await lockClient.query('COMMIT');
    lockClient.release();
    lockClient = null;

    const result = await rosterRequest;
    assert.equal(result.status, 403, JSON.stringify(result.json));
    assert.equal(JSON.stringify(result.json).includes(`roster_peer_${suffix}`), false);
    await pool.query(
      "INSERT INTO public.chat_members (chat_id, user_id, role) VALUES ($1, $2, 'owner') ON CONFLICT (chat_id, user_id) DO UPDATE SET role = EXCLUDED.role",
      [chatId, userId]
    );
  });

  it('does not reintroduce a stale cached message after PostgreSQL marks it deleted', async () => {
    assert.ok(messageId > 0);
    const warm = await request(`/chats/${chatId}/messages?limit=20`, token);
    assert.equal(warm.status, 200);
    assert.ok(db.messages.has(messageId));

    await pool.query('UPDATE public.messages SET is_deleted = 1 WHERE id = $1', [messageId]);
    const [history, chatSearch, globalSearch] = await Promise.all([
      request(`/chats/${chatId}/messages?limit=20`, token),
      request(`/chats/${chatId}/messages/search?q=authoritative-needle`, token),
      request('/search?q=authoritative-needle', token),
    ]);

    assert.equal(history.status, 200, JSON.stringify(history.json));
    assert.equal(history.json.some((message: any) => message.id === messageId), false);
    assert.equal(chatSearch.status, 200, JSON.stringify(chatSearch.json));
    assert.equal(chatSearch.json.messages.some((message: any) => message.id === messageId), false);
    assert.equal(globalSearch.status, 200, JSON.stringify(globalSearch.json));
    assert.equal(globalSearch.json.messages.some((message: any) => message.id === messageId), false);
  });

  it('rejects a post when the replica has stale membership after PostgreSQL revocation', async () => {
    const warm = await request(`/chats/${chatId}/messages?limit=20`, token);
    assert.equal(warm.status, 200, JSON.stringify(warm.json));
    assert.ok(db.chatMembers.some((member) => member.chat_id === chatId && member.user_id === userId),
      'the local replica must hold the original membership before revocation');

    await pool.query('DELETE FROM public.chat_members WHERE chat_id = $1 AND user_id = $2', [chatId, userId]);
    assert.ok(db.chatMembers.some((member) => member.chat_id === chatId && member.user_id === userId),
      'the local membership cache intentionally remains stale');

    const deniedBody = `stale-revoked-post-${randomUUID()}`;
    try {
      const denied = await postMessage(`/chats/${chatId}/messages`, token, deniedBody);
      assert.equal(denied.status, 403, JSON.stringify(denied.json));
      const persistedDenied = await pool.query(
        'SELECT id FROM public.messages WHERE chat_id = $1 AND body = $2',
        [chatId, deniedBody]
      );
      assert.equal(persistedDenied.rowCount, 0, 'a revoked member must not persist a message');
    } finally {
      await pool.query(
        "INSERT INTO public.chat_members (chat_id, user_id, role) VALUES ($1, $2, 'owner') ON CONFLICT (chat_id, user_id) DO UPDATE SET role = EXCLUDED.role",
        [chatId, userId]
      );
    }

    const allowedBody = `active-member-post-${randomUUID()}`;
    const allowed = await postMessage(`/chats/${chatId}/messages`, token, allowedBody);
    assert.equal(allowed.status, 200, JSON.stringify(allowed.json));
    const allowedId = Number(allowed.json.id);
    assert.ok(allowedId > 0);
    postedMessageIds.push(allowedId);
    const persistedAllowed = await pool.query(
      'SELECT id FROM public.messages WHERE id = $1 AND body = $2',
      [allowedId, allowedBody]
    );
    assert.equal(persistedAllowed.rowCount, 1, 'a currently authorized member can post');
  });

  it('returns 503 when the authoritative post-access check cannot read current membership', async () => {
    const body = `post-access-db-failure-${randomUUID()}`;
    lockClient = await pool.connect();
    await lockClient.query('BEGIN');
    await lockClient.query('LOCK TABLE public.chat_members IN ACCESS EXCLUSIVE MODE');

    try {
      const denied = await postMessage(`/chats/${chatId}/messages`, token, body);
      assert.equal(denied.status, 503, JSON.stringify(denied.json));
    } finally {
      await lockClient.query('ROLLBACK').catch(() => {});
      lockClient.release();
      lockClient = null;
    }

    const persisted = await pool.query(
      'SELECT id FROM public.messages WHERE chat_id = $1 AND body = $2',
      [chatId, body]
    );
    assert.equal(persisted.rowCount, 0, 'a failed access check must not persist a message');
  });

  it('returns 503 instead of falling back to local message cache when PostgreSQL reads fail', async () => {
    lockClient = await pool.connect();
    await lockClient.query('BEGIN');
    await lockClient.query('LOCK TABLE public.messages IN ACCESS EXCLUSIVE MODE');

    const [history, chatSearch, globalSearch] = await Promise.all([
      request(`/chats/${chatId}/messages?limit=20`, token),
      request(`/chats/${chatId}/messages/search?q=authoritative-needle`, token),
      request('/search?q=authoritative-needle', token),
    ]);

    assert.equal(history.status, 503, JSON.stringify(history.json));
    assert.equal(chatSearch.status, 503, JSON.stringify(chatSearch.json));
    assert.equal(globalSearch.status, 503, JSON.stringify(globalSearch.json));
  });
});
