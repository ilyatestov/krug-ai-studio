import { and, asc, count, desc, eq, gt, gte, ilike, inArray, isNull, like, lt, lte, or, sql } from 'drizzle-orm';
import { db as pgDb } from './index.ts';
import { mapChatRow, mapMessageRow, mergeMessageIntoMemDb, toIso } from './repoMappers.ts';
import { DatabasePersistenceError, getCustomDbBackendForTests, isDbPersistenceActive, type DbMessagesQueryOptions, type DrizzleExecutor } from './repoTypes.ts';
import { auditLog, chatMembers, chatTasks, chats, fileStorageGc, files, messages, pollVotes, polls, pushSubscriptions, users } from './schema.ts';
import type { AuditLogRecord, ChatMemberRecord, ChatRecord, FileRecord, MessageRecord, PollRecord, PollVoteRecord } from '../store.ts';

export async function fetchPollByIdFromDb(pollId: number): Promise<PollRecord | null | undefined> {
  if (!useAuthoritativePostgresReads()) return undefined;
  try {
    const rows = await pgDb.select().from(polls).where(eq(polls.id, pollId)).limit(1);
    const row = rows[0];
    if (!row) return null;
    let options: Array<{ id: number; text: string }> = [];
    try {
      const parsed = JSON.parse(row.optionsJson);
      if (Array.isArray(parsed)) {
        options = parsed
          .map((option) => ({ id: Number(option?.id), text: String(option?.text || '') }))
          .filter((option) => Number.isInteger(option.id) && option.id > 0);
      }
    } catch {
      options = [];
    }
    return {
      id: Number(row.id),
      chat_id: Number(row.chatId),
      message_id: Number(row.messageId),
      creator_id: Number(row.creatorId),
      question: String(row.question),
      options,
      allows_multiple: Boolean(row.allowsMultiple),
      is_closed: Boolean(row.isClosed),
      created_at: toIso(row.createdAt),
      closed_at: row.closedAt ? toIso(row.closedAt) : null,
    };
  } catch (error) {
    throw new DatabasePersistenceError('Не удалось получить опрос из базы данных', 503, { cause: error });
  }
}

export async function fetchPollVotesByUserFromDb(pollId: number, userId: number): Promise<PollVoteRecord[] | null | undefined> {
  if (!useAuthoritativePostgresReads()) return undefined;
  try {
    const rows = await pgDb.select().from(pollVotes)
      .where(and(eq(pollVotes.pollId, pollId), eq(pollVotes.userId, userId)));
    return rows.map((row) => ({
      poll_id: Number(row.pollId),
      user_id: Number(row.userId),
      option_id: Number(row.optionId),
      created_at: toIso(row.createdAt),
    }));
  } catch (error) {
    throw new DatabasePersistenceError('Не удалось получить голоса опроса из базы данных', 503, { cause: error });
  }
}


function mapDbFileRow(row: typeof files.$inferSelect): FileRecord {
  return {
    id: row.id, uploader_id: row.uploaderId, chat_id: row.chatId,
    filename: row.filename, mime_type: row.mimeType, size: row.size,
    stored_size: row.storedSize, compressed: row.compressed, encrypted: row.encrypted,
    key_id: row.keyId || 'v1', storage_key: row.storageKey ?? null,
    iv: Buffer.from(row.ivB64, 'base64'), auth_tag: Buffer.from(row.authTagB64, 'base64'),
    checksum: row.checksum, scan_status: row.scanStatus,
    data: Buffer.from(row.dataB64 || '', 'base64'), created_at: toIso(row.createdAt),
    expires_at: row.expiresAt ? row.expiresAt.getTime() : null,
  };
}

export async function fetchFileFromDb(fileId: number): Promise<FileRecord | null | undefined> {
  if (!useAuthoritativePostgresReads()) return undefined;
  try {
    const rows = await pgDb.select().from(files).where(eq(files.id, fileId)).limit(1);
    return rows[0] ? mapDbFileRow(rows[0]) : null;
  } catch (error) {
    throw new DatabasePersistenceError('Не удалось получить файл из базы данных', 503, { cause: error });
  }
}

export async function fetchFilesByIdsFromDb(fileIds: number[]): Promise<FileRecord[] | undefined> {
  if (!useAuthoritativePostgresReads()) return undefined;
  const ids = Array.from(new Set(fileIds.filter((id) => Number.isInteger(id) && id > 0)));
  if (ids.length === 0) return [];
  try {
    const rows = await pgDb.select().from(files).where(inArray(files.id, ids));
    return rows.map(mapDbFileRow);
  } catch (error) {
    throw new DatabasePersistenceError('Не удалось получить метаданные вложений из базы данных', 503, { cause: error });
  }
}

export async function deleteExpiredFilesFromDb(now = new Date()): Promise<FileRecord[] | null> {
  if (!useAuthoritativePostgresReads()) return null;
  try {
    const rows = await pgDb.transaction(async (tx) => {
      const deleted = await tx.delete(files).where(lte(files.expiresAt, now)).returning();
      if (deleted.length > 0) {
        const notBefore = new Date(Date.now() + 10 * 60 * 1000);
        const values = deleted.map((row) => {
          const storageKey = row.storageKey || `file_${row.id}_${row.checksum.slice(0, 12)}.enc`;
          return sql`(${storageKey}, ${notBefore}, now())`;
        });
        // Chunk the VALUES list to stay comfortably below PostgreSQL's bind limit.
        for (let offset = 0; offset < values.length; offset += 500) {
          await tx.execute(sql`
            INSERT INTO public.file_storage_gc (storage_key, not_before, next_attempt_at)
            VALUES ${sql.join(values.slice(offset, offset + 500), sql`, `)}
            ON CONFLICT (storage_key) DO UPDATE
            SET not_before = GREATEST(file_storage_gc.not_before, EXCLUDED.not_before),
                next_attempt_at = LEAST(file_storage_gc.next_attempt_at, EXCLUDED.next_attempt_at)
          `);
        }
      }
      return deleted;
    });
    return rows.map(mapDbFileRow);
  } catch (error) {
    throw new DatabasePersistenceError('Не удалось удалить истекшие файлы из базы данных', 503, { cause: error });
  }
}

