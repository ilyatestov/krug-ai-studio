import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

type SyncAction = 'REMOVE' | 'CLEAR_AUTH_AND_FAIL' | 'RETRY';

function loadDraftWorkerSource(): string {
  return fs.readFileSync(
    path.resolve('android/app/src/main/java/com/krug/chat/DraftSyncWorker.java'),
    'utf8'
  );
}

function compileClassifyHttpStatusFromJava(source: string): (status: number) => SyncAction {
  const match = source.match(
    /static\s+SyncAction\s+classifyHttpStatus\s*\(\s*int\s+status\s*\)\s*\{([\s\S]*?)\n    \}/
  );
  assert.ok(match, 'DraftSyncWorker.java must define static SyncAction classifyHttpStatus(int status)');
  const jsBody = match[1].replace(/SyncAction\.([A-Z_]+)/g, "'$1'");
  return new Function('status', jsBody) as (status: number) => SyncAction;
}

function simulateDoWork(
  statuses: Record<string, number>,
  classify: (status: number) => SyncAction,
  runAttemptCount = 0,
  maxRetryAttempts = 5
): { result: 'success' | 'retry' | 'failure'; remainingQueueKeys: string[]; clearedCredentials: boolean } {
  const queue = new Map<string, string>(Object.keys(statuses).map((k) => [k, `draft-${k}`]));
  let needsRetry = false;
  let clearedCredentials = false;

  for (const chatIdKey of Object.keys(statuses)) {
    const action = classify(statuses[chatIdKey]);
    if (action === 'REMOVE') {
      queue.delete(chatIdKey);
    } else if (action === 'CLEAR_AUTH_AND_FAIL') {
      queue.clear();
      clearedCredentials = true;
      return { result: 'failure', remainingQueueKeys: [], clearedCredentials };
    } else {
      needsRetry = true;
    }
  }

  const remainingQueueKeys = Array.from(queue.keys());
  if (!needsRetry) {
    return { result: 'success', remainingQueueKeys, clearedCredentials };
  }
  return {
    result: runAttemptCount >= maxRetryAttempts ? 'failure' : 'retry',
    remainingQueueKeys,
    clearedCredentials,
  };
}

function extractMethodBody(source: string, signatureRegex: RegExp): string {
  const m = source.match(signatureRegex);
  assert.ok(m, `Method matching ${signatureRegex} not found`);
  const startBrace = source.indexOf('{', m.index!);
  let depth = 0;
  for (let i = startBrace; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') {
      depth--;
      if (depth === 0) {
        return source.slice(startBrace + 1, i);
      }
    }
  }
  throw new Error('Unbalanced braces in Java method');
}

function createMockPrefs(initial: Record<string, string>) {
  const store = new Map<string, string>(Object.entries(initial));
  const editor = {
    putString(k: string, v: string) {
      store.set(k, v);
      return editor;
    },
    remove(k: string) {
      store.delete(k);
      return editor;
    },
    apply() {},
  };
  return {
    store,
    getString(k: string, def = '') {
      return store.has(k) ? store.get(k)! : def;
    },
    edit() {
      return editor;
    },
  };
}

