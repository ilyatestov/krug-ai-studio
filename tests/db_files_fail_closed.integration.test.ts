import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import http from 'node:http';
import type { PoolClient } from 'pg';
import { db } from '../src/store.ts';
import { indexFileRecord, unindexFileRecord } from '../src/storeIndexes.ts';

let server: http.Server;
let baseUrl = '';
let pool: (typeof import('../src/db/index.ts'))['pool'];
let userId = 0;
let lockClient: PoolClient | null = null;
let staleFileId: number | null = null;
let aclChatId: number | null = null;
let aclWorkspaceId: number | null = null;
let aclOtherChatId: number | null = null;
const aclFileIds: number[] = [];
const aclStorageKeys: string[] = [];
const previousStatementTimeout = process.env.KRUG_PG_STATEMENT_TIMEOUT_MS;
const enabled = process.env.KRUG_RUN_POSTGRES_INTEGRATION_TESTS === '1' && Boolean(
  process.env.SQL_HOST && process.env.SQL_USER && process.env.SQL_PASSWORD && process.env.SQL_DB_NAME
);

async function request(
  path: string,
  token: string,
  options: { method?: string; body?: unknown } = {}
): Promise<{ status: number; json: any }> {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${baseUrl}${path}`, {
    method: options.method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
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

describe('PostgreSQL file routes fail closed on database read failures', { skip: !enabled }, () => {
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
    const password = 'StrongPassword123!';
    const registered = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: `file_fail_closed_${suffix}`, password }),
    });
    const registration = await registered.json() as any;
    assert.equal(registered.status, 200, JSON.stringify(registration));
    userId = Number(registration.user?.id || registration.id);
    assert.ok(userId > 0);

    const login = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: `file_fail_closed_${suffix}`, password }),
    });
    const loginResult = await login.json() as any;
    assert.equal(login.status, 200, JSON.stringify(loginResult));
    token = loginResult.token || loginResult.access_token;
    assert.ok(token);
  });

  after(async () => {
    if (lockClient) {
      await lockClient.query('ROLLBACK').catch(() => {});
      lockClient.release();
      lockClient = null;
    }
    if (staleFileId !== null) {
      const stale = db.files.get(staleFileId);
      if (stale) unindexFileRecord(stale);
      db.files.delete(staleFileId);
    }
    if (aclFileIds.length > 0) await pool.query('DELETE FROM public.files WHERE id = ANY($1::int[])', [aclFileIds]);
    if (aclStorageKeys.length > 0) await pool.query('DELETE FROM public.file_storage_gc WHERE storage_key = ANY($1::text[])', [aclStorageKeys]);
    if (aclWorkspaceId !== null) await pool.query('DELETE FROM public.workspaces WHERE id = $1', [aclWorkspaceId]);
    if (aclOtherChatId !== null) await pool.query('DELETE FROM public.chats WHERE id = $1', [aclOtherChatId]);
    if (aclChatId !== null) await pool.query('DELETE FROM public.chats WHERE id = $1', [aclChatId]);
    if (userId > 0) {
      await pool.query('DELETE FROM public.chats WHERE created_by = $1', [userId]);
      await pool.query('DELETE FROM public.users WHERE id = $1', [userId]);
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
    delete process.env.KRUG_ENABLE_DB_TESTS;
    delete process.env.KRUG_SKIP_AUTO_LISTEN;
    if (previousStatementTimeout === undefined) delete process.env.KRUG_PG_STATEMENT_TIMEOUT_MS;
    else process.env.KRUG_PG_STATEMENT_TIMEOUT_MS = previousStatementTimeout;
  });

  it('keeps deleted file metadata invisible when a replica still has a stale local copy', async () => {
    const upload = await fetch(`${baseUrl}/files/upload`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        filename: 'cross-replica-delete.txt',
        mime_type: 'text/plain',
        content_base64: Buffer.from('deleted on another replica').toString('base64'),
      }),
    });
    const uploaded = await upload.json() as any;
    assert.equal(upload.status, 200, JSON.stringify(uploaded));
    const fileId = Number(uploaded.id);
    assert.ok(fileId > 0);
    const staleRecord = db.files.get(fileId);
    assert.ok(staleRecord);

    const deleted = await fetch(`${baseUrl}/files/${fileId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(deleted.status, 200, await deleted.text());

    // Restore only the process-local record/indexes to simulate another replica
    // that has not yet observed the durable PostgreSQL deletion.
    db.files.set(fileId, staleRecord);
    indexFileRecord(staleRecord);
    staleFileId = fileId;

    const [download, listing, quota] = await Promise.all([
      request(`/files/${fileId}`, token),
      request('/files?limit=10', token),
      request('/files/quota', token),
    ]);
    assert.equal(download.status, 404, JSON.stringify(download.json));
    assert.equal(listing.status, 200, JSON.stringify(listing.json));
    assert.equal(listing.json.some((item: any) => item.id === fileId), false);
    assert.equal(quota.status, 200, JSON.stringify(quota.json));
    assert.equal(quota.json.user_used_bytes, 0);

    unindexFileRecord(staleRecord);
    db.files.delete(fileId);
    staleFileId = null;
  });

  it('uses the avatar writer lock order when download authorization overlaps a profile avatar update', async () => {
    const suffix = randomUUID().replace(/-/g, '').slice(0, 12);
    const upload = await fetch(`${baseUrl}/files/upload`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        filename: `avatar_lock_order_${suffix}.txt`,
        mime_type: 'text/plain',
        content_base64: Buffer.from('safe avatar lock ordering').toString('base64'),
      }),
    });
    const uploaded = await upload.json() as any;
    assert.equal(upload.status, 200, JSON.stringify(uploaded));
    const fileId = Number(uploaded.id);
    aclFileIds.push(fileId);

    lockClient = await pool.connect();
    await lockClient.query('BEGIN');
    await lockClient.query('SELECT id FROM public.users WHERE id = $1 FOR UPDATE', [userId]);

    const download = fetch(`${baseUrl}/files/${fileId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    await waitForLockWait('file-download-actor-acl-lock');

    await lockClient.query(
      'UPDATE public.users SET avatar_path = $2 WHERE id = $1',
      [userId, `/files/${fileId}?preview=1`]
    );
    await lockClient.query(
      "SELECT pg_advisory_xact_lock(hashtext($1))",
      [`krug:avatar-file:${fileId}`]
    );
    await lockClient.query('SELECT id FROM public.files WHERE id = $1 FOR KEY SHARE', [fileId]);
    await lockClient.query('COMMIT');
    lockClient.release();
    lockClient = null;

    const result = await download;
    assert.equal(result.status, 200, await result.text());
    await pool.query('UPDATE public.users SET avatar_path = NULL WHERE id = $1', [userId]);
  });

  it('requires live chat membership to delete chat-scoped uploads and blocks generic chat-avatar deletion', async () => {
    const suffix = randomUUID().replace(/-/g, '').slice(0, 12);
    const chatResult = await pool.query(
      "INSERT INTO public.chats (kind, title, created_by) VALUES ('group', $1, $2) RETURNING id",
      [`file_delete_acl_${suffix}`, userId]
    );
    aclChatId = Number(chatResult.rows[0].id);
    await pool.query(
      "INSERT INTO public.chat_members (chat_id, user_id, role) VALUES ($1, $2, 'owner')",
      [aclChatId, userId]
    );

    const insertFile = async (filename: string, chatId: number | null): Promise<number> => {
      const storageKey = `file-delete-acl-${suffix}-${filename}.enc`;
      aclStorageKeys.push(storageKey);
      const inserted = await pool.query(
        `INSERT INTO public.files
          (uploader_id, chat_id, filename, mime_type, size, stored_size, compressed, encrypted,
           key_id, iv_b64, auth_tag_b64, checksum, scan_status, storage_key, data_b64, created_at)
         VALUES ($1, $2, $3, 'text/plain', 1, 1, false, true, 'v1', $4, $5, $6, 'clean', $7, $8, NOW())
         RETURNING id`,
        [userId, chatId, filename, Buffer.alloc(12, 8).toString('base64'),
          Buffer.alloc(16, 9).toString('base64'), randomUUID().replace(/-/g, '').padEnd(64, '0').slice(0, 64),
          storageKey, Buffer.from('x').toString('base64')]
      );
      const id = Number(inserted.rows[0].id);
      aclFileIds.push(id);
      return id;
    };

    const chatFileId = await insertFile(`shared_${suffix}.txt`, aclChatId);
    lockClient = await pool.connect();
    await lockClient.query('BEGIN');
    await lockClient.query(
      'SELECT user_id FROM public.chat_members WHERE chat_id = $1 AND user_id = $2 FOR UPDATE',
      [aclChatId, userId]
    );
    const downloadRace = fetch(`${baseUrl}/files/${chatFileId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    await waitForLockWait('chat_members');
    await lockClient.query(
      'DELETE FROM public.chat_members WHERE chat_id = $1 AND user_id = $2',
      [aclChatId, userId]
    );
    await lockClient.query('COMMIT');
    lockClient.release();
    lockClient = null;
    const racedDownload = await downloadRace;
    assert.ok(
      racedDownload.status === 403 || racedDownload.status === 503,
      `download after membership revoke must not succeed: HTTP ${racedDownload.status} ${await racedDownload.text()}`
    );
    await pool.query(
      "INSERT INTO public.chat_members (chat_id, user_id, role) VALUES ($1, $2, 'owner')",
      [aclChatId, userId]
    );

    lockClient = await pool.connect();
    await lockClient.query('BEGIN');
    await lockClient.query("SELECT pg_advisory_xact_lock(hashtext('krug:file:user'), $1)", [userId]);
    const uploadRace = fetch(`${baseUrl}/files/upload`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        filename: `revoked_during_upload_${suffix}.txt`,
        mime_type: 'text/plain',
        content_base64: Buffer.from('must not persist after membership revocation').toString('base64'),
        chat_id: aclChatId,
      }),
    });
    await waitForLockWait('pg_advisory_xact_lock');
    await pool.query('DELETE FROM public.chat_members WHERE chat_id = $1 AND user_id = $2', [aclChatId, userId]);
    await lockClient.query('ROLLBACK');
    lockClient.release();
    lockClient = null;
    const racedUpload = await uploadRace;
    const racedUploadBody = await racedUpload.json() as any;
    assert.equal(racedUpload.status, 403, JSON.stringify(racedUploadBody));
    const racedFile = await pool.query(
      'SELECT id FROM public.files WHERE uploader_id = $1 AND filename = $2',
      [userId, `revoked_during_upload_${suffix}.txt`]
    );
    assert.equal(racedFile.rowCount, 0, 'upload must revalidate membership inside the insert transaction');

    await pool.query(
      "INSERT INTO public.chat_members (chat_id, user_id, role) VALUES ($1, $2, 'owner')",
      [aclChatId, userId]
    );
    lockClient = await pool.connect();
    await lockClient.query('BEGIN');
    await lockClient.query('LOCK TABLE public.files IN ACCESS EXCLUSIVE MODE');
    const listRace = fetch(`${baseUrl}/files?chat_id=${aclChatId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const quotaRace = fetch(`${baseUrl}/files/quota?chat_id=${aclChatId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    await waitForLockWait('from "files"', 2);
    const revokeDuringReads = pool.query(
      'DELETE FROM public.chat_members WHERE chat_id = $1 AND user_id = $2',
      [aclChatId, userId]
    );
    await waitForLockWait('DELETE FROM public.chat_members');
    await lockClient.query('ROLLBACK');
    lockClient.release();
    lockClient = null;
    const [listedDuringRevoke, quotaDuringRevoke] = await Promise.all([listRace, quotaRace]);
    assert.equal(listedDuringRevoke.status, 200, await listedDuringRevoke.text());
    assert.equal(quotaDuringRevoke.status, 200, await quotaDuringRevoke.text());
    await revokeDuringReads;

    const revokedDownload = await fetch(`${baseUrl}/files/${chatFileId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(revokedDownload.status, 403, await revokedDownload.text());
    const [revokedList, revokedQuota] = await Promise.all([
      fetch(`${baseUrl}/files?chat_id=${aclChatId}`, { headers: { Authorization: `Bearer ${token}` } }),
      fetch(`${baseUrl}/files/quota?chat_id=${aclChatId}`, { headers: { Authorization: `Bearer ${token}` } }),
    ]);
    assert.equal(revokedList.status, 403, await revokedList.text());
    assert.equal(revokedQuota.status, 403, await revokedQuota.text());
    const revokedDelete = await fetch(`${baseUrl}/files/${chatFileId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(revokedDelete.status, 403, await revokedDelete.text());
    const stillPresent = await pool.query('SELECT id FROM public.files WHERE id = $1', [chatFileId]);
    assert.equal(stillPresent.rowCount, 1, 'revoked uploader must not delete the shared file');

    await pool.query(
      "INSERT INTO public.chat_members (chat_id, user_id, role) VALUES ($1, $2, 'owner')",
      [aclChatId, userId]
    );
    const activeDelete = await fetch(`${baseUrl}/files/${chatFileId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(activeDelete.status, 200, await activeDelete.text());

    const messageFileId = await insertFile(`message_attachment_${suffix}.txt`, null);
    await pool.query(
      "INSERT INTO public.messages (chat_id, sender_id, body, file_id) VALUES ($1, $2, 'shared attachment', $3)",
      [aclChatId, userId, messageFileId]
    );
    await pool.query('DELETE FROM public.chat_members WHERE chat_id = $1 AND user_id = $2', [aclChatId, userId]);
    const revokedAttachmentDelete = await fetch(`${baseUrl}/files/${messageFileId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(revokedAttachmentDelete.status, 403, await revokedAttachmentDelete.text());
    const revokedAttachmentDownload = await fetch(`${baseUrl}/files/${messageFileId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(revokedAttachmentDownload.status, 403, await revokedAttachmentDownload.text());
    const attachmentStillPresent = await pool.query('SELECT id FROM public.files WHERE id = $1', [messageFileId]);
    assert.equal(attachmentStillPresent.rowCount, 1, 'a former member must not delete a file referenced by a chat message');

    const otherChatResult = await pool.query(
      "INSERT INTO public.chats (kind, title, created_by) VALUES ('group', $1, $2) RETURNING id",
      [`file_read_acl_other_${suffix}`, userId]
    );
    aclOtherChatId = Number(otherChatResult.rows[0].id);
    await pool.query(
      "INSERT INTO public.chat_members (chat_id, user_id, role) VALUES ($1, $2, 'owner')",
      [aclOtherChatId, userId]
    );
    const uploaded = await fetch(`${baseUrl}/files/upload`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        filename: `multi_chat_${suffix}.txt`,
        mime_type: 'text/plain',
        content_base64: Buffer.from('accessible through the second chat').toString('base64'),
      }),
    });
    const uploadedResult = await uploaded.json() as any;
    assert.equal(uploaded.status, 200, JSON.stringify(uploadedResult));
    const multiChatFileId = Number(uploadedResult.id);
    aclFileIds.push(multiChatFileId);
    await pool.query(
      'INSERT INTO public.messages (chat_id, sender_id, body, file_id) VALUES ($1, $2, $3, $4), ($5, $2, $6, $4)',
      [aclChatId, userId, 'first chat reference', multiChatFileId, aclOtherChatId, 'second chat reference']
    );
    const multiChatDownload = await fetch(`${baseUrl}/files/${multiChatFileId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(multiChatDownload.status, 200, await multiChatDownload.text());

    const avatarFileId = await insertFile(`chat_avatar_${suffix}.txt`, null);
    await pool.query('UPDATE public.chats SET avatar_path = $2 WHERE id = $1', [aclChatId, `/files/${avatarFileId}`]);
    await pool.query('UPDATE public.users SET avatar_path = $2 WHERE id = $1', [userId, `/files/${avatarFileId}`]);
    const sharedAvatarDownload = await fetch(`${baseUrl}/files/${avatarFileId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(sharedAvatarDownload.status, 403, await sharedAvatarDownload.text());
    const avatarDelete = await fetch(`${baseUrl}/files/${avatarFileId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(avatarDelete.status, 403, await avatarDelete.text());
    const avatarStillPresent = await pool.query('SELECT id FROM public.files WHERE id = $1', [avatarFileId]);
    assert.equal(avatarStillPresent.rowCount, 1, 'generic file deletion must not bypass chat-avatar controls');

    await pool.query('UPDATE public.chats SET avatar_path = NULL WHERE id = $1', [aclChatId]);
    await pool.query('UPDATE public.users SET avatar_path = NULL WHERE id = $1', [userId]);
    const personalDelete = await fetch(`${baseUrl}/files/${avatarFileId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(personalDelete.status, 200, await personalDelete.text());
  });

  it('rechecks chat membership while listing chat and workspace media during revocation', async () => {
    assert.ok(aclChatId);
    await pool.query(
      "INSERT INTO public.chat_members (chat_id, user_id, role) VALUES ($1, $2, 'owner') ON CONFLICT DO NOTHING",
      [aclChatId, userId]
    );
    const workspace = await request('/workspaces', token, {
      method: 'POST',
      body: { name: `media_acl_${randomUUID().slice(0, 8)}`, color: '#2563eb' },
    });
    assert.equal(workspace.status, 200, JSON.stringify(workspace.json));
    aclWorkspaceId = Number(workspace.json.workspace.id);
    const linkedChat = await request(`/workspaces/${aclWorkspaceId}/chats`, token, {
      method: 'POST',
      body: { chat_id: aclChatId },
    });
    assert.equal(linkedChat.status, 200, JSON.stringify(linkedChat.json));
    const marker = `media_acl_revoke_${randomUUID()}`;
    await pool.query(
      'INSERT INTO public.messages (chat_id, sender_id, body) VALUES ($1, $2, $3)',
      [aclChatId, userId, marker]
    );

    lockClient = await pool.connect();
    await lockClient.query('BEGIN');
    await lockClient.query(
      'SELECT user_id FROM public.chat_members WHERE chat_id = $1 AND user_id = $2 FOR UPDATE',
      [aclChatId, userId]
    );
    const chatMedia = request(`/chats/${aclChatId}/media`, token);
    const workspaceMedia = request(`/workspaces/${aclWorkspaceId}/media`, token);
    await waitForLockWait('chat-access-member-acl-lock', 2);
    await lockClient.query(
      'DELETE FROM public.chat_members WHERE chat_id = $1 AND user_id = $2',
      [aclChatId, userId]
    );
    await lockClient.query('COMMIT');
    lockClient.release();
    lockClient = null;

    const [chatResult, workspaceResult] = await Promise.all([chatMedia, workspaceMedia]);
    assert.equal(chatResult.status, 403, JSON.stringify(chatResult.json));
    assert.equal(workspaceResult.status, 200, JSON.stringify(workspaceResult.json));
    assert.equal(workspaceResult.json.chat_count, 0);
    assert.equal(workspaceResult.json.items.some((item: any) => String(item.body).includes(marker)), false);
  });

  it('returns 503 when authoritative attachment-reference checks fail during deletion', async () => {
    const suffix = randomUUID().replace(/-/g, '').slice(0, 12);
    const storageKey = `file-delete-acl-db-failure-${suffix}.enc`;
    aclStorageKeys.push(storageKey);
    const inserted = await pool.query(
      `INSERT INTO public.files
        (uploader_id, filename, mime_type, size, stored_size, compressed, encrypted,
         key_id, iv_b64, auth_tag_b64, checksum, scan_status, storage_key, data_b64, created_at)
       VALUES ($1, $2, 'text/plain', 1, 1, false, true, 'v1', $3, $4, $5, 'clean', $6, $7, NOW())
       RETURNING id`,
      [userId, `acl_db_failure_${suffix}.txt`, Buffer.alloc(12, 10).toString('base64'),
        Buffer.alloc(16, 11).toString('base64'), randomUUID().replace(/-/g, '').padEnd(64, '0').slice(0, 64),
        storageKey, Buffer.from('x').toString('base64')]
    );
    const fileId = Number(inserted.rows[0].id);
    aclFileIds.push(fileId);

    lockClient = await pool.connect();
    await lockClient.query('BEGIN');
    await lockClient.query('LOCK TABLE public.messages IN ACCESS EXCLUSIVE MODE');

    const readResponse = await fetch(`${baseUrl}/files/${fileId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(readResponse.status, 503, await readResponse.text());

    const response = await fetch(`${baseUrl}/files/${fileId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(response.status, 503, await response.text());

    await lockClient.query('ROLLBACK');
    lockClient.release();
    lockClient = null;
    const stillPresent = await pool.query('SELECT id FROM public.files WHERE id = $1', [fileId]);
    assert.equal(stillPresent.rowCount, 1, 'a failed ACL lookup must not delete the file');
  });

  it('returns 503 instead of consulting stale local file state after PostgreSQL becomes unavailable', async () => {
    // Hold an ACCESS EXCLUSIVE lock from a separate connection. Repository reads
    // hit PostgreSQL, time out, and must return 503 instead of falling back to cache.
    lockClient = await pool.connect();
    await lockClient.query('BEGIN');
    await lockClient.query('LOCK TABLE public.files IN ACCESS EXCLUSIVE MODE');

    const [download, listing, quota] = await Promise.all([
      request('/files/2147483000', token),
      request('/files?limit=10', token),
      request('/files/quota', token),
    ]);
    assert.equal(download.status, 503, JSON.stringify(download.json));
    assert.equal(listing.status, 503, JSON.stringify(listing.json));
    assert.equal(quota.status, 503, JSON.stringify(quota.json));
  });
});