export async function listFilesFromDb(opts: { userId?: number; chatId?: number; limit: number }): Promise<FileRecord[] | null> {
  if (!useAuthoritativePostgresReads()) return null;
  try {
    const conditions = [or(isNull(files.expiresAt), gt(files.expiresAt, new Date()))!];
    if (opts.userId !== undefined) conditions.push(eq(files.uploaderId, opts.userId));
    if (opts.chatId !== undefined) conditions.push(eq(files.chatId, opts.chatId));
    const rows = await pgDb.select().from(files).where(and(...conditions))
      .orderBy(desc(files.id)).limit(Math.min(200, Math.max(1, opts.limit)));
    return rows.map(mapDbFileRow);
  } catch (error) {
    throw new DatabasePersistenceError('Не удалось получить список файлов из базы данных', 503, { cause: error });
  }
}

export async function getFileStorageUsageFromDb(opts: { userId?: number; chatId?: number }): Promise<number | null> {
  if (!useAuthoritativePostgresReads()) return null;
  try {
    const conditions = [or(isNull(files.expiresAt), gt(files.expiresAt, new Date()))!];
    if (opts.userId !== undefined) conditions.push(eq(files.uploaderId, opts.userId));
    if (opts.chatId !== undefined) conditions.push(eq(files.chatId, opts.chatId));
    const rows = await pgDb.select({ size: files.size }).from(files).where(and(...conditions));
    return rows.reduce((total, row) => total + row.size, 0);
  } catch (error) {
    throw new DatabasePersistenceError('Не удалось рассчитать использование хранилища', 503, { cause: error });
  }
}

export async function listFilesWithAccessFromDb(opts: {
  actorUserId: number;
  chatId: number | null;
  limit: number;
}): Promise<{ allowed: boolean; files: FileRecord[] } | undefined> {
  if (!useAuthoritativePostgresReads()) return undefined;
  try {
    return await pgDb.transaction(async (tx) => {
      const activeActor = opts.chatId === null
        ? await hasActiveFileActor(tx, opts.actorUserId)
        : await hasActiveFileActorChatAccess(tx, opts.actorUserId, opts.chatId);
      if (!activeActor) return { allowed: false, files: [] };
      const conditions = [
        or(isNull(files.expiresAt), gt(files.expiresAt, new Date()))!,
        opts.chatId === null
          ? eq(files.uploaderId, opts.actorUserId)
          : eq(files.chatId, opts.chatId),
      ];
      const rows = await tx.select().from(files).where(and(...conditions))
        .orderBy(desc(files.id))
        .limit(Math.min(200, Math.max(1, opts.limit)));
      return { allowed: true, files: rows.map(mapDbFileRow) };
    }, { isolationLevel: 'serializable' });
  } catch (error) {
    throw fileAclFailure(error);
  }
}

export async function getFileStorageQuotaWithAccessFromDb(opts: {
  actorUserId: number;
  chatId: number | null;
}): Promise<{
  allowed: boolean;
  userUsage: number;
  chatUsage: number | null;
} | undefined> {
  if (!useAuthoritativePostgresReads()) return undefined;
  try {
    return await pgDb.transaction(async (tx) => {
      const activeActor = opts.chatId === null
        ? await hasActiveFileActor(tx, opts.actorUserId)
        : await hasActiveFileActorChatAccess(tx, opts.actorUserId, opts.chatId);
      if (!activeActor) return { allowed: false, userUsage: 0, chatUsage: null };
      const userRows = await tx.select({ size: files.size })
        .from(files)
        .where(and(
          eq(files.uploaderId, opts.actorUserId),
          or(isNull(files.expiresAt), gt(files.expiresAt, new Date()))
        ));
      const chatRows = opts.chatId === null
        ? null
        : await tx.select({ size: files.size })
          .from(files)
          .where(and(
            eq(files.chatId, opts.chatId),
            or(isNull(files.expiresAt), gt(files.expiresAt, new Date()))
          ));
      return {
        allowed: true,
        userUsage: userRows.reduce((total, row) => total + row.size, 0),
        chatUsage: chatRows?.reduce((total, row) => total + row.size, 0) ?? null,
      };
    }, { isolationLevel: 'serializable' });
  } catch (error) {
    throw fileAclFailure(error);
  }
}

export function areAuthoritativePostgresReadsEnabled(): boolean {
  return isDbPersistenceActive() && !getCustomDbBackendForTests();
}

function useAuthoritativePostgresReads(): boolean {
  return areAuthoritativePostgresReadsEnabled();
}

function fileAclFailure(error: unknown): DatabasePersistenceError {
  return new DatabasePersistenceError('Не удалось проверить права доступа к файлу', 503, { cause: error });
}

async function hasActiveFileActorChatAccess(
  tx: DrizzleExecutor,
  userId: number,
  chatId: number
): Promise<boolean> {
  const actorRows = await tx.select({
    role: users.role,
    isActive: users.isActive,
  }).from(users).where(eq(users.id, userId)).for('share').limit(1);
  const actor = actorRows[0];
  if (!actor || actor.isActive !== 1) return false;
  if (actor.role === 'admin') return true;
  const members = await tx.select({ userId: chatMembers.userId })
    .from(chatMembers)
    .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, userId)))
    .for('share')
    .limit(1);
  return members.length > 0;
}

