// E2E spec for Playwright (`npx playwright test`)
// Placed outside tests/*.test.ts so `node --test` runs cleanly in environments without Playwright browsers.
import { test, expect } from '@playwright/test';

test.describe('Krug E2E Flows', () => {
  test('Register, create chat, send/edit message, upload file, toggle theme, offline queue', async ({ page }) => {
    const suffix = Date.now().toString(36);
    const username = `e2e_${suffix}`;

    await page.goto('/?lang=ru');
    await expect(page.locator('#auth')).toBeVisible();

    // Register & auto-login
    await page.fill('#u', username);
    await page.fill('#p', 'StrongPass123!');
    await page.click('#regBtn');
    await expect(page.locator('#app')).toBeVisible({ timeout: 10_000 });

    // Dark theme is default; toggle light -> dark via #themeBtn
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.click('#themeBtn');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.click('#themeBtn');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    // Create chat
    await page.click('#newChatBtn');
    await page.fill('#modalBody input[placeholder="Название чата"]', `E2E Чат ${suffix}`);
    await page.click('#modalBody button:has-text("Создать")');
    await expect(page.locator('#chatHeaderTitle')).toContainText(`E2E Чат ${suffix}`);

    // Send message
    await page.fill('#msgInput', 'Привет из E2E');
    await page.click('#composer button[type="submit"]');
    await expect(page.locator('#messages')).toContainText('Привет из E2E');

    // Edit message
    const firstMsg = page.locator('.msg', { hasText: 'Привет из E2E' }).first();
    await firstMsg.hover();
    await firstMsg.locator('button:has-text("✎")').click();
    await page.fill('#modalBody textarea', 'Привет (отредактировано)');
    await page.click('#modalBody button:has-text("Сохранить")');
    await expect(page.locator('#messages')).toContainText('Привет (отредактировано)');

    // File attachment (opens attachment caption modal)
    await page.setInputFiles('#fileInput', {
      name: 'note.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('hello attachment'),
    });
    await page.click('#modalBody button:has-text("Отправить")');
    await expect(page.locator('#messages')).toContainText('note.txt');

    // Offline queue simulation (KR-Q-03: queue persistence, drain, server id, reload & exact-once delivery)
    const offlineText = `Офлайн сообщение ${suffix}`;
    const offlinePosts: Array<{ status: number; id: number | null; body: string }> = [];
    const onOfflinePost = async (res: import('@playwright/test').Response) => {
      if (res.request().method() === 'POST' && /\/chats\/\d+\/messages$/.test(res.url())) {
        const postData = res.request().postData() || '';
        if (postData.includes(offlineText)) {
          let serverId: number | null = null;
          try {
            const json = await res.json();
            const candidate = json?.id ?? json?.message?.id;
            serverId = Number.isInteger(candidate) && candidate > 0 ? candidate : null;
          } catch {
            serverId = null;
          }
          offlinePosts.push({ status: res.status(), id: serverId, body: offlineText });
        }
      }
    };
    page.on('response', onOfflinePost);

    await page.context().setOffline(true);
    await page.fill('#msgInput', offlineText);
    await page.click('#composer button[type="submit"]');
    const queuedWhileOffline = await page.evaluate((text) => {
      const queues = Object.keys(localStorage)
        .filter((k) => k.startsWith('krug_offline_queue_'))
        .map((k) => JSON.parse(localStorage.getItem(k) || '[]'));
      return queues.flat().filter((item) => item?.payload?.body === text).length;
    }, offlineText);
    expect(queuedWhileOffline).toBe(1);
    await expect(page.locator('#offlineBanner')).toContainText('в очереди сообщений: 1');

    await page.context().setOffline(false);
    await expect(page.locator('#messages')).toContainText(offlineText, { timeout: 10_000 });
    await expect.poll(() => offlinePosts.length, { timeout: 10_000 }).toBe(1);
    expect(offlinePosts[0].status).toBe(200);
    expect(offlinePosts[0].id).not.toBeNull();

    // Queue drained cleanly and offline banner hidden
    const remainingQueued = await page.evaluate(() => {
      return Object.keys(localStorage)
        .filter((k) => k.startsWith('krug_offline_queue_'))
        .reduce((sum, k) => sum + JSON.parse(localStorage.getItem(k) || '[]').length, 0);
    });
    expect(remainingQueued).toBe(0);
    await expect(page.locator('#offlineBanner')).not.toBeVisible();
    await expect(page.locator('.msg-body', { hasText: offlineText })).toHaveCount(1);

    // Reload persistence & exact-once check
    await page.reload();
    await expect(page.locator('#app')).toBeVisible({ timeout: 10_000 });
    await page.locator('.chat-item', { hasText: `E2E Чат ${suffix}` }).first().click();
    await expect(page.locator('.msg-body', { hasText: offlineText })).toHaveCount(1, { timeout: 10_000 });
    page.off('response', onOfflinePost);

    // 2FA setup flow in Profile modal
    await page.click('#profileBtn');
    await page.click('#modalBody button:has-text("Настроить 2FA")');
    await expect(page.locator('#modalBody')).toContainText('Секрет TOTP:');
    await page.keyboard.press('Escape');

    // Keyboard shortcuts help modal (? / Escape)
    await page.locator('#chatHeaderTitle').click();
    await page.keyboard.press('?');
    await expect(page.locator('#modalTitle')).toContainText('Справка');
    await expect(page.locator('#modalBody')).toContainText('Alt + W / M / T');
    await page.keyboard.press('Escape');
    await expect(page.locator('#modalBackdrop')).not.toBeVisible();
  });

  test('Accessibility audit & responsive layout / visual regression guard', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');
    await expect(page.locator('#auth')).toBeVisible();

    // Every visible button on auth screen must have an accessible name
    const unnamedButtons = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('button'))
        .filter((btn) => {
          const style = window.getComputedStyle(btn);
          return style.display !== 'none' && style.visibility !== 'hidden' && btn.offsetParent !== null;
        })
        .filter((btn) => !(btn.textContent?.trim() || btn.getAttribute('aria-label')?.trim() || btn.getAttribute('title')?.trim()))
        .map((btn) => btn.id || btn.className);
    });
    expect(unnamedButtons).toEqual([]);

    // No horizontal overflow on desktop viewport
    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(desktopOverflow).toBe(false);

    // Optional baseline visual snapshot when KRUG_VISUAL_SNAPSHOTS=1
    if (process.env.KRUG_VISUAL_SNAPSHOTS === '1') {
      await expect(page).toHaveScreenshot('krug-auth-desktop.png', { fullPage: true, maxDiffPixelRatio: 0.02 });
    }

    // No horizontal overflow on mobile viewport
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(mobileOverflow).toBe(false);

    if (process.env.KRUG_VISUAL_SNAPSHOTS === '1') {
      await expect(page).toHaveScreenshot('krug-auth-mobile.png', { fullPage: true, maxDiffPixelRatio: 0.02 });
    }

    expect(consoleErrors).toEqual([]);
  });

  test('Mobile 390x844: auth hints, RU/EN toggle, Help tabs, search counter, upload cancel & overflow', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    const suffix = Date.now().toString(36);
    const username = `mob_${suffix}`;
    const hasOverflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?lang=ru');
    await expect(page.locator('#auth')).toBeVisible();
    await expect(page.locator('#u')).toHaveAttribute('placeholder', 'Например, alex_k');
    expect(await hasOverflow()).toBe(false);

    // Collapsible password rules panel + live check
    await page.click('#passRulesBtn');
    await expect(page.locator('#passRulesPanel')).toBeVisible();
    await page.fill('#p', 'StrongPass1!');
    await expect(page.locator('#pwRuleLen')).toHaveClass(/is-ok/);
    await page.click('#passRulesBtn');
    await expect(page.locator('#passRulesPanel')).not.toBeVisible();

    // Help modal opens on "О Круге" before login and switches tabs cleanly
    await page.click('#helpBtn');
    await expect(page.locator('#modalTitle')).toContainText('Справка');
    await expect(page.getByRole('tab', { name: 'О Круге' })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('tab', { name: 'Телефон' }).click();
    await expect(page.getByRole('tab', { name: 'Телефон' })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('tab', { name: 'Компьютер' }).click();
    await expect(page.getByRole('tab', { name: 'Компьютер' })).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Escape');

    // Language switcher RU -> EN -> RU updates button, html data-lang, and document title
    await page.click('#langBtn');
    await expect(page.locator('#langBtn')).toHaveAttribute('data-lang', 'en');
    await expect(page).toHaveTitle(/Krug/i);

    // Real MutationObserver dynamic update check while EN is active (per GPT_HANDOFF.md §6)
    const dynamicUpdated = await page.evaluate(async () => {
      const btn = document.getElementById('loginBtn');
      const u = document.getElementById('u');
      if (!btn || !u) return { ok: false, reason: 'missing nodes' };
      btn.textContent = 'Создать аккаунт';
      u.setAttribute('placeholder', 'Название чата');
      await new Promise((r) => setTimeout(r, 80));
      const enText = btn.textContent;
      const enPh = u.getAttribute('placeholder');
      return { ok: enText === 'Create account' && enPh === 'Chat title', enText, enPh };
    });
    expect(dynamicUpdated.ok).toBe(true);

    await page.click('#langBtn');
    await expect(page.locator('#langBtn')).toHaveAttribute('data-lang', 'ru');
    await expect(page).toHaveTitle(/Круг/i);
    // Restore original auth button text/placeholder before submitting signup
    await page.evaluate(() => {
      const btn = document.getElementById('loginBtn');
      const u = document.getElementById('u');
      if (btn) btn.textContent = 'Войти';
      if (u) u.setAttribute('placeholder', 'Например, alex_k');
    });

    // Narrow 360x740 light theme auth overflow guard
    await page.setViewportSize({ width: 360, height: 740 });
    await page.click('#themeBtn');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    expect(await hasOverflow()).toBe(false);
    await page.click('#themeBtn');
    await page.setViewportSize({ width: 390, height: 844 });

    // Authenticated mobile flow: create chat, send message, verify search count & upload cancel control
    await page.fill('#u', username);
    await page.fill('#p', 'StrongPass123!');
    await page.click('#regBtn');
    await expect(page.locator('#app')).toBeVisible({ timeout: 10_000 });
    expect(await hasOverflow()).toBe(false);

    // Real modal open/close/reopen lifecycle check before creating chat
    await page.click('#newChatBtn');
    await expect(page.locator('#modalBackdrop')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#modalBackdrop')).not.toBeVisible();
    await page.click('#newChatBtn');
    await page.fill('#modalBody input[placeholder="Название чата"]', `Mob ${suffix}`);
    await page.click('#modalBody button:has-text("Создать")');
    await expect(page.locator('#chatHeaderTitle')).toContainText(`Mob ${suffix}`);

    await page.fill('#msgInput', 'Мобильное сообщение');
    await page.click('#composer button[type="submit"]');
    await expect(page.locator('#messages')).toContainText('Мобильное сообщение');

    // Upload cancel button must exist inside #uploadProgressWrap
    await expect(page.locator('#uploadCancelBtn')).toBeAttached();

    // In-chat search counter displays match count and hides after clear
    await page.click('#searchToggleBtn');
    await page.fill('#msgSearchInput', 'Мобильное');
    await page.click('#msgSearchBtn');
    await expect(page.locator('#searchResultCount')).toContainText('Найдено: 1');
    await page.click('#msgSearchClearBtn');
    await expect(page.locator('#searchResultCount')).not.toBeVisible();

    expect(await hasOverflow()).toBe(false);
    expect(consoleErrors).toEqual([]);
  });
});

