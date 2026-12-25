import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function loadMainActivitySource(): string {
  return fs.readFileSync(
    path.resolve('android/app/src/main/java/com/krug/chat/MainActivity.java'),
    'utf8'
  );
}

function compileSanitizeFileNameFromJava(source: string): (raw: string | null | undefined) => string {
  const maxMatch = source.match(/MAX_SANITIZED_FILENAME_LEN\s*=\s*(\d+)/);
  assert.ok(maxMatch, 'MainActivity.java must define MAX_SANITIZED_FILENAME_LEN');
  const maxLen = Number(maxMatch[1]);

  const methodMatch = source.match(
    /static\s+String\s+sanitizeFileName\s*\([^)]*\)\s*\{([\s\S]*?)\n    \}/
  );
  assert.ok(methodMatch, 'MainActivity.java must define static String sanitizeFileName');

  // Execute the Java sanitization logic in JS with matching semantics
  const jsBody = methodMatch[1]
    .replace(/\bString\s+/g, 'let ')
    .replace(/\bint\s+/g, 'let ')
    .replace(/\.replaceAll\(/g, '.replace(')
    .replace(/\.isEmpty\(\)/g, '.length === 0')
    .replace(/\.equals\(([^)]+)\)/g, ' === $1')
    .replace(/\.substring\(/g, '.slice(')
    .replace(/\.length\(\)/g, '.length')
    .replace(/\.replace\(("(?:\\.|[^"\\])*")/g, (_, quoted) => {
      const pattern = JSON.parse(quoted) as string;
      return `.replace(new RegExp(${JSON.stringify(pattern)}, "g")`;
    })
    .replace(/MAX_SANITIZED_FILENAME_LEN/g, String(maxLen));

  const fn = new Function('raw', jsBody) as (raw: string | null | undefined) => string;
  return (raw) => fn(raw == null ? null : raw);
}