async function hasActiveFileActor(
  tx: DrizzleExecutor,
  userId: number
): Promise<boolean> {
  const actorRows = await tx.select({ isActive: users.isActive })
    .from(users)
    .where(eq(users.id, userId))
    .for('share')
    .limit(1);
  return actorRows[0]?.isActive === 1;
}

export async function fetchFileWithReadAccessFromDb(
  fileId: number,
  userId: number
): Promise<{ file: FileRecord; allowed: boolean } | null | undefined> {
  if (!useAuthoritativePostgresReads()) return undefined;
  try {
    return await pgDb.transaction(async (tx) => {
      const actorResult = await tx.execute(sql`
        SELECT role, is_active
        FROM public.users
        WHERE id = ${userId}
        /* file-download-actor-acl-lock */
        FOR SHARE
      `);
      const actor = actorResult.rows?.[0] as
        | { role: string; is_active: number | boolean }
        | undefined;

      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`krug:avatar-file:${fileId}`}))`);
      const fileRows = await tx.select().from(files).where(eq(files.id, fileId)).for('update');
      const row = fileRows[0];
      if (!row) return null;
      const file = mapDbFileRow(row);
      if (!actor || Number(actor.is_active) !== 1) return { file, allowed: false };
      if (actor.role === 'admin') return { file, allowed: true };

      const [messageChats, avatarChats] = await Promise.all([
        tx.select({ chatId: messages.chatId })
          .from(messages)
          .where(and(eq(messages.fileId, fileId), eq(messages.isDeleted, 0))),
        tx.select({ id: chats.id })
          .from(chats)
          .where(or(eq(chats.avatarPath, `/files/${fileId}`), like(chats.avatarPath, `/files/${fileId}?%`))),
      ]);
      const chatIds = new Set<number>([
        ...(file.chat_id === null ? [] : [file.chat_id]),
        ...messageChats.map((message) => message.chatId),
        ...avatarChats.map((chat) => chat.id),
      ]);

      if (chatIds.size > 0) {
        const memberships = await tx.select({ chatId: chatMembers.chatId })
          .from(chatMembers)
          .where(and(inArray(chatMembers.chatId, Array.from(chatIds)), eq(chatMembers.userId, userId)))
          .for('share');
        return { file, allowed: memberships.length > 0 };
      }

      const avatarRows = await tx.select({ id: users.id })
        .from(users)
        .where(and(
          eq(users.isActive, 1),
          or(eq(users.avatarPath, `/files/${fileId}`), like(users.avatarPath, `/files/${fileId}?%`))
        ))
        .limit(1);
      return { file, allowed: avatarRows.length > 0 || file.uploader_id === userId };
    });
  } catch (error) {
    throw fileAclFailure(error);
  }
}

export async function deleteFileWithAccessFromDb(
  fileId: number,
  userId: number
): Promise<{
  status: 'not_found' | 'forbidden' | 'chat_avatar_forbidden' | 'deleted';
  file?: FileRecord;
  deletedRef?: { storageKey: string | null; checksum: string };
} | undefined> {
  if (!useAuthoritativePostgresReads()) return undefined;
  try {
    return await pgDb.transaction(async (tx) => {
      const userRows = await tx.select({
        role: users.role,
        isActive: users.isActive,
      }).from(users)
        .where(eq(users.id, userId))
        .for('share')
        .limit(1);
      if (userRows[0]?.isActive !== 1) return { status: 'forbidden' };

      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`krug:avatar-file:${fileId}`}))`);
      const fileRows = await tx.select().from(files).where(eq(files.id, fileId)).for('update');
      const row = fileRows[0];
      if (!row) return { status: 'not_found' };
      const file = mapDbFileRow(row);
      const avatarChats = await tx.select({ id: chats.id })
        .from(chats)
        .where(or(eq(chats.avatarPath, `/files/${fileId}`), like(chats.avatarPath, `/files/${fileId}?%`)));
      const isAdmin = userRows[0]?.isActive === 1 && userRows[0]?.role === 'admin';
      if (!isAdmin && file.uploader_id !== userId) return { status: 'forbidden' };
      if (!isAdmin && avatarChats.length > 0) return { status: 'chat_avatar_forbidden' };

      const messageChats = await tx.select({ chatId: messages.chatId })
        .from(messages)
        .where(and(eq(messages.fileId, fileId), eq(messages.isDeleted, 0)));
      const chatIds = new Set<number>([
        ...(file.chat_id === null ? [] : [file.chat_id]),
        ...messageChats.map((message) => message.chatId),
        ...avatarChats.map((chat) => chat.id),
      ]);
      if (!isAdmin && chatIds.size > 0) {
        const memberships = await tx.select({ chatId: chatMembers.chatId })
          .from(chatMembers)
          .where(and(inArray(chatMembers.chatId, Array.from(chatIds)), eq(chatMembers.userId, userId)))
          .for('share');
        if (memberships.length !== chatIds.size) return { status: 'forbidden' };
      }

      const deletedRows = await tx.delete(files).where(eq(files.id, fileId)).returning({
        storageKey: files.storageKey,
        checksum: files.checksum,
      });
      const deleted = deletedRows[0];
      if (!deleted) return { status: 'not_found' };

      const storageKey = deleted.storageKey || `file_${fileId}_${deleted.checksum.slice(0, 12)}.enc`;
      const notBefore = new Date(Date.now() + 10 * 60 * 1000);
      await tx.insert(fileStorageGc)
        .values({ storageKey, notBefore, nextAttemptAt: new Date() })
        .onConflictDoUpdate({
          target: fileStorageGc.storageKey,
          set: {
            notBefore: sql`GREATEST(${fileStorageGc.notBefore}, ${notBefore})`,
            nextAttemptAt: sql`LEAST(${fileStorageGc.nextAttemptAt}, now())`,
          },
        });
      return {
        status: 'deleted',
        file,
        deletedRef: { storageKey: deleted.storageKey ?? null, checksum: deleted.checksum },
      };
    });
  } catch (error) {
    throw fileAclFailure(error);
  }
}

