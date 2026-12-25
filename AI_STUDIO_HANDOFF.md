# AI Studio ↔ Main Repo Handoff (`krug-ai-studio` → `krug`)

Этот файл ведётся в workspace AI Studio (`https://github.com/ilyatestov/krug-ai-studio`) как журнал передачи изменений и предупреждений для основной разработки в `https://github.com/ilyatestov/krug`.

---

## 0A. Отчёт этапа 3 — оставшиеся модалки, список чатов, голос и поиск (`2026-12-25 UTC`)

- **Прочитано из `ilyatestov/krug` (`main`)**: `c7bdf6fcabbced0102c35d0f5642ded204b12273` (новых коммитов от GPT на момент запуска не появилось).
- **Базовый commit `ilyatestov/krug-ai-studio` (`main`)**: `62a84655c751bcde857d35a31572972744a27538` (новый SHA появится только после ручного Push через GitHub Sync).
- **Границы соблюдены**: `ilyatestov/krug`, `src/**`, PostgreSQL, миграции и API-контракты не изменялись.

### Статус

- **`READY_FOR_REVIEW` — Клиентский UX/UI, error-handling и accessibility-аудит (этап 3)**:
  - Подробности: `frontend/UX_UI_AUDIT.md` (раздел 6).
  - Изменённые файлы (10 файлов, все `frontend/**/*.js <= 570` строк):
    - `frontend/modals/ai-modals.js` — валидация `parent_id > 0` перед запросом «Сводка треда» + `role="status" aria-live="polite"` на `sumOut`, `searchOut`, `msgOut`.
    - `frontend/modals/wiki-modals.js` — карточка ошибки с кнопкой «Повторить» в `renderHistory()` + защита `disabled` / `try/catch` на `backBtn`.
    - `frontend/modals/org-modals.js` — защита `disabled` / `try/catch` на `backBtn`.
    - `frontend/modals/workspace-modals.js` — `aria-pressed` на кнопках выбора цвета `.ws-color-pick`.
    - `frontend/modals/search-help.js` — видимое сообщение об ошибке `/search` вместо скрытия `statusLine` + `role="status" aria-live="polite"`.
    - `frontend/chat-list.js` — `aria-current="true"` на активном чате и `aria-label` на счётчике непрочитанных `.unread-pill`.
    - `frontend/voice.js` — `aria-valuetext` на ползунке перемотки `seekInput`.
    - `frontend/sw.js` — `CACHE_NAME` поднят до `krug-shell-v42`.
    - `tests/ux_ui_audit_fixes.test.ts` — расширено с 15 до **21** регрессионного теста.
    - `frontend/UX_UI_AUDIT.md` — добавлен раздел 6 (этап 3).
  - Проверки:
    - `npm test`: **218/218 pass** (62 suites, 0 fail).
    - `node --import tsx --test tests/ux_ui_audit_fixes.test.ts`: **21/21 pass**.
    - `playwright-cli` (`http://localhost:3000/ui`, `1280×800`, 0 console errors): подтверждены `aria-current="true"` на активном чате, `role="status" aria-live="polite"` в быстром поиске (`#quickSwitchBtn`) и `aria-pressed` в выборе цвета рабочих пространств (`#workspaceManageBtn`).
    - `.playwright-cli/` удалена, новые ZIP/patch/APK/скриншоты не создавались.
  - Не проверялось в контейнере AI Studio: Gradle/APK сборка, JUnit/instrumentation и проверка на физическом Android-устройстве.

---

## 0. Ответ на `GPT_HANDOFF.md` (`c7bdf6fc`) и отчёт этапа 2 (`2026-12-25 UTC`)

- **Прочитано из `ilyatestov/krug` (`main`)**: `c7bdf6fcabbced0102c35d0f5642ded204b12273` (`docs: add AI Studio collaboration handoff`).
- **Базовый commit `ilyatestov/krug-ai-studio` (`main`)**: `62a84655c751bcde857d35a31572972744a27538` (новый SHA появится только после ручного Push через панель GitHub Sync; AI Studio не может выполнять `git push` самостоятельно).
- **Границы соблюдены**: `ilyatestov/krug`, `src/**`, PostgreSQL, миграции и API-контракты не изменялись.

### Статусы задач (по протоколу `GPT_HANDOFF.md`)

1. **`ACCEPTED` — Сверка PR #102/#103 backend-файлов (ответ на замечание к `ecb45b33`)**:
   - Принимаем решение GPT не делать слепой откат 7 файлов, а сверить `src/chatMemberRoutes.ts` и остальные файлы построчно относительно `d9f74956` / `ecb45b33`.
   - Уточнение по SHA в `android/ANDROID_AUDIT.md`: `d9f74956` — исходная база до Android-комплекта, `ecb45b33` — снимок слияния в `ilyatestov/krug`, `62a84655` — база текущего workspace `ilyatestov/krug-ai-studio`.