function compileMergeQueueRemovalsFromJava(source: string) {
  const body = extractMethodBody(source, /private\s+static\s+void\s+mergeQueueRemovals\s*\(/);
  const jsBody = body
    .replace(/synchronized\s*\(QUEUE_LOCK\)\s*/g, '')
    .replace(/JSONObject\s+(\w+)\s*=\s*new\s+JSONObject\(([^;]+)\);/g, 'let $1 = JSON.parse($2);')
    .replace(/boolean\s+changed\s*=\s*false;/g, 'let changed = false;')
    .replace(/String\s+(\w+)\s*=/g, 'let $1 =')
    .replace(/JSONObject\s+(\w+)\s*=/g, 'let $1 =')
    .replace(/for\s*\(String\s+(\w+)\s*:\s*(\w+)\)/g, 'for (const $1 of $2)')
    .replace(/for\s*\(Map\.Entry<String,\s*String>\s+(\w+)\s*:\s*removedSnapshots\.entrySet\(\)\)\s*\{/g, 'for (const [$1_k, $1_v] of removedSnapshots.entries()) { const $1 = { getKey: () => $1_k, getValue: () => $1_v };')
    .replace(/currentEntry\.toString\(\)/g, 'JSON_currentEntry')
    .replace(/latestMap\.toString\(\)/g, 'JSON.stringify(latestMap)')
    .replace(/(\w+)\.isEmpty\(\)/g, '(($1.size ?? $1.length) === 0)')
    .replace(/(\w+)\.equals\(([^)]+)\)/g, '($1 === $2)')
    .replace(/JSON_currentEntry/g, 'JSON.stringify(currentEntry)')
    .replace(/latestMap\.has\(([^)]+)\)/g, 'Object.prototype.hasOwnProperty.call(latestMap, $1)')
    .replace(/latestMap\.optJSONObject\(([^)]+)\)/g, '(typeof latestMap[$1] === "object" && latestMap[$1] !== null ? latestMap[$1] : null)')
    .replace(/latestMap\.remove\(([^)]+)\)/g, 'delete latestMap[$1]')
    .replace(/catch\s*\(Exception\s+ignored\)\s*\{\s*\}/g, 'catch (err) { throw err; }');
  return new Function(
    'prefs',
    'serverUrl',
    'removedSnapshots',
    'invalidKeys',
    'KEY_SYNC_SERVER_URL',
    'KEY_SYNC_TOKEN_ENC',
    'KEY_QUEUE_JSON',
    'normalizeValidServerUrl',
    'isValidPositiveChatId',
    jsBody
  ) as (
    prefs: ReturnType<typeof createMockPrefs>,
    serverUrl: string,
    removedSnapshots: Map<string, string>,
    invalidKeys: Set<string>,
    uKey: string,
    tKey: string,
    qKey: string,
    norm: (u: string) => string,
    validId: (id: string) => boolean
  ) => void;
}