export async function isSystemAdminFromDb(userId: number): Promise<boolean | null> {
  if (!useAuthoritativePostgresReads()) return null;
  try {
    const rows = await pgDb.select({ role: users.role }).from(users).where(eq(users.id, userId)).limit(1);
    return rows[0]?.role === 'admin';
  } catch (error) {
    throw fileAclFailure(error);
  }
}

export async function findChatByInviteTokenFromDb(
  token: string,
  userId: number
): Promise<{ chat: ChatRecord; memberCount: number; alreadyMember: boolean } | null | undefined> {
  if (!useAuthoritativePostgresReads()) return undefined;
  try {
    const chatRows = await pgDb.select().from(chats).where(eq(chats.inviteToken, token)).limit(1);
    const row = chatRows[0];
    if (!row || row.kind === 'direct' || row.isArchived !== 0) return null;
    const [countRows, memberRows] = await Promise.all([
      pgDb.select({ value: count() }).from(chatMembers).where(eq(chatMembers.chatId, row.id)),
      pgDb.select({ userId: chatMembers.userId })
        .from(chatMembers)
        .where(and(eq(chatMembers.chatId, row.id), eq(chatMembers.userId, userId)))
        .limit(1),
    ]);
    return {
      chat: mapChatRow(row),
      memberCount: Number(countRows[0]?.value ?? 0),
      alreadyMember: memberRows.length > 0,
    };
  } catch (error) {
    throw new DatabasePersistenceError('Не удалось проверить пригласительную ссылку', 503, { cause: error });
  }
}

export async function listUserChatIdsFromDb(userId: number): Promise<number[] | null> {
  if (!useAuthoritativePostgresReads()) return null;
  try {
    return await pgDb.transaction(async (tx) => {
      const actorResult = await tx.execute(sql`
        SELECT is_active
        FROM public.users
        WHERE id = ${userId}
        /* ai-chat-list-actor-acl-lock */
        FOR SHARE
      `);
      const actor = actorResult.rows?.[0] as { is_active: number | boolean } | undefined;
      if (!actor || Number(actor.is_active) !== 1) return [];

      const rows = await tx.select({ chatId: chatMembers.chatId })
        .from(chatMembers)
        .where(and(
          eq(chatMembers.userId, userId),
          sql`/* ai-chat-list-member-acl-lock */ true`
        ))
        .orderBy(asc(chatMembers.chatId))
        .for('share');
      return Array.from(new Set(rows.map((row) => row.chatId)));
    });
  } catch (error) {
    throw new DatabasePersistenceError('Не удалось проверить доступ к чатам', 503, { cause: error });
  }
}

export async function isChatMemberOrAdminFromDb(chatId: number, userId: number): Promise<boolean | null> {
  if (!useAuthoritativePostgresReads()) return null;
  if (!Number.isInteger(chatId) || chatId <= 0 || !Number.isInteger(userId) || userId <= 0) return false;
  try {
    return await pgDb.transaction(async (tx) => {
      const actorResult = await tx.execute(sql`
        SELECT role, is_active
        FROM public.users
        WHERE id = ${userId}
        FOR SHARE
      `);
      const actor = actorResult.rows?.[0] as
        | { role: string; is_active: number | boolean }
        | undefined;
      if (!actor || Number(actor.is_active) !== 1) return false;

      const chatResult = await tx.execute(sql`
        SELECT id FROM public.chats WHERE id = ${chatId} FOR SHARE
      `);
      if (!chatResult.rows?.length) return false;
      if (actor.role === 'admin') return true;

      const memberResult = await tx.execute(sql`
        SELECT user_id
        FROM public.chat_members
        WHERE chat_id = ${chatId} AND user_id = ${userId}
        /* chat-access-member-acl-lock */
        FOR SHARE
      `);
      return Boolean(memberResult.rows?.length);
    });
  } catch (error) {
    throw fileAclFailure(error);
  }
}

export async function isChatMemberFromDb(chatId: number, userId: number): Promise<boolean | null> {
  if (!useAuthoritativePostgresReads()) return null;
  if (!Number.isInteger(chatId) || chatId <= 0 || !Number.isInteger(userId) || userId <= 0) return false;
  try {
    const rows = await pgDb.select({ userId: chatMembers.userId })
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, chatId), eq(chatMembers.userId, userId)))
      .limit(1);
    return rows.length > 0;
  } catch (error) {
    throw fileAclFailure(error);
  }
}

export async function isChatAdminFromDb(chatId: number, userId: number): Promise<boolean | null> {
  if (!useAuthoritativePostgresReads()) return null;
  if (!Number.isInteger(chatId) || chatId <= 0 || !Number.isInteger(userId) || userId <= 0) return false;
  try {
    return await pgDb.transaction(async (tx) => {
      const actorResult = await tx.execute(sql`
        SELECT role, is_active
        FROM public.users
        WHERE id = ${userId}
        /* chat-admin-actor-acl-lock */
        FOR SHARE
      `);
      const actor = actorResult.rows?.[0] as
        | { role: string; is_active: number | boolean }
        | undefined;
      if (!actor || Number(actor.is_active) !== 1) return false;
      if (actor.role === 'admin') return true;

      const chatResult = await tx.execute(sql`
        SELECT id FROM public.chats WHERE id = ${chatId} FOR SHARE
      `);
      if (!chatResult.rows?.length) return false;

      const memberResult = await tx.execute(sql`
        SELECT role
        FROM public.chat_members
        WHERE chat_id = ${chatId} AND user_id = ${userId}
        /* chat-admin-member-acl-lock */
        FOR SHARE
      `);
      const role = (memberResult.rows?.[0] as { role?: string } | undefined)?.role;
      return role === 'owner' || role === 'admin';
    });
  } catch (error) {
    throw fileAclFailure(error);
  }
}

