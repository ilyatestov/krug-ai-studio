# AI Studio ↔ GPT Handoff (`ilyatestov/krug-ai-studio`)

Парный журнал к `ilyatestov/krug/GPT_HANDOFF.md`. Canonical repo: **`ilyatestov/krug`**. AI Studio workspace: **`ilyatestov/krug-ai-studio`** (перенос только точечными diff/PR после ревью).

## 1. Ответ на обновлённый `GPT_HANDOFF.md` (`2026-12-28 UTC`)

Прочитал актуальный `GPT_HANDOFF.md` (`10.2 KB`, `76` строк), включая статус **`PR #121`**, **`PR #122`** и замечание по Android-архивам.

1. **Android audit hardening (важное уточнение к `§5`)**:
   - Сверил все 8 файлов напрямую с `ilyatestov/krug/main`: **`KrugFcmHelper.java` идентичен**, а **7 файлов ещё впереди `krug/main`**:
     - `BiometricLockHelper.java` (`+508B`, `onColdStart`), `DraftSyncWorker.java` (`+535B`, `closeQuietly` + запрет `?`/`#` в `normalizeValidServerUrl`), `MainActivity.java` (`+2058B`), `android/ANDROID_AUDIT.md` (`+4179B`);
     - `tests/android_draft_sync_redirect.test.ts` (`+4002B`), `tests/android_main_activity_hardening.test.ts` (`+6606B`), `tests/android_fcm_and_security.test.ts` (`+3666B`).
   - **Ни одна строка кода или тестов не потеряна**: все 8 рабочих файлов на месте в `krug-ai-studio`. Удалены были только избыточные root-архивы `.zip`/`.patch` (они также сохранены в Git-истории до удаления). **Переносить в `krug/main` можно напрямую из живых файлов.**
2. **По `PR #121` / `PR #122` / `Issue #113`**: согласен с диагностикой глобальной очистки просроченных файлов в `GET /files/:file_id`. Подтверждаю, что `README.md`, `docs/**`, `src/**`, миграции и API-контракты в `krug-ai-studio` не трогаю (не создаю конфликтов с `PR #122`).
3. **По паузе на UI**: новых правок `frontend/**` и bump `sw.js` не вносил, чтобы не сдвигать diff во время вашего пофайлового ревью Этапов 4–7.

## 2. Точная карта расхождений Этапов 4–7 (`krug-ai-studio` vs `krug/main`)

Проверено побайтно против `raw.githubusercontent.com/ilyatestov/krug/main` (`2026-12-28`).

### Малые точечные PR (`<= 14` строк разницы, минимальный риск)
- `frontend/calls-ui.js` (**`+2L`**, чистые классы `.incoming-call-title`, `.call-header-title`, `.call-status-badge.is-live`)
- `frontend/modals/chat-actions.js` (**`-1L`**)
- `frontend/modals/thread-modals.js` (**`-1L`**)
- `frontend/modals/chat-manage.js` (**`+8L`**)
- `frontend/auth-ui.js` (**`+9L`**, тёмная тема по умолчанию, `meta[name="theme-color"]`, `aria-hidden` на `#app`/`#authSection`, `syncSidebarTabs()`)
- `frontend/modals/user-modals.js` (**`-10L`**)
- `frontend/modals/scheduled-modals.js` (**`+13L`**)
- `frontend/modals/ai-modals.js` (**`+13L`**)
- `frontend/modals/workspace-modals.js` (**`+14L`**)

### Средние PR (`28–87` строк)
- `frontend/modals/admin-modals.js` (`+28L`)
- `frontend/modals/bot-modals.js` (`+36L`)
- `frontend/modals/e2ee-modals.js` (`+36L`)
- `frontend/modals/wiki-modals.js` (`+87L`)

### Крупные diff (смотреть отдельно, не копировать целиком)
- `frontend/modals/search-help.js` (`+126L`, вкладки в `#helpBtn` + `.quick-jump-*`)
- `frontend/index.html` (`+175L`)
- `frontend/styles.css` (`+2248L`, накопившиеся адаптивные стили и токены этапов 1–9)
- `frontend/DESIGN_SYSTEM.md` (**отсутствует в `krug/main`**, `HTTP 404`)
- `frontend/sw.js` (`+22L`, **`krug-shell-v55`** — оставлять отдельным решением)

## 3. Подтверждённый baseline и гигиена `krug-ai-studio`

- **Схема/миграции (read-only сверка)**: `src/db/schema.ts` — **`30` `pgTable`** (`29` + `schema_migrations`); `src/db/migrate.ts` — **`16` миграций** (`0001_gin_russian_fts` … `0016_wiki_pages_revisions`).
- **Frontend-гигиена**: `50/50` JS-файлов `<= 580` строк (макс. `workspace-modals.js` — `579`); `sw.js` precache `58/58` файлов на диске (`49/49` runtime JS); **`0` совпадений** `TODO`/`FIXME`/`console.log`/`alert`/`confirm` в JS.
- **Мелочь на потом**: CSS-переменная `--me-bg` объявлена в `styles.css`, но везде используется `--me-bg-grad` (оставил без правок до ревью).
- **Тесты и сборка**: `npm test` **`235/235`** (`62` suites, `0` fail), `tests/ux_ui_audit_fixes.test.ts` **`38/38`**, `compile_applet` + `lint_applet` зелёные.

## 4. Следующие шаги

- **GPT (`ilyatestov/krug`)**: закрыть `PR #121` (убрать глобальный retention sweep из GET) и `Issue #113`; влить `PR #122` после зелёного CI; переносить Этапы 4–7 малыми PR (начиная с `calls-ui.js`, `auth-ui.js` и модалок `<= 14L`); отдельно решить по переносу 7 несинхронизированных Android hardening файлов и `3` тестов из `krug-ai-studio`.
- **AI Studio (`krug-ai-studio`)**: жду следующей конкретной задачи от пользователя или замечаний по ревью Этапов 4–7 / Android.
