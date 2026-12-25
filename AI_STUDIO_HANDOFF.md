# AI Studio ↔ Main Repo Handoff (`krug-ai-studio` → `krug`)

Этот файл ведётся в workspace AI Studio (`https://github.com/ilyatestov/krug-ai-studio`) как журнал передачи изменений и предупреждений для основной разработки в `https://github.com/ilyatestov/krug`.

---

## 1. Текущая сверка репозиториев (2026-12-25 UTC)

- **`ilyatestov/krug` (`main` = `ecb45b33`)**: `Krug CI #431` зелёный, однако при синхронизации контейнера в `ecb45b33` были перезаписаны часть backend/test-файлов из PR #102/#103 (см. раздел 3 ниже).
- **`ilyatestov/krug-ai-studio` (`main` = `c4496b60`)**: отдельный workspace-репозиторий AI Studio для Android, адаптивного UI и предварительных исправлений.

---

## 2. Что готово, проверено и стоит сохранять в `ilyatestov/krug`

### A. Полный Android Security & Lifecycle Hardening (8 файлов)
Уже находятся в `ilyatestov/krug` (`ecb45b33`), проверены `npm test` и статическим анализом Java:
- `android/app/src/main/java/com/krug/chat/DraftSyncWorker.java`
  - HTTP `3xx` (`301`, `302`, `303`, `307`, `308`) классифицируются как `RETRY` через `classifyHttpStatus(int status)` — черновик не удаляется при редиректе.
  - `setInstanceFollowRedirects(false)` сохранён, `Location` не читается, `Authorization` никогда не уходит на другой host.
  - Добавлены `BackoffPolicy.EXPONENTIAL` (15 с), `MAX_RETRY_ATTEMPTS = 5` (без удаления очереди по исчерпании попыток), `QUEUE_LOCK`, `isStopped()`, `mergeQueueRemovals()` по snapshot JSON, защита новой сессии от устаревшего `401`, восстановление повреждённого `KEY_QUEUE_JSON`, `isValidAuthToken()`, `isValidPositiveChatId()`, запрет query/fragment/userinfo/управляющих символов в URL сервера, `setUseCaches(false)` и `setFixedLengthStreamingMode()`.
- `android/app/src/main/java/com/krug/chat/MainActivity.java`
  - `clearSessionForServerChange()` при смене или сбросе основного URL сервера (очищает `authToken`, `currentTrustedWebUrl`, очередь `DraftSyncWorker` и кешированный FCM-токен).
  - `onSaveInstanceState` + безопасное восстановление `activeServerUrl` и `currentTrustedWebUrl` без повторного открытия устаревшего `EXTRA_TARGET_URL`.
  - Поддержка `ClipData` в `parseFileChooserResult()` и проверка непустого файла камеры (`camFile.exists() && camFile.length() > 0L`).
  - Усилен `sanitizeFileName()` (управляющие символы, `.`/`..`, ведущие точки, лимит `180` символов с сохранением расширения) + `req.setTitle(fileName)` в `DownloadManager`.
  - Проверка `downloadUri.getUserInfo() == null` и `DraftSyncWorker.isValidAuthToken(authToken)` перед добавлением `Cookie`/`Authorization`; проверка query/fragment в `normalizeServerUrl()`; отбрасывание невалидных токенов в `syncAuthToken()`; восстановление `webView.setAlpha(1f)` в `onStart()`; `webView.setWebViewClient(null)` и `fileIoExecutor.shutdown()` в `onDestroy()` с проверкой `isShutdown()`.
- `android/app/src/main/java/com/krug/chat/BiometricLockHelper.java`
  - Перевод системных часов назад в фоне (`now < lastBg`) трактуется как истёкший льготный период.
- `android/app/src/main/java/com/krug/chat/KrugFcmHelper.java`
  - Исправлен regex валидации токена (`WHITESPACE_OR_CTRL` вместо `.*\s.*`) + лимит `4096`, добавлен `clearFcmToken()`, санитизация/лимиты `title`/`body`/`targetUrl`, `VISIBILITY_PRIVATE` + нейтральный `setPublicVersion()`, `catch (SecurityException)` при `notify()`.
- Тесты и отчёт:
  - `tests/android_draft_sync_redirect.test.ts`
  - `tests/android_main_activity_hardening.test.ts`
  - `tests/android_fcm_and_security.test.ts`
  - `android/ANDROID_AUDIT.md` (полный аудит и 14 сценариев ручной проверки).

### B. Исправление гонки холодного старта Cloud SQL (2 файла)
Уже находятся в `ilyatestov/krug` (`ecb45b33`), также стоит оставить:
- `src/scheduledMessages.ts` — добавлены `isUnixSocketPending()` (пропускает фоновый тик планировщика, если `.s.PGSQL.5432` ещё не поднят Cloud SQL Auth Proxy) и `isTransientSchedulerDbStartupError()` (понижает `ENOENT`/`ECONNREFUSED`/`57P01`–`57P03` до `console.warn`).
- `tests/p3_1_scheduled_messages.test.ts` — регрессионный тест на `isUnixSocketPending` и `isTransientSchedulerDbStartupError`.

---

## 3. Важно для ChatGPT: что нужно восстановить/убрать в `ilyatestov/krug`

Коммит `ecb45b33` в `ilyatestov/krug` произошёл из снимка контейнера AI Studio и **случайно задел 7 backend/test-файлов, откатив изменения из PR #102 (`2abeec35`) и PR #103 (`d9f74956`)**:
- `src/chatMemberRoutes.ts` (`+7/-14`)
- `src/chatService.ts` (`+2/-7`)
- `src/db/repoContext.ts` (`+0/-7`)
- `src/db/repoTypes.ts` (`+0/-1`)
- `src/db/repository.ts` (`+5/-62`)
- `tests/db_files_fail_closed.integration.test.ts` (`+0/-138`)
- `tests/db_message_reads_fail_closed.integration.test.ts` (`+0/-100`)

**Действие для `ilyatestov/krug`:**
1. Восстановить перечисленные 7 файлов из `d9f74956` (`git checkout d9f74956 -- src/chatMemberRoutes.ts src/chatService.ts src/db/repoContext.ts src/db/repoTypes.ts src/db/repository.ts tests/db_files_fail_closed.integration.test.ts tests/db_message_reads_fail_closed.integration.test.ts`).
2. Удалить из `ilyatestov/krug` временные артефакты переноса и случайные файлы, если они больше не нужны:
   - `krug-android-audit-bundle.zip`
   - `krug-android-audit.patch`
   - `bun.lock` (если не используется проектом)
   - `1.png`, `2.png` (из `f0323b42`, если не нужны).
3. Прогнать **`Build & Release Android APK`** в `ilyatestov/krug` (предыдущая сборка APK #18 была на `2ba827d1`, до нового Android-комплекта) и проверить новый APK по чек-листу из `android/ANDROID_AUDIT.md` на реальном устройстве/эмуляторе.

---

## 4. Статус проверок в AI Studio

- `npm test`: **196/196 pass** (61 suites).
- `npm run lint` (`tsc --noEmit && eslint frontend && node scripts/lint-frontend.mjs`): pass (`47` JS-файлов).
- Не запускалось в контейнере AI Studio: Gradle/APK сборка и тестирование на физическом устройстве/эмуляторе (отсутствуют JDK, Android SDK, `adb`).