export async function listChatMemberIdsFromDb(chatId: number): Promise<number[] | null> {
  if (!useAuthoritativePostgresReads()) return null;
  if (!Number.isInteger(chatId) || chatId <= 0) return [];
  try {
    const rows = await pgDb.select({ userId: chatMembers.userId })
      .from(chatMembers)
      .innerJoin(users, eq(users.id, chatMembers.userId))
      .where(and(eq(chatMembers.chatId, chatId), eq(users.isActive, 1)));
    return Array.from(new Set(rows.map((row) => row.userId)));
  } catch (error) {
    throw new DatabasePersistenceError('Не удалось получить актуальный состав участников чата', 503, { cause: error });
  }
}

export async function getWikiTaskFromDb(
  taskId: number
): Promise<{ id: number; chat_id: number; title: string; is_done: boolean } | null | undefined> {
  if (!useAuthoritativePostgresReads()) return undefined;
  try {
    const rows = await pgDb.select({
      id: chatTasks.id,
      chat_id: chatTasks.chatId,
      title: chatTasks.title,
      is_done: chatTasks.isDone,
    }).from(chatTasks).where(eq(chatTasks.id, taskId)).limit(1);
    const task = rows[0];
    return task ? { ...task, is_done: Boolean(task.is_done) } : null;
  } catch (error) {
    throw new DatabasePersistenceError('Не удалось проверить доступ к задаче Wiki', 503, { cause: error });
  }
}

export async function listChatIdsReferencingFileFromDb(fileId: number): Promise<number[] | null> {
  if (!useAuthoritativePostgresReads()) return null;
  try {
    const rows = await pgDb.select({ chatId: messages.chatId })
      .from(messages)
      .where(and(eq(messages.fileId, fileId), eq(messages.isDeleted, 0)));
    return Array.from(new Set(rows.map((row) => row.chatId)));
  } catch (error) {
    throw fileAclFailure(error);
  }
}

export async function hasActiveUserAvatarFileFromDb(fileId: number): Promise<boolean | null> {
  if (!useAuthoritativePostgresReads()) return null;
  try {
    const rows = await pgDb.select({ id: users.id })
      .from(users)
      .where(and(
        eq(users.isActive, 1),
        or(eq(users.avatarPath, `/files/${fileId}`), like(users.avatarPath, `/files/${fileId}?%`))
      ))
      .limit(1);
    return rows.length > 0;
  } catch (error) {
    throw fileAclFailure(error);
  }
}

export async function listChatIdsWithAvatarFileFromDb(fileId: number): Promise<number[] | null> {
  if (!useAuthoritativePostgresReads()) return null;
  try {
    const rows = await pgDb.select({ id: chats.id })
      .from(chats)
      .where(or(eq(chats.avatarPath, `/files/${fileId}`), like(chats.avatarPath, `/files/${fileId}?%`)));
    return rows.map((row) => row.id);
  } catch (error) {
    throw fileAclFailure(error);
  }
}

export async function savePushSubscriptionInDb(
  userId: number,
  endpoint: string,
  p256dh: string,
  auth: string,
  userAgent: string
): Promise<void> {
  if (!isDbPersistenceActive() || getCustomDbBackendForTests()) return;
  try {
    await pgDb
      .insert(pushSubscriptions)
      .values({ userId, endpoint, p256dh, auth, userAgent })
      .onConflictDoUpdate({
        target: pushSubscriptions.endpoint,
        set: { userId, p256dh, auth, userAgent },
      });
  } catch (error) {
    console.error('Database push subscription save failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deletePushSubscriptionInDb(userId: number, endpoint?: string): Promise<void> {
  if (!isDbPersistenceActive() || getCustomDbBackendForTests()) return;
  try {
    if (endpoint) {
      await pgDb
        .delete(pushSubscriptions)
        .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)));
    } else {
      await pgDb.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
    }
  } catch (error) {
    console.error('Database push subscription delete failed:', error);
  }
}

export async function loadPushSubscriptionsFromDb(): Promise<
  Array<{ user_id: number; endpoint: string; p256dh: string; auth: string; user_agent: string; created_at: string }>
> {
  if (!isDbPersistenceActive() || getCustomDbBackendForTests()) return [];
  try {
    const rows = await pgDb.select().from(pushSubscriptions);
    return rows.map((r) => ({
      user_id: r.userId,
      endpoint: r.endpoint,
      p256dh: r.p256dh,
      auth: r.auth,
      user_agent: r.userAgent,
      created_at: toIso(r.createdAt),
    }));
  } catch {
    return [];
  }
}

export async function searchChatMessagesInDb(chatId: number, query: string): Promise<MessageRecord[]> {
  if (!isDbPersistenceActive() || getCustomDbBackendForTests()) return [];
  try {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const rows = await pgDb
      .select()
      .from(messages)
      .where(
        and(
          eq(messages.chatId, chatId),
          eq(messages.isDeleted, 0),
          sql`(to_tsvector('russian', ${messages.body}) @@ plainto_tsquery('russian', ${trimmed}) OR ${ilike(messages.body, `%${trimmed}%`)})`
        )
      )
      .orderBy(desc(messages.id))
      .limit(200);
    const mapped = rows.map(mapMessageRow);
    for (const message of mapped) mergeMessageIntoMemDb(message);
    return mapped;
  } catch (error) {
    throw new DatabasePersistenceError('Не удалось выполнить поиск по сообщениям', 503, { cause: error });
  }
}