describe('Android MainActivity security and lifecycle hardening', () => {
  it('clears authToken, currentTrustedWebUrl, and DraftSyncWorker credentials when primary server URL changes', () => {
    const src = loadMainActivitySource();
    assert.match(src, /private void clearSessionForServerChange\(String nextServerUrl\)/);
    assert.match(src, /clearSessionForServerChange\(next\);/);
    assert.match(src, /clearSessionForServerChange\(nextPrimary\);/);

    const clearIdx = src.indexOf('private void clearSessionForServerChange');
    const clearBlock = src.slice(clearIdx, clearIdx + 300);
    assert.match(clearBlock, /authToken\s*=\s*"";/);
    assert.match(clearBlock, /currentTrustedWebUrl\s*=\s*"";/);
    assert.match(clearBlock, /DraftSyncWorker\.updateCredentials\(this,\s*nextServerUrl,\s*""\);/);
  });

  it('preserves active mirror and trusted URL across Activity recreation without replaying stale notification intents', () => {
    const src = loadMainActivitySource();
    assert.match(src, /protected void onSaveInstanceState\(@NonNull Bundle outState\)/);
    assert.match(src, /outState\.putString\(STATE_ACTIVE_SERVER_URL,\s*activeServerUrl\)/);
    assert.match(src, /outState\.putString\(STATE_TRUSTED_WEB_URL,\s*trusted\)/);
    assert.match(src, /savedInstanceState\s*==\s*null\s*&&\s*getIntent\(\)\s*!=\s*null/);
    assert.match(src, /resolveTrustedTargetUrl\(savedInstanceState\.getString\(STATE_TRUSTED_WEB_URL\)\)/);
  });

  it('guards camera fallback against empty 0-byte files and parses ClipData in file chooser results', () => {
    const src = loadMainActivitySource();
    assert.match(src, /camFile\.exists\(\)\s*&&\s*camFile\.length\(\)\s*>\s*0L/);
    assert.match(src, /private Uri\[\] parseFileChooserResult\(int resultCode, @NonNull Intent data\)/);
    assert.match(src, /data\.getClipData\(\)/);
    assert.match(src, /req\.setTitle\(fileName\);/);
  });

  it('sanitizes traversal, control characters, dotfiles, and overlong filenames while keeping extensions', () => {
    const sanitize = compileSanitizeFileNameFromJava(loadMainActivitySource());

    assert.equal(sanitize(null), 'krug_file');
    assert.equal(sanitize(''), 'krug_file');
    assert.equal(sanitize('   '), 'krug_file');
    assert.equal(sanitize('..'), 'krug_file');
    assert.equal(sanitize('...'), 'krug_file');
    assert.equal(sanitize('.hidden'), 'hidden');
    assert.equal(sanitize('a/b\\c:d*e?f"g<h>i|j.pdf'), 'a_b_c_d_e_f_g_h_i_j.pdf');
    assert.equal(sanitize('report\u0000\r\n.txt'), 'report.txt');
    assert.equal(sanitize('Фото 2026.jpg'), 'Фото 2026.jpg');

    const longName = 'a'.repeat(240) + '.docx';
    const sanitizedLong = sanitize(longName);
    assert.equal(sanitizedLong.length, 180);
    assert.ok(sanitizedLong.endsWith('.docx'));
  });

  it('executes Java normalizeServerUrl and resolveUniqueFile edge cases', () => {
    const mainSrc = loadMainActivitySource();
    const forbiddenReMatch = mainSrc.match(/SERVER_URL_FORBIDDEN_CHARS\s*=\s*Pattern\.compile\(("(?:\\.|[^"\\])*")\);/);
    assert.ok(forbiddenReMatch);
    const forbiddenPattern = new RegExp(JSON.parse(forbiddenReMatch[1]) as string);

    const methodMatch = mainSrc.match(/static\s+String\s+normalizeServerUrl\s*\([^)]*\)\s*\{([\s\S]*?)\n    \}/);
    assert.ok(methodMatch);
    const jsNorm = methodMatch[1]
      .replace(/String\s+(\w+)\s*=/g, 'let $1 =')
      .replace(/Uri\s+parsed\s*=\s*Uri\.parse\(trimmed\);/, 'const u = new URL(trimmed); const parsed = { getHost: () => u.hostname, getUserInfo: () => (u.username || u.password || trimmed.includes("@")) ? "u" : null, getQuery: () => u.search ? u.search.slice(1) : null, getFragment: () => u.hash ? u.hash.slice(1) : null };')
      .replace(/SERVER_URL_FORBIDDEN_CHARS\.matcher\(trimmed\)\.find\(\)/g, 'forbiddenPattern.test(trimmed)')
      .replace(/trimmed\.toLowerCase\(Locale\.ROOT\)/g, 'trimmed.toLowerCase()')
      .replace(/trimmed\.isEmpty\(\)/g, 'trimmed.length === 0')
      .replace(/host\.trim\(\)\.isEmpty\(\)/g, 'host.trim().length === 0')
      .replace(/\.length\(\)/g, '.length')
      .replace(/\.substring\(/g, '.slice(')
      .replace(/catch\s*\(Exception\s+e\)/g, 'catch (e)');

    const normFn = new Function('raw', 'forbiddenPattern', jsNorm) as (raw: string | null, re: RegExp) => string | null;
    const norm = (raw: string | null) => normFn(raw, forbiddenPattern);

    assert.equal(norm(null), null);
    assert.equal(norm('HTTPS://Krug.Example///'), 'https://Krug.Example');
    assert.equal(norm('http://localhost:8080/'), 'http://localhost:8080');
    assert.equal(norm('https://krug.example?'), null);
    assert.equal(norm('https://krug.example#frag'), null);
    assert.equal(norm('https://krug.example\u0000/bad'), null);
    assert.equal(norm('https://user@krug.example'), null);
    assert.equal(norm('ftp://krug.example'), null);

    // Execute resolveUniqueFile against real temp directory
    const uniqueMatch = mainSrc.match(/static\s+File\s+resolveUniqueFile\s*\([^)]*\)\s*\{([\s\S]*?)\n    \}/);
    assert.ok(uniqueMatch);
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'krug-unique-'));
    try {
      fs.writeFileSync(path.join(tmpDir, 'report.pdf'), '1');
      fs.writeFileSync(path.join(tmpDir, 'report (1).pdf'), '2');

      class MockFile {
        dir: string;
        name: string;
        constructor(d: string, n: string) { this.dir = d; this.name = n; }
        exists() { return fs.existsSync(path.join(this.dir, this.name)); }
      }
      const jsUnique = uniqueMatch[1]
        .replace(/File\s+(\w+)\s*=/g, 'let $1 =')
        .replace(/int\s+(\w+)\s*=/g, 'let $1 =')
        .replace(/String\s+(\w+)\s*=/g, 'let $1 =')
        .replace(/new\s+File\(/g, 'new MockFile(')
        .replace(/for\s*\(let\s+idx\s*=/g, 'for (let idx =')
        .replace(/\.lastIndexOf\(/g, '.lastIndexOf(')
        .replace(/\.substring\(/g, '.slice(')
        .replace(/System\.currentTimeMillis\(\)/g, 'Date.now()');
      const resolveFn = new Function('dir', 'fileName', 'MockFile', jsUnique) as (d: string, f: string, MF: typeof MockFile) => MockFile;
      const picked = resolveFn(tmpDir, 'report.pdf', MockFile);
      assert.equal(picked.name, 'report (2).pdf');
      assert.equal(resolveFn(tmpDir, 'fresh.txt', MockFile).name, 'fresh.txt');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('hardens biometric clock handling, cold-start lock enforcement, WebView alpha recovery, graceful file executor shutdown, and notification notify()', () => {
    const mainSrc = loadMainActivitySource();
    assert.match(mainSrc, /else if \(webView != null && webView\.getAlpha\(\) < 1f\)\s*\{\s*webView\.setAlpha\(1f\);/);
    assert.match(mainSrc, /biometricLockHelper\.onColdStart\(this,\s*savedInstanceState\s*!=\s*null\)/);
    assert.match(mainSrc, /fileIoExecutor\.shutdown\(\);/);
    assert.doesNotMatch(mainSrc, /fileIoExecutor\.shutdownNow\(\);/);
    assert.match(mainSrc, /fileIoExecutor\.isShutdown\(\)/);

    const bioSrc = fs.readFileSync(
      path.resolve('android/app/src/main/java/com/krug/chat/BiometricLockHelper.java'),
      'utf8'
    );
    const shouldPromptBody = bioSrc.match(/public\s+boolean\s+shouldPromptOnStart\s*\(Context\s+context\)\s*\{([\s\S]*?)\n    \}/)?.[1];
    const coldStartBody = bioSrc.match(/public\s+void\s+onColdStart\s*\(Context\s+context,\s*boolean\s+hasSavedInstanceState\)\s*\{([\s\S]*?)\n    \}/)?.[1];
    assert.ok(shouldPromptBody && coldStartBody);

    const prefsMap = new Map<string, unknown>([['biometric_lock_enabled', true], ['biometric_locked', false], ['biometric_last_bg_ms', 0]]);
    let nowMs = 1_000_000;
    let enabledFlag = true;
    let availableFlag = true;
    const mockPrefs = {
      getBoolean: (k: string, d: boolean) => (prefsMap.has(k) ? Boolean(prefsMap.get(k)) : d),
      getLong: (k: string, d: number) => (prefsMap.has(k) ? Number(prefsMap.get(k)) : d),
      edit: () => {
        const api = {
          putBoolean: (k: string, v: boolean) => { prefsMap.set(k, v); return api; },
          putLong: (k: string, v: number) => { prefsMap.set(k, v); return api; },
          apply: () => {},
        };
        return api;
      },
    };
    const mockCtx = { getSharedPreferences: () => mockPrefs };
    const compileBio = (body: string, args: string[]) => new Function(
      ...args,
      'Context', 'PREFS_NAME', 'KEY_LOCKED', 'KEY_LAST_BACKGROUNDED_MS', 'LOCK_GRACE_PERIOD_MS', 'isEnabled', 'isAvailable', 'System',
      body
        .replace(/SharedPreferences\s+\w+\s*=\s*/g, 'const prefs = ')
        .replace(/long\s+/g, 'const ')
        .replace(/15_000L|0L/g, (m) => m.replace('_', '').replace('L', ''))
    );

    const runColdStart = compileBio(coldStartBody, ['context', 'hasSavedInstanceState']);
    const runShouldPrompt = compileBio(shouldPromptBody, ['context']);
    const callCold = (saved: boolean) => runColdStart(mockCtx, saved, { MODE_PRIVATE: 0 }, 'krug_prefs', 'biometric_locked', 'biometric_last_bg_ms', 15000, () => enabledFlag, () => availableFlag, { currentTimeMillis: () => nowMs });
    const callPrompt = () => runShouldPrompt(mockCtx, { MODE_PRIVATE: 0 }, 'krug_prefs', 'biometric_locked', 'biometric_last_bg_ms', 15000, () => enabledFlag, () => availableFlag, { currentTimeMillis: () => nowMs });

    // Cold launch after crash/force-stop when lastBg == 0 must lock
    callCold(false);
    assert.equal(callPrompt(), true);

    // Within 15s grace period must NOT lock
    prefsMap.set('biometric_locked', false);
    prefsMap.set('biometric_last_bg_ms', 995_000);
    nowMs = 1_000_000;
    assert.equal(callPrompt(), false);

    // Clock rolled back while backgrounded (now < lastBg) MUST lock
    prefsMap.set('biometric_locked', false);
    prefsMap.set('biometric_last_bg_ms', 1_500_000);
    nowMs = 1_000_000;
    assert.equal(callPrompt(), true);

    // Disabling biometrics in system settings resets lock state and avoids blank screen
    availableFlag = false;
    assert.equal(callPrompt(), false);
    assert.equal(prefsMap.get('biometric_locked'), false);

    const fcmSrc = fs.readFileSync(
      path.resolve('android/app/src/main/java/com/krug/chat/KrugFcmHelper.java'),
      'utf8'
    );
    assert.match(fcmSrc, /catch \(SecurityException ignored\)/);
  });
});