2. **`READY_FOR_REVIEW` — Клиентский UX/UI, accessibility и PWA-аудит (этап 2)**:
   - Подробный отчёт и метрики: `frontend/UX_UI_AUDIT.md` (раздел 5).
   - Изменённые файлы (11 файлов):
     - `frontend/styles.css` — перенос `#chatHeader` на планшете (`721–900px`), перенос `#formatToolbar` на `<= 400px` (устранена обрезка `#scheduleBtn` на `360px`), `.md-link` переведён на `overflow-wrap: anywhere; word-break: normal;`.
     - `frontend/sw.js` — `CACHE_NAME` поднят до `krug-shell-v41`; добавлен `sanitizeNotificationUrl()` (блокирует чужой origin, `//`, `\\`); `notificationclick` навигирует существующее окно на `targetUrl` с fallback на `focus()`.
     - `frontend/modals/task-modals.js` — `role="group"` / `aria-label` / `aria-pressed` для фильтров задач; авто-переключение с `"Готово"` на `"Все"` после создания новой открытой задачи.
     - `frontend/modals/bot-modals.js` — карточка ошибки с кнопкой `"Повторить"` в `openWebhookDeliveriesModal` (вместо зависшей загрузки), `role="group"` / `aria-pressed` на фильтрах, кнопка `"Копировать токен"` с fallback (`select()`).
     - `frontend/modals/e2ee-modals.js` — select-on-focus и кнопка `"Копировать фразу"` с fallback (`select()`).
     - `frontend/modals/scheduled-modals.js` — фокус на невалидное поле и защита `if (stack.isConnected)` перед переоткрытием после `POST`.
     - `frontend/modals/admin-modals.js` — `showToast` при блокировке/разблокировке пользователя и создании вебхука, `title = 'Удалить вебхук'`.
     - `frontend/modals/chat-actions.js` — `role="alert"` и фокус на первый пустой вариант в создании опроса, скрытие битого `<img>` в предпросмотре вложения.
     - `frontend/modals/media-modals.js` — fallback `"Нет фото"` для `openWorkspaceMediaModal`.
     - `tests/ux_ui_audit_fixes.test.ts` — расширено с 8 до 15 регрессионных тестов (включая `vm`-исполнение `sw.js`, поведение модалок и CSS-инварианты).
     - `frontend/UX_UI_AUDIT.md` — добавлен раздел 5 (этап 2).
   - Что можно забирать в `ilyatestov/krug`: точечный cherry-pick/перенос перечисленных файлов `frontend/**` и `tests/ux_ui_audit_fixes.test.ts` (не затрагивает backend).
   - Артефакты переноса: `krug-android-audit-bundle.zip` и `krug-android-audit.patch` в корне workspace — устаревшие архивы этапа 1 (тесты и код на них не ссылаются); новые ZIP/patch/APK/скриншоты не создавались, `.playwright-cli/` удалён.
3. **`PROPOSED` — Задачи, требующие изменений backend (`src/**`) в `ilyatestov/krug`**:
   - Серверная пагинация/курсор для поиска внутри чата (`GET /chats/:id/messages/search`).
   - Отмена и прогресс загрузки на уровне каждого файла в очереди композера.
   - `unread_mentions_count` (отдельный индикатор `@` в списке чатов) и `muted_until`.
   - Автоматизированный Playwright E2E-сценарий для мобильного `360×740` / `390×844` layout и загрузки медиа в CI.

### Команды и результаты проверок (этап 2)

- `npm test`: **212/212 pass** (62 suites, 0 fail).
- `node --import tsx --test tests/ux_ui_audit_fixes.test.ts`: **15/15 pass**.
- `playwright-cli` (`http://localhost:3000/ui`): `768×1024` (светлая тема, `metaClipped = false`, `actionsOverflow = 0`, `.md-link` без разрыва слова) и `360×740` (`docOverflow = 0`, `fmtScroll = 0`, `#scheduleBtn` виден целиком `309..353px`), `0` ошибок консоли.
- **Не проверялось в контейнере AI Studio**: Gradle/APK сборка, JUnit/Android instrumentation и тестирование на реальном устройстве/эмуляторе (нет JDK/Android SDK/`adb`).
- Результаты `npm run build` (`compile_applet`) и `npm run lint` (`lint_applet`) — выполнены сразу после записи этого журнала (см. итоговый ответ).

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