export async function searchMessagesRussianFts(chatId: number, query: string): Promise<number[]> {
  if (!isDbPersistenceActive() || getCustomDbBackendForTests()) return [];
  try {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const rows = await pgDb
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.chatId, chatId),
          eq(messages.isDeleted, 0),
          sql`(to_tsvector('russian', ${messages.body}) @@ plainto_tsquery('russian', ${trimmed}) OR ${ilike(messages.body, `%${trimmed}%`)})`
        )
      )
      .orderBy(desc(messages.id))
      .limit(200);
    return rows.map((r) => r.id);
  } catch (error) {
    console.error('Full-text search failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function searchGlobalMessagesInDb(chatIds: number[], query: string, limit = 30): Promise<MessageRecord[]> {
  if (!isDbPersistenceActive() || getCustomDbBackendForTests() || chatIds.length === 0) return [];
  try {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const safeLimit = Math.min(100, Math.max(1, limit));
    const rows = await pgDb
      .select()
      .from(messages)
      .where(
        and(
          inArray(messages.chatId, chatIds),
          eq(messages.isDeleted, 0),
          sql`(to_tsvector('russian', ${messages.body}) @@ plainto_tsquery('russian', ${trimmed}) OR ${ilike(messages.body, `%${trimmed}%`)})`
        )
      )
      .orderBy(desc(messages.id))
      .limit(safeLimit);
    const mapped = rows.map(mapMessageRow);
    for (const message of mapped) mergeMessageIntoMemDb(message);
    return mapped;
  } catch (error) {
    throw new DatabasePersistenceError('Не удалось выполнить глобальный поиск сообщений', 503, { cause: error });
  }
}

export async function queryChatMessagesFromDb(opts: DbMessagesQueryOptions): Promise<MessageRecord[] | null> {
  if (!isDbPersistenceActive()) return null;
  const testBackend = getCustomDbBackendForTests();
  if (testBackend) {
    try {
      const mapped = await testBackend.read((ctx) =>
        ctx.queryChatMessages ? ctx.queryChatMessages(opts) : Promise.resolve(null as MessageRecord[] | null)
      );
      if (!mapped) return null;
      for (const m of mapped) {
        mergeMessageIntoMemDb(m);
      }
      return mapped;
    } catch (error) {
      console.error('Mock DB message query failed:', error);
      return null;
    }
  }
  try {
    const conditions = [eq(messages.chatId, opts.chatId), eq(messages.isDeleted, 0)];
    if (opts.beforeId !== undefined && opts.beforeId !== null) {
      conditions.push(lt(messages.id, opts.beforeId));
    }
    if (opts.afterId !== undefined && opts.afterId !== null) {
      conditions.push(gt(messages.id, opts.afterId));
    }
    if (opts.senderId !== undefined && opts.senderId !== null && Number.isFinite(opts.senderId)) {
      conditions.push(eq(messages.senderId, opts.senderId));
    }
    if (opts.dateFrom) {
      const fromDate = new Date(opts.dateFrom);
      if (!Number.isNaN(fromDate.getTime())) {
        conditions.push(gte(messages.createdAt, fromDate));
      }
    }
    if (opts.dateTo) {
      const toDate = new Date(opts.dateTo);
      if (!Number.isNaN(toDate.getTime())) {
        conditions.push(lte(messages.createdAt, toDate));
      }
    }

    const orderExpr = opts.order === 'asc' ? asc(messages.id) : desc(messages.id);
    const limit = Math.min(200, Math.max(1, Number(opts.limit || 50)));
    const offset = Math.max(0, Number(opts.offset || 0));

    const rows = await pgDb
      .select()
      .from(messages)
      .where(and(...conditions))
      .orderBy(orderExpr)
      .limit(limit)
      .offset(offset);

    const mapped = rows.map(mapMessageRow);
    for (const m of mapped) {
      mergeMessageIntoMemDb(m);
    }
    return mapped;
  } catch (error) {
    throw new DatabasePersistenceError('Не удалось получить историю сообщений из базы данных', 503, { cause: error });
  }
}

export async function queryChatMessagesWithAccessFromDb(
  opts: DbMessagesQueryOptions,
  userId: number,
  searchQuery?: string
): Promise<{ allowed: boolean; messages: MessageRecord[] } | null> {
  if (!useAuthoritativePostgresReads() || getCustomDbBackendForTests()) return null;
  try {
    const result = await pgDb.transaction(async (tx) => {
      const actorResult = await tx.execute(sql`
        SELECT role, is_active
        FROM public.users
        WHERE id = ${userId}
        /* chat-media-actor-acl-lock */
        FOR SHARE
      `);
      const actor = actorResult.rows?.[0] as
        | { role: string; is_active: number | boolean }
        | undefined;
      if (!actor || Number(actor.is_active) !== 1) return { allowed: false, messages: [] };

      if (actor.role !== 'admin') {
        const membershipResult = await tx.execute(sql`
          SELECT user_id
          FROM public.chat_members
          WHERE chat_id = ${opts.chatId} AND user_id = ${userId}
          /* chat-member-read-acl-lock */
          FOR SHARE
        `);
        if (!membershipResult.rows?.length) return { allowed: false, messages: [] };
      }

      const conditions = [eq(messages.chatId, opts.chatId), eq(messages.isDeleted, 0)];
      const trimmedSearch = searchQuery?.trim();
      if (trimmedSearch) {
        conditions.push(sql`(to_tsvector('russian', ${messages.body}) @@ plainto_tsquery('russian', ${trimmedSearch}) OR ${ilike(messages.body, `%${trimmedSearch}%`)})`);
      }
      if (opts.beforeId !== undefined && opts.beforeId !== null) {
        conditions.push(lt(messages.id, opts.beforeId));
      }
      if (opts.afterId !== undefined && opts.afterId !== null) {
        conditions.push(gt(messages.id, opts.afterId));
      }
      if (opts.senderId !== undefined && opts.senderId !== null && Number.isFinite(opts.senderId)) {
        conditions.push(eq(messages.senderId, opts.senderId));
      }
      if (opts.dateFrom) {
        const fromDate = new Date(opts.dateFrom);
        if (!Number.isNaN(fromDate.getTime())) conditions.push(gte(messages.createdAt, fromDate));
      }
      if (opts.dateTo) {
        const toDate = new Date(opts.dateTo);
        if (!Number.isNaN(toDate.getTime())) conditions.push(lte(messages.createdAt, toDate));
      }

      const orderExpr = opts.order === 'asc' ? asc(messages.id) : desc(messages.id);
      const limit = Math.min(200, Math.max(1, Number(opts.limit || 50)));
      const offset = Math.max(0, Number(opts.offset || 0));
      const rows = await tx.select()
        .from(messages)
        .where(and(...conditions))
        .orderBy(orderExpr)
        .limit(limit)
        .offset(offset);
      return { allowed: true, messages: rows.map(mapMessageRow) };
    });
    for (const message of result.messages) mergeMessageIntoMemDb(message);
    return result;
  } catch (error) {
    throw new DatabasePersistenceError('Не удалось получить материалы чата', 503, { cause: error });
  }
}

export async function listChatMembersWithAccessFromDb(
  chatId: number,
  userId: number
): Promise<{ allowed: boolean; viewerIsAdmin: boolean; members: Array<ChatMemberRecord & {
  username: string;
  display_name: string | null;
  avatar_path: string | null;
  privacy_online_visible: number;
}> } | null> {
  if (!useAuthoritativePostgresReads() || getCustomDbBackendForTests()) return null;
  if (!Number.isInteger(chatId) || chatId <= 0 || !Number.isInteger(userId) || userId <= 0) {
    return { allowed: false, viewerIsAdmin: false, members: [] };
  }
  try {
    return await pgDb.transaction(async (tx) => {
      const actorResult = await tx.execute(sql`
        SELECT role, is_active
        FROM public.users
        WHERE id = ${userId}
        /* chat-roster-actor-acl-lock */
        FOR SHARE
      `);
      const actor = actorResult.rows?.[0] as
        | { role: string; is_active: number | boolean }
        | undefined;
      if (!actor || Number(actor.is_active) !== 1) {
        return { allowed: false, viewerIsAdmin: false, members: [] };
      }

      const chatResult = await tx.execute(sql`
        SELECT id
        FROM public.chats
        WHERE id = ${chatId}
        FOR SHARE
      `);
      if (!chatResult.rows?.length) return { allowed: false, viewerIsAdmin: false, members: [] };

      if (actor.role !== 'admin') {
        const membershipResult = await tx.execute(sql`
          SELECT user_id
          FROM public.chat_members
          WHERE chat_id = ${chatId} AND user_id = ${userId}
          /* chat-roster-member-acl-lock */
          FOR SHARE
        `);
        if (!membershipResult.rows?.length) return { allowed: false, viewerIsAdmin: false, members: [] };
      }

      const result = await tx.execute(sql`
        SELECT cm.chat_id, cm.user_id, cm.role, cm.joined_at, cm.last_read_at,
               u.username, u.display_name, u.avatar_path, u.privacy_online_visible
        FROM public.chat_members cm
        JOIN public.users u ON u.id = cm.user_id
        WHERE cm.chat_id = ${chatId}
        ORDER BY cm.id ASC
      `);
      return {
        allowed: true,
        viewerIsAdmin: actor.role === 'admin',
        members: (result.rows ?? []).map((row) => {
          const member = row as {
            chat_id: number; user_id: number; role: string; joined_at: Date | string;
            last_read_at: Date | string | null; username: string; display_name: string | null;
            avatar_path: string | null; privacy_online_visible: number | boolean;
          };
          return {
            chat_id: Number(member.chat_id),
            user_id: Number(member.user_id),
            role: member.role as ChatMemberRecord['role'],
            joined_at: toIso(member.joined_at),
            last_read_at: member.last_read_at === null ? null : toIso(member.last_read_at),
            username: member.username,
            display_name: member.display_name,
            avatar_path: member.avatar_path,
            privacy_online_visible: Number(member.privacy_online_visible),
          };
        }),
      };
    });
  } catch (error) {
    throw new DatabasePersistenceError('Не удалось получить состав участников чата', 503, { cause: error });
  }
}

export async function getRecentAuthorizedChatMessagesFromDb(
  userId: number,
  maxMessages = 3000
): Promise<MessageRecord[] | null> {
  if (!useAuthoritativePostgresReads()) return null;
  try {
    return await pgDb.transaction(async (tx) => {
      const actorResult = await tx.execute(sql`
        SELECT is_active
        FROM public.users
        WHERE id = ${userId}
        /* ai-chat-message-actor-acl-lock */
        FOR SHARE
      `);
      const actor = actorResult.rows?.[0] as { is_active: number | boolean } | undefined;
      if (!actor || Number(actor.is_active) !== 1) return [];

      const membershipRows = await tx.select({ chatId: chatMembers.chatId })
        .from(chatMembers)
        .where(and(
          eq(chatMembers.userId, userId),
          sql`/* ai-chat-message-member-acl-lock */ true`
        ))
        .orderBy(asc(chatMembers.chatId))
        .for('share');
      const chatIds = Array.from(new Set(membershipRows.map((row) => row.chatId)));
      if (chatIds.length === 0) return [];

      const safeLimit = Math.min(10000, Math.max(1, maxMessages));
      const rows = await tx.select()
        .from(messages)
        .where(and(
          inArray(messages.chatId, chatIds),
          eq(messages.isDeleted, 0)
        ))
        .orderBy(desc(messages.id))
        .limit(safeLimit);
      const result = rows.map(mapMessageRow);
      for (const message of result) mergeMessageIntoMemDb(message);
      return result;
    });
  } catch (error) {
    throw new DatabasePersistenceError('Не удалось получить сообщения для AI-поиска', 503, { cause: error });
  }
}

export async function searchGlobalMessagesWithAccessFromDb(
  userId: number,
  candidateChatIds: number[],
  query: string,
  limit = 30
): Promise<{ chatIds: number[]; messages: MessageRecord[] } | null> {
  if (!useAuthoritativePostgresReads()) return null;
  const chatIds = Array.from(new Set(candidateChatIds.filter((id) => Number.isInteger(id) && id > 0)));
  if (chatIds.length === 0) return { chatIds: [], messages: [] };
  try {
    const result = await pgDb.transaction(async (tx) => {
      const actorResult = await tx.execute(sql`
        SELECT is_active
        FROM public.users
        WHERE id = ${userId}
        /* global-search-actor-acl-lock */
        FOR SHARE
      `);
      const actor = actorResult.rows?.[0] as { is_active: number | boolean } | undefined;
      if (!actor || Number(actor.is_active) !== 1) return { chatIds: [], messages: [] };

      const membershipRows = await tx.select({ chatId: chatMembers.chatId })
        .from(chatMembers)
        .where(and(
          eq(chatMembers.userId, userId),
          inArray(chatMembers.chatId, chatIds),
          sql`/* chat-member-read-acl-lock */ true`
        ))
        .orderBy(asc(chatMembers.chatId))
        .for('share');
      const accessibleChatIds = Array.from(new Set(membershipRows.map((row) => row.chatId)));
      const trimmed = query.trim();
      if (!trimmed || accessibleChatIds.length === 0) {
        return { chatIds: accessibleChatIds, messages: [] };
      }

      const safeLimit = Math.min(100, Math.max(1, limit));
      const rows = await tx.select()
        .from(messages)
        .where(and(
          inArray(messages.chatId, accessibleChatIds),
          eq(messages.isDeleted, 0),
          sql`(to_tsvector('russian', ${messages.body}) @@ plainto_tsquery('russian', ${trimmed}) OR ${ilike(messages.body, `%${trimmed}%`)})`
        ))
        .orderBy(desc(messages.id))
        .limit(safeLimit);
      return { chatIds: accessibleChatIds, messages: rows.map(mapMessageRow) };
    });
    for (const message of result.messages) mergeMessageIntoMemDb(message);
    return result;
  } catch (error) {
    throw new DatabasePersistenceError('Не удалось выполнить глобальный поиск сообщений', 503, { cause: error });
  }
}

export async function queryAuditLogFromDb(opts: { limit: number; userId?: number }): Promise<AuditLogRecord[] | null> {
  if (!isDbPersistenceActive() || getCustomDbBackendForTests()) return null;
  try {
    const limit = Math.min(1000, Math.max(1, Number(opts.limit || 100)));
    const hasUser = opts.userId !== undefined && Number.isFinite(opts.userId);
    const baseQuery = pgDb.select().from(auditLog);
    const rows = hasUser
      ? await baseQuery.where(eq(auditLog.userId, opts.userId!)).orderBy(desc(auditLog.id)).limit(limit)
      : await baseQuery.orderBy(desc(auditLog.id)).limit(limit);

    return rows.map((a) => ({
      id: a.id,
      user_id: a.userId,
      action: a.action,
      details: a.details,
      ip_address: a.ipAddress,
      created_at: toIso(a.createdAt),
    }));
  } catch (error) {
    console.error('Direct SQL audit query failed:', error);
    return null;
  }
}


export interface FileStorageGcQueueStats {
  queue_depth: number;
  due: number;
  retrying: number;
  with_errors: number;
  max_attempts: number;
  oldest_age_seconds: number;
}

export async function getFileStorageGcStatsFromDb(): Promise<FileStorageGcQueueStats | null> {
  if (!useAuthoritativePostgresReads()) return null;
  try {
    const result = await pgDb.execute(sql`
      SELECT
        COUNT(*)::int AS queue_depth,
        COUNT(*) FILTER (WHERE not_before <= now() AND next_attempt_at <= now())::int AS due,
        COUNT(*) FILTER (WHERE attempts > 0)::int AS retrying,
        COUNT(*) FILTER (WHERE last_error IS NOT NULL)::int AS with_errors,
        COALESCE(MAX(attempts), 0)::int AS max_attempts,
        COALESCE(EXTRACT(EPOCH FROM (now() - MIN(created_at))), 0)::int AS oldest_age_seconds
      FROM public.file_storage_gc
    `);
    const row = (result as unknown as { rows?: Array<Record<string, unknown>> }).rows?.[0];
    if (!row) throw new Error('GC queue aggregate returned no row');
    const numberField = (key: string): number => {
      const value = Number(row[key]);
      if (!Number.isFinite(value) || value < 0) throw new Error(`Invalid GC metric: ${key}`);
      return Math.trunc(value);
    };
    return {
      queue_depth: numberField('queue_depth'),
      due: numberField('due'),
      retrying: numberField('retrying'),
      with_errors: numberField('with_errors'),
      max_attempts: numberField('max_attempts'),
      oldest_age_seconds: numberField('oldest_age_seconds'),
    };
  } catch (error) {
    throw new DatabasePersistenceError('Не удалось получить метрики очереди очистки файлов', 503, { cause: error });
  }
}