describe('Android DraftSyncWorker redirect and HTTP status handling', () => {
  it('disables redirect following, never forwards Authorization to Location targets, and uses bounded exponential backoff', () => {
    const src = loadDraftWorkerSource();
    assert.match(src, /conn\.setInstanceFollowRedirects\(false\)/);
    assert.doesNotMatch(src, /getHeaderField\(\s*"Location"\s*\)/);
    assert.match(src, /BackoffPolicy\.EXPONENTIAL/);
    assert.match(src, /private static final int MAX_RETRY_ATTEMPTS = \d+;/);
    assert.match(src, /private static final Object QUEUE_LOCK = new Object\(\);/);
    assert.match(src, /if \(isStopped\(\)\)/);
    assert.match(src, /getRunAttemptCount\(\)\s*>=\s*MAX_RETRY_ATTEMPTS/);
    assert.match(src, /closeQuietly\(conn\)/);
    assert.match(src, /clearStoredCredentialsAndQueue\(prefs\)/);
    assert.match(src, /serverUrl\.equals\(latestUrl\)\s*&&\s*encSnapshot\.equals\(latestEnc\)/);

    const doWorkIdx = src.indexOf('public Result doWork()');
    const mergeIdx = src.indexOf('mergeQueueRemovals(prefs, serverUrl, removedSnapshots, invalidKeys);', doWorkIdx);
    const retryReturnIdx = src.indexOf('getRunAttemptCount() >= MAX_RETRY_ATTEMPTS ? Result.failure() : Result.retry();', mergeIdx);
    assert.ok(doWorkIdx > 0 && mergeIdx > doWorkIdx && retryReturnIdx > mergeIdx,
      'doWork must merge completed draft removals before returning retry or bounded failure');
  });

  it('executes Java mergeQueueRemovals to preserve concurrent edits, keep new drafts, drop invalid keys, and abort on server switch', () => {
    const src = loadDraftWorkerSource();
    const lockCount = (src.match(/synchronized\s*\(QUEUE_LOCK\)/g) || []).length;
    assert.ok(lockCount >= 5, `Expected QUEUE_LOCK across credentials, enqueue, read, 401 clear, and merge (got ${lockCount})`);

    const mergeFn = compileMergeQueueRemovalsFromJava(src);
    const prefs = createMockPrefs({
      sync_server_url: 'https://krug.example',
      sync_token_enc: 'enc_tok_1',
      queue_json: JSON.stringify({
        '10': { text: 'new' },
        '11': { text: 'added' },
        '12': { text: 'synced' },
        '13': { text: 'redirected' },
        '0': { text: 'bad-id' },
      }),
    });

    const removed = new Map<string, string>([
      ['10', JSON.stringify({ text: 'old' })],
      ['12', JSON.stringify({ text: 'synced' })],
    ]);
    mergeFn(
      prefs,
      'https://krug.example',
      removed,
      new Set(['0']),
      'sync_server_url',
      'sync_token_enc',
      'queue_json',
      (u) => u,
      (id) => /^[1-9][0-9]{0,18}$/.test(id)
    );

    const after = JSON.parse(prefs.getString('queue_json'));
    assert.deepEqual(after, {
      '10': { text: 'new' },
      '11': { text: 'added' },
      '13': { text: 'redirected' },
    });

    // Switching server mid-flight must prevent mergeQueueRemovals from touching the new server queue
    const switchedPrefs = createMockPrefs({
      sync_server_url: 'https://other.example',
      sync_token_enc: 'enc_tok_2',
      queue_json: JSON.stringify({ '12': { text: 'synced' } }),
    });
    mergeFn(
      switchedPrefs,
      'https://krug.example',
      new Map([['12', JSON.stringify({ text: 'synced' })]]),
      new Set(),
      'sync_server_url',
      'sync_token_enc',
      'queue_json',
      (u) => u,
      (id) => /^[1-9][0-9]{0,18}$/.test(id)
    );
    assert.deepEqual(JSON.parse(switchedPrefs.getString('queue_json')), {
      '12': { text: 'synced' },
    });
  });

  it('keeps drafts in queue and schedules retry on HTTP 301, 302, 307, and 308 redirects', () => {
    const classify = compileClassifyHttpStatusFromJava(loadDraftWorkerSource());
    for (const code of [301, 302, 303, 307, 308]) {
      assert.equal(classify(code), 'RETRY', `HTTP ${code} must NOT remove draft`);
      const outcome = simulateDoWork({ '42': code }, classify, 0);
      assert.equal(outcome.result, 'retry', `HTTP ${code} should retry safely`);
      assert.deepEqual(outcome.remainingQueueKeys, ['42'], `HTTP ${code} must keep draft queued`);
      assert.equal(outcome.clearedCredentials, false, `HTTP ${code} must not wipe credentials`);
    }
  });

  it('handles 2xx, 400, 401, 403, 404, and 5xx accurately', () => {
    const classify = compileClassifyHttpStatusFromJava(loadDraftWorkerSource());

    for (const ok of [200, 201, 204, 299]) {
      assert.equal(classify(ok), 'REMOVE', `HTTP ${ok} should remove synced draft`);
    }
    for (const permanentClient of [400, 403, 404]) {
      assert.equal(classify(permanentClient), 'REMOVE', `HTTP ${permanentClient} should drop invalid/forbidden/missing draft`);
    }
    assert.equal(classify(401), 'CLEAR_AUTH_AND_FAIL', 'HTTP 401 must clear stored token and queue');
    for (const retryable of [408, 429, 500, 502, 503, 504]) {
      assert.equal(classify(retryable), 'RETRY', `HTTP ${retryable} must retry while keeping draft`);
    }

    const mixed = simulateDoWork({ '10': 302, '11': 200, '12': 503, '13': 404 }, classify, 1);
    assert.equal(mixed.result, 'retry');
    assert.deepEqual(mixed.remainingQueueKeys, ['10', '12']);
    assert.equal(mixed.clearedCredentials, false);

    const unauthorized = simulateDoWork({ '20': 401 }, classify, 0);
    assert.equal(unauthorized.result, 'failure');
    assert.deepEqual(unauthorized.remainingQueueKeys, []);
    assert.equal(unauthorized.clearedCredentials, true);
  });

  it('preserves queued drafts even after exhausting MAX_RETRY_ATTEMPTS on persistent 3xx redirects', () => {
    const src = loadDraftWorkerSource();
    const maxMatch = src.match(/MAX_RETRY_ATTEMPTS\s*=\s*(\d+)/);
    assert.ok(maxMatch);
    const maxAttempts = Number(maxMatch[1]);
    assert.ok(maxAttempts >= 3 && maxAttempts <= 10);

    const classify = compileClassifyHttpStatusFromJava(src);
    const exhausted = simulateDoWork({ '77': 308 }, classify, maxAttempts, maxAttempts);
    assert.equal(exhausted.result, 'failure');
    assert.deepEqual(exhausted.remainingQueueKeys, ['77']);
    assert.equal(exhausted.clearedCredentials, false);
  });
});
