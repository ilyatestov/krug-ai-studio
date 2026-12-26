async (page) => {
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.addInitScript(() => {
    window.WebSocket = class FakeWS {
      constructor() {
        this.readyState = 1;
        setTimeout(() => this.onopen?.(), 15);
      }
      send() {}
      close() { this.readyState = 3; }
    };
  });

  await page.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const json = (data, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });

    if (p === '/auth/session') {
      return json({
        authenticated: true,
        user: { id: 1, username: 'alice', display_name: 'Алиса Морозова', role: 'admin', theme: 'light' },
      });
    }
    if (p === '/auth/oauth/providers') return json({ providers: [] });
    if (p === '/auth/me') {
      return json({
        id: 1, username: 'alice', display_name: 'Алиса Морозова', role: 'admin',
        bio: 'Product & Engineering Lead', email: 'alice@krug.local',
        two_factor_enabled: false, notify_enabled: 1,
        privacy_online_visible: 1, privacy_show_email: 1,
      });
    }
    if (p === '/auth/sessions') {
      return json({
        sessions: [
          { id: 101, ip_address: '10.24.1.15' },
          { id: 98, ip_address: '192.168.1.44' },
        ],
      });
    }
    if (p === '/workspaces') {
      return json({
        workspaces: [
          { id: 1, name: 'Команда KRUG', color: '#3b82f6', my_role: 'owner' },
          { id: 2, name: 'Дизайн', color: '#0d9488', my_role: 'member' },
        ],
      });
    }
    if (p === '/chats/' || p === '/chats') {
      return json({
        items: [
          {
            chat: { id: 10, kind: 'group', title: 'Запуск v2.4', workspace_id: 1 },
            unread_count: 2,
            is_pinned: true,
            last_message: { body: 'Готовы скриншоты после Stage 3', created_at: 1735210000, sender_username: 'bob' },
          },
          {
            chat: { id: 11, kind: 'direct', title: 'Боб Соколов', workspace_id: 1 },
            unread_count: 0,
            last_message: { body: 'Отлично, проверю PR', created_at: 1735208000, sender_username: 'bob' },
          },
        ],
      });
    }
    if (p === '/chats/drafts') return json({ drafts: [] });
    if (p === '/calls/active') return json({ calls: [] });
    if (p === '/chats/10') {
      return json({
        id: 10, kind: 'group', title: 'Запуск v2.4', my_role: 'owner', e2ee_enabled: true,
        members: [
          { user_id: 1, username: 'alice', display_name: 'Алиса Морозова', online: true },
          { user_id: 2, username: 'bob', display_name: 'Боб Соколов', online: true },
        ],
        pinned_messages: [],
      });
    }
    if (p === '/chats/10/messages') {
      return json({
        items: [
          {
            id: 501, chat_id: 10, sender_id: 2, sender_username: 'bob', sender_display_name: 'Боб Соколов',
            body: 'Проверь, пожалуйста, отображение ссылок и форм после рефакторинга.',
            created_at: 1735209500, reactions: [], attachments: [],
          },
          {
            id: 502, chat_id: 10, sender_id: 1, sender_username: 'alice', sender_display_name: 'Алиса Морозова',
            body: 'Всё обновили: подписи полей, сетки, чекбоксы AI и E2EE.',
            created_at: 1735210000, reactions: [], attachments: [],
          },
        ],
        has_more: false,
      });
    }
    if (p === '/workspaces/1/media' || p === '/chats/10/media') {
      return json({
        counts: { media: 0, files: 1, voice: 0, links: 1 },
        items: [
          {
            kind: 'files', chat_id: 10, chat_title: 'Запуск v2.4', message_id: 501,
            created_at: 1735209500, sender_username: 'bob',
            file: { id: 9, filename: 'release-checklist.pdf', size_bytes: 245760, mime_type: 'application/pdf' },
          },
          {
            kind: 'links', chat_id: 10, chat_title: 'Запуск v2.4', message_id: 502,
            created_at: 1735210000, sender_username: 'alice',
            url: 'https://github.com/ilyatestov/krug/blob/main/ARCHITECTURE.md',
            link_preview: { title: 'Архитектура корпоративного мессенджера KRUG' },
          },
        ],
      });
    }
    if (p === '/notifications') return json({ items: [], unread_count: 0 });
    if (p === '/ai/status') {
      return json({
        api_configured: true, is_admin: true, user_opt_in: true,
        supported_langs: [{ code: 'ru', label: 'Русский' }, { code: 'en', label: 'English' }],
        policy: {
          enabled: true, summaries_enabled: true, semantic_search_enabled: false,
          transcription_enabled: true, translation_enabled: true,
        },
      });
    }
    if (p === '/orgs') {
      return json({
        organizations: [
          { id: 1, name: 'ООО Круг Тех', slug: 'krug-tech', storage_quota_mb: 2048, retention_days: 365, workspace_count: 2, quota: { used_bytes: 54000000 } },
        ],
      });
    }
    if (p === '/bots') {
      return json({
        bots: [
          { id: 1, slug: 'deploy_bot', name: 'Deploy Bot', kind: 'webhook', is_active: true, installed: true, description: 'Уведомления о сборках и релизах CI/CD', permissions: ['send_message'], rate_limit_per_min: 30, commands: [{ usage: '/deploy' }] },
        ],
      });
    }
    if (p === '/e2ee/chats/10/keys') {
      return json({ e2ee_enabled: true, safety_fingerprint: '4815 1623 4289 7710 5512 9043 1184 6620' });
    }
    if (p === '/admin/stats') return json({ users_total: 42, users_online: 18, chats_total: 15, messages_total: 12480, files_total: 314 });
    if (p === '/admin/users') return json({ items: [{ id: 1, username: 'alice', display_name: 'Алиса Морозова', role: 'admin', online: true }] });
    if (p === '/metrics') return json({ cache: { hit_rate_percent: 94.2, hits: 1200, misses: 74 }, metrics: { counters: { requests_total: 5420 }, memory_mb: { heap_used: 48 } } });
    if (p === '/admin/audit') return json({ entries: [{ created_at: 1735210000, username: 'alice', action: 'policy.update', details: 'ai=enabled' }] });
    if (p === '/webhooks') return json({ webhooks: [] });
    if (p === '/admin/logs') return json({ logs: ['[INFO] server ready'] });
    if (p === '/admin/sessions') return json({ sessions: [] });
    if (p === '/admin/rbac') return json({ roles: [{ role: 'admin', label: 'Администратор', permissions: ['*'] }] });
    if (req.headers()['x-requested-with'] === 'XMLHttpRequest') {
      return json({ ok: true });
    }
    return route.continue();
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('http://localhost:3000/ui/', { waitUntil: 'networkidle' });
  await page.locator('.chat-item').first().click();
  await page.waitForTimeout(300);

  const desktopMeasurements = await page.evaluate(() => {
    const wsBar = document.querySelector('#workspaceBar');
    return {
      workspaceBarDisplay: wsBar ? getComputedStyle(wsBar).display : 'missing',
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };
  });
  await page.screenshot({ path: '.playwright-cli/01-desktop-shell-light.png' });

  // #railFilesBtn -> Workspace Media modal -> Links tab
  await page.click('#railFilesBtn');
  await page.waitForTimeout(250);
  await page.locator('#modalCard [role="tab"]', { hasText: 'Ссылки' }).click();
  await page.waitForTimeout(150);
  const filesModalTitle = await page.textContent('#modalTitle');
  await page.screenshot({ path: '.playwright-cli/02-desktop-files-modal-light.png' });
  await page.click('#modalCloseBtn');

  // Switch to dark theme and inspect AI Tools
  await page.click('#themeBtn');
  await page.waitForTimeout(150);
  await page.click('#adminBtn');
  await page.waitForTimeout(250);
  await page.locator('#modalCard button', { hasText: 'AI-функции' }).click();
  await page.waitForTimeout(250);
  const aiTitleText = await page.textContent('#modalTitle');
  await page.screenshot({ path: '.playwright-cli/03-desktop-ai-modal-dark.png' });
  await page.click('#modalCloseBtn');

  // Profile modal (dark)
  await page.click('#railSettingsBtn');
  await page.waitForTimeout(250);
  await page.screenshot({ path: '.playwright-cli/04-desktop-profile-modal-dark.png' });
  await page.click('#modalCloseBtn');

  // Switch back to light for Orgs modal
  await page.click('#themeBtn');
  await page.click('#adminBtn');
  await page.waitForTimeout(250);
  await page.locator('#modalCard button', { hasText: 'Организации' }).click();
  await page.waitForTimeout(250);
  await page.screenshot({ path: '.playwright-cli/05-desktop-org-modal-light.png' });
  await page.click('#modalCloseBtn');

  // Dark for Bots modal
  await page.click('#themeBtn');
  await page.click('#adminBtn');
  await page.waitForTimeout(250);
  await page.locator('#modalCard button', { hasText: 'Каталог ботов' }).click();
  await page.waitForTimeout(250);
  await page.screenshot({ path: '.playwright-cli/06-desktop-bot-modal-dark.png' });
  await page.click('#modalCloseBtn');

  // Mobile 390x844
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('#themeBtn'); // light
  await page.waitForTimeout(200);
  await page.click('#chatSettingsBtn');
  await page.waitForTimeout(250);
  await page.locator('#modalCard button', { hasText: 'Сквозное шифрование (E2EE)' }).click();
  await page.waitForTimeout(250);
  const mobileE2eeMetrics = await page.evaluate(() => ({
    overflowX: document.documentElement.scrollWidth > window.innerWidth,
    btnHeights: Array.from(document.querySelectorAll('#modalCard button')).map((b) => Math.round(b.getBoundingClientRect().height)),
  }));
  await page.screenshot({ path: '.playwright-cli/07-mobile-e2ee-modal-light.png' });
  await page.click('#modalCloseBtn');

  // Mobile Admin dark (5th KPI odd cell)
  await page.click('#themeBtn'); // dark
  await page.click('#adminBtn');
  await page.waitForTimeout(250);
  const mobileAdminKpi = await page.evaluate(() => {
    const cells = Array.from(document.querySelectorAll('.admin-kpi-cell'));
    return cells.map((c) => ({
      label: c.querySelector('.admin-kpi-label')?.textContent,
      width: Math.round(c.getBoundingClientRect().width),
    }));
  });
  await page.screenshot({ path: '.playwright-cli/08-mobile-admin-modal-dark.png' });

  return JSON.stringify({
    desktopMeasurements,
    filesModalTitle,
    aiTitleText,
    mobileE2eeMetrics,
    mobileAdminKpi,
    consoleErrors,
    pageErrors,
  }, null, 2);
}
