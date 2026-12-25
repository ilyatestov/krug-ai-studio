import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function readAndroid(rel: string): string {
  return fs.readFileSync(path.resolve(rel), 'utf8');
}

function makeWhitespaceCtrlCheck(source: string): RegExp {
  const m = source.match(/WHITESPACE_OR_CTRL\s*=\s*Pattern\.compile\(("(?:\\.|[^"\\])*")\);/);
  assert.ok(m, 'Source must define WHITESPACE_OR_CTRL pattern');
  return new RegExp(JSON.parse(m[1]) as string);
}

function extractJavaMethod(source: string, headerRegex: RegExp): string {
  const m = source.match(headerRegex);
  assert.ok(m, `Method matching ${headerRegex} not found`);
  const brace = source.indexOf('{', m.index!);
  let depth = 0;
  for (let i = brace; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') {
      depth--;
      if (depth === 0) return source.slice(brace + 1, i);
    }
  }
  throw new Error('Unbalanced Java method');
}

function compileFcmHelpers(src: string) {
  const badRe = makeWhitespaceCtrlCheck(src);
  const validBody = extractJavaMethod(src, /static\s+boolean\s+isValidFcmToken\s*\(/)
    .replace(/String\s+clean\s*=/g, 'const clean =')
    .replace(/clean\.isEmpty\(\)/g, 'clean.length === 0')
    .replace(/clean\.length\(\)/g, 'clean.length')
    .replace(/MAX_FCM_TOKEN_LEN/g, '4096')
    .replace(/WHITESPACE_OR_CTRL\.matcher\(clean\)\.find\(\)/g, 'badRe.test(clean)');
  const isValidFcmToken = new Function('token', 'badRe', validBody) as (t: string | null, re: RegExp) => boolean;

  const textBody = extractJavaMethod(src, /static\s+String\s+sanitizeNotificationText\s*\(/)
    .replace(/String\s+cleaned\s*=/g, 'const cleaned =')
    .replace(/raw\.replaceAll\(("(?:\\.|[^"\\])*"),\s*("(?:\\.|[^"\\])*")\)/g, (_, p, r) => `raw.replace(new RegExp(${JSON.stringify(JSON.parse(p))}, "g"), ${JSON.stringify(JSON.parse(r))})`)
    .replace(/cleaned\.isEmpty\(\)/g, 'cleaned.length === 0')
    .replace(/cleaned\.length\(\)/g, 'cleaned.length')
    .replace(/cleaned\.substring\(/g, 'cleaned.slice(');
  const sanitizeText = new Function('raw', 'maxLen', 'fallback', textBody) as (r: string | null, m: number, f: string) => string;

  const targetBody = extractJavaMethod(src, /static\s+String\s+sanitizeNotificationTargetUrl\s*\(/)
    .replace(/String\s+trimmed\s*=/g, 'const trimmed =')
    .replace(/trimmed\.isEmpty\(\)/g, 'trimmed.length === 0')
    .replace(/trimmed\.length\(\)/g, 'trimmed.length')
    .replace(/trimmed\.contains\(([^)]+)\)/g, 'trimmed.includes($1)')
    .replace(/trimmed\.startsWith\(([^)]+)\)/g, 'trimmed.startsWith($1)')
    .replace(/MAX_TARGET_URL_LEN/g, '2048')
    .replace(/WHITESPACE_OR_CTRL\.matcher\(trimmed\)\.find\(\)/g, 'badRe.test(trimmed)');
  const sanitizeTarget = new Function('raw', 'badRe', targetBody) as (r: string | null, re: RegExp) => string | null;

  return {
    isValidFcmToken: (t: string | null) => isValidFcmToken(t, badRe),
    sanitizeText,
    sanitizeTarget: (r: string | null) => sanitizeTarget(r, badRe),
  };
}

describe('Android FCM, Security, URL/Header Validation & Biometrics Regression Tests', () => {
  it('KrugFcmHelper validates tokens strictly (including newlines/control chars) and caps payload fields', () => {
    const src = readAndroid('android/app/src/main/java/com/krug/chat/KrugFcmHelper.java');
    const { isValidFcmToken, sanitizeText } = compileFcmHelpers(src);

    assert.equal(isValidFcmToken(null), false);
    assert.equal(isValidFcmToken(''), false);
    assert.equal(isValidFcmToken('   '), false);
    assert.equal(isValidFcmToken('tok with space'), false);
    assert.equal(isValidFcmToken('tok_abc\ntok_evil'), false);
    assert.equal(isValidFcmToken('tok_abc\rtok_evil'), false);
    assert.equal(isValidFcmToken('tok_abc\u0000evil'), false);
    assert.equal(isValidFcmToken('a'.repeat(4097)), false);
    assert.equal(isValidFcmToken('dK9x_ab12:APA91bF-valid_Token.123'), true);

    assert.match(src, /channel\.setLockscreenVisibility\(NotificationCompat\.VISIBILITY_PRIVATE\);/);
    assert.match(src, /\.setPublicVersion\(publicVersion\)/);
    assert.match(src, /public static void clearFcmToken\(Context context\)/);
    assert.match(src, /catch \(SecurityException ignored\)/);
    assert.doesNotMatch(src, /clean\.matches\("\.\*\\\\s\.\*"\)/);

    assert.equal(sanitizeText(null, 120, 'Круг'), 'Круг');
    assert.equal(sanitizeText('  \r\n\t  ', 120, 'Круг'), 'Круг');
    assert.equal(sanitizeText('Привет\nмир\u0000!', 120, 'Круг'), 'Привет мир !');
    assert.equal(sanitizeText('x'.repeat(200), 120, 'Круг').length, 120);
    assert.equal(sanitizeText('y'.repeat(800), 500, '').length, 500);
  });

  it('KrugFcmHelper sanitizes notification targetUrl against scheme-relative, backslash, control-char, and oversized payloads', () => {
    const src = readAndroid('android/app/src/main/java/com/krug/chat/KrugFcmHelper.java');
    const { sanitizeTarget } = compileFcmHelpers(src);

    assert.equal(sanitizeTarget(null), null);
    assert.equal(sanitizeTarget(''), null);
    assert.equal(sanitizeTarget('//evil.example/chat'), null);
    assert.equal(sanitizeTarget('https://krug.example\\@evil.example'), null);
    assert.equal(sanitizeTarget('/chats/1\r\nX-Inject: 1'), null);
    assert.equal(sanitizeTarget('/chats/' + '1'.repeat(2050)), null);
    assert.equal(sanitizeTarget('/?chat=42'), '/?chat=42');
    assert.equal(sanitizeTarget('https://krug.example/chats/42'), 'https://krug.example/chats/42');
  });

  it('DraftSyncWorker rejects header-injectable tokens, invalid chat IDs, and query/fragment/trailing-? server URLs', () => {
    const src = readAndroid('android/app/src/main/java/com/krug/chat/DraftSyncWorker.java');
    const badRe = makeWhitespaceCtrlCheck(src);
    const idPatternMatch = src.match(/POSITIVE_ID_PATTERN\s*=\s*Pattern\.compile\(("(?:\\.|[^"\\])*")\);/);
    assert.ok(idPatternMatch);
    const idRe = new RegExp(JSON.parse(idPatternMatch[1]) as string);

    const authBody = extractJavaMethod(src, /static\s+boolean\s+isValidAuthToken\s*\(/)
      .replace(/String\s+clean\s*=/g, 'const clean =')
      .replace(/clean\.isEmpty\(\)/g, '(clean.length === 0)')
      .replace(/WHITESPACE_OR_CTRL\.matcher\(clean\)\.find\(\)/g, 'badRe.test(clean)');
    const isValidAuthToken = new Function('token', 'badRe', authBody) as (t: string | null, re: RegExp) => boolean;

    const idBody = extractJavaMethod(src, /static\s+boolean\s+isValidPositiveChatId\s*\(/)
      .replace(/POSITIVE_ID_PATTERN\.matcher\(chatIdKey\)\.matches\(\)/g, 'idRe.test(chatIdKey)')
      .replace(/Long\.parseLong\(chatIdKey\)\s*>\s*0L/g, '(BigInt(chatIdKey) > 0n && BigInt(chatIdKey) <= 9223372036854775807n)')
      .replace(/catch\s*\(NumberFormatException\s+e\)/g, 'catch (e)');
    const isValidPositiveChatId = new Function('chatIdKey', 'idRe', idBody) as (k: string | null, re: RegExp) => boolean;

    const normBody = extractJavaMethod(src, /static\s+String\s+normalizeValidServerUrl\s*\(/)
      .replace(/String\s+(\w+)\s*=/g, 'let $1 =')
      .replace(/URI\s+uri\s*=\s*URI\.create\(trimmed\);/, 'const u = new URL(trimmed); const uri = { getScheme: () => u.protocol.replace(/:$/, ""), getHost: () => u.hostname, getUserInfo: () => (u.username || u.password || trimmed.includes("@")) ? "u" : null, getQuery: () => u.search ? u.search.slice(1) : null, getFragment: () => u.hash ? u.hash.slice(1) : null };')
      .replace(/WHITESPACE_OR_CTRL\.matcher\(trimmed\)\.find\(\)/g, 'badRe.test(trimmed)')
      .replace(/trimmed\.contains\(([^)]+)\)/g, 'trimmed.includes($1)')
      .replace(/trimmed\.isEmpty\(\)/g, '(trimmed.length === 0)')
      .replace(/host\.isEmpty\(\)/g, '(host.length === 0)')
      .replace(/\.length\(\)/g, '.length')
      .replace(/\.substring\(/g, '.slice(')
      .replace(/"(http|https)"\.equalsIgnoreCase\(scheme\)/g, '(scheme.toLowerCase() === "$1")')
      .replace(/catch\s*\(Exception\s+e\)/g, 'catch (e)');
    const normServer = new Function('raw', 'badRe', normBody) as (r: string | null, re: RegExp) => string;

    assert.equal(isValidAuthToken('abc\r\nX-Evil: 1', badRe), false);
    assert.equal(isValidAuthToken('abc def', badRe), false);
    assert.equal(isValidAuthToken('', badRe), false);
    assert.equal(isValidAuthToken('jwt.header.sig', badRe), true);

    assert.equal(isValidPositiveChatId('0', idRe), false);
    assert.equal(isValidPositiveChatId('-1', idRe), false);
    assert.equal(isValidPositiveChatId('abc', idRe), false);
    assert.equal(isValidPositiveChatId('9223372036854775808', idRe), false);
    assert.equal(isValidPositiveChatId('42', idRe), true);
    assert.equal(isValidPositiveChatId('9223372036854775807', idRe), true);

    assert.equal(normServer('https://krug.example///', badRe), 'https://krug.example');
    assert.equal(normServer('https://krug.example?', badRe), '');
    assert.equal(normServer('https://krug.example#a', badRe), '');
    assert.equal(normServer('https://u:p@krug.example', badRe), '');
    assert.equal(normServer('ftp://krug.example', badRe), '');

    assert.match(src, /conn\.setUseCaches\(false\);/);
    assert.match(src, /conn\.setFixedLengthStreamingMode\(payload\.length\);/);
    assert.match(src, /catch \(Exception corrupted\)\s*\{\s*map = new JSONObject\(\);/);
  });

  it('MainActivity enforces download userInfo check, target userInfo check, server URL hygiene, FCM cleanup, and WebViewClient detach', () => {
    const src = readAndroid('android/app/src/main/java/com/krug/chat/MainActivity.java');
    assert.match(src, /downloadUri\.getUserInfo\(\)\s*==\s*null\s*&&\s*isTrustedServerOrigin\(downloadUri\)/);
    assert.match(src, /parsed\.getUserInfo\(\)\s*!=\s*null/);
    assert.match(src, /DraftSyncWorker\.isValidAuthToken\(authToken\)/);
    assert.match(src, /KrugFcmHelper\.sanitizeNotificationTargetUrl\(rawTarget\)/);
    assert.match(src, /webView\.setWebViewClient\(null\);/);
    assert.match(src, /KrugFcmHelper\.clearFcmToken\(this\);/);
    assert.match(src, /!DraftSyncWorker\.isValidAuthToken\(clean\)/);
  });

  it('BiometricLockHelper enforces availability, lockout/cancel classification, non-reentrant prompt, and clock-rollback lock', () => {
    const src = readAndroid('android/app/src/main/java/com/krug/chat/BiometricLockHelper.java');
    assert.match(src, /boolean next = enabled && isAvailable\(context\);/);
    assert.match(src, /if \(promptShowing \|\| activity\.isFinishing\(\) \|\| activity\.isDestroyed\(\)\)/);
    assert.match(src, /BiometricPrompt\.ERROR_LOCKOUT/);
    assert.match(src, /BiometricPrompt\.ERROR_LOCKOUT_PERMANENT/);
    assert.match(src, /BiometricPrompt\.ERROR_USER_CANCELED/);
    assert.match(src, /BiometricPrompt\.ERROR_CANCELED/);
    assert.match(src, /now < lastBg \|\| \(now - lastBg\) >= LOCK_GRACE_PERIOD_MS/);
  });

  it('AndroidManifest and network_security_config preserve minimal permissions, no backup, no cleartext, and debug-only user CAs', () => {
    const manifest = readAndroid('android/app/src/main/AndroidManifest.xml');
    assert.match(manifest, /android:allowBackup="false"/);
    assert.match(manifest, /android:usesCleartextTraffic="false"/);
    assert.match(manifest, /android:authorities="\$\{applicationId\}\.fileprovider"[\s\S]*?android:exported="false"/);
    assert.match(manifest, /android\.permission\.WRITE_EXTERNAL_STORAGE"[\s\S]*?android:maxSdkVersion="28"/);
    assert.match(manifest, /android\.intent\.action\.MAIN/);
    assert.doesNotMatch(manifest, /READ_EXTERNAL_STORAGE|ACCESS_FINE_LOCATION|ACCESS_COARSE_LOCATION|READ_CONTACTS/);

    const nsc = readAndroid('android/app/src/main/res/xml/network_security_config.xml');
    const baseCfg = nsc.match(/<base-config[\s\S]*?<\/base-config>/)?.[0] || '';
    const debugCfg = nsc.match(/<debug-overrides>[\s\S]*?<\/debug-overrides>/)?.[0] || '';
    assert.match(baseCfg, /cleartextTrafficPermitted="false"/);
    assert.doesNotMatch(baseCfg, /certificates src="user"/);
    assert.match(debugCfg, /certificates src="user"/);
  });
});
