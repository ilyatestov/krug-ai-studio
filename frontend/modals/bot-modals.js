import { wireInlineConfirm } from '../ui.js';

function mkBotField(id, labelText, placeholder) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-field';
  const lbl = document.createElement('label');
  lbl.className = 'modal-field-label';
  lbl.htmlFor = id;
  lbl.textContent = labelText;
  const inp = document.createElement('input');
  inp.id = id;
  inp.placeholder = placeholder;
  inp.setAttribute('aria-label', labelText);
  wrap.append(lbl, inp);
  return { wrap, inp };
}

export async function openWebhookDeliveriesModal({ api, formatTime, openModal, showToast }) {
  let statusFilter = 'all';
  openModal('Журнал доставок вебхуков', (body, onCleanup) => {
    let closed = false;
    let requestSeq = 0;
    if (typeof onCleanup === 'function') onCleanup(() => { closed = true; requestSeq += 1; });

    const stack = document.createElement('div');
    stack.className = 'stack';
    const filterRow = document.createElement('div');
    filterRow.className = 'row modal-actions-wrap';
    const listWrap = document.createElement('div');
    listWrap.className = 'stack';

    const renderList = async () => {
      if (closed) return;
      const seq = ++requestSeq;
      listWrap.innerHTML = '';
      const loading = document.createElement('div');
      loading.className = 'card-item muted-text';
      loading.textContent = 'Загрузка журнала доставок…';
      listWrap.appendChild(loading);
      try {
        const data = await api(`/webhooks/deliveries?status=${encodeURIComponent(statusFilter)}&limit=50`);
        if (closed || seq !== requestSeq) return;
        const items = data.deliveries || [];
        listWrap.innerHTML = '';
        if (items.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'card-item muted-text';
          empty.textContent = 'Записей доставки пока нет.';
          listWrap.appendChild(empty);
          return;
        }
        for (const d of items) {
          const row = document.createElement('div');
          row.className = 'card-item row webhook-delivery-row';
          const info = document.createElement('div');
          info.className = 'webhook-delivery-info';
          const title = document.createElement('div');
          const badge = d.ok ? 'OK' : `Ошибка${d.status_code ? ` ${d.status_code}` : ''}`;
          title.textContent = `[${badge}] ${d.event} · #${d.webhook_id}${d.retried_from ? ` (повтор #${d.retried_from})` : ''}`;
          const meta = document.createElement('div');
          meta.className = 'webhook-delivery-meta tabular-nums';
          meta.textContent = `${formatTime(d.created_at)}${d.webhook_url ? ` · ${d.webhook_url}` : ''}${d.error ? ` · ${d.error}` : ''}`;
          info.append(title, meta);
          row.appendChild(info);

          if (!d.ok && d.can_retry) {
            const retryBtn = document.createElement('button');
            retryBtn.type = 'button';
            retryBtn.className = 'secondary sm';
            retryBtn.textContent = 'Повторить';
            retryBtn.addEventListener('click', async () => {
              retryBtn.disabled = true;
              try {
                const res = await api(`/webhooks/${d.webhook_id}/deliveries/${d.id}/retry`, { method: 'POST' });
                if (closed) return;
                showToast(res.delivery?.ok ? 'Доставка повторена успешно' : `Повтор не удался: ${res.delivery?.error || 'ошибка'}`);
                await renderList();
              } catch (err) {
                if (closed) return;
                showToast(err?.message || 'Не удалось повторить доставку');
                retryBtn.disabled = false;
              }
            });
            row.appendChild(retryBtn);
          }
          listWrap.appendChild(row);
        }
      } catch (err) {
        if (closed || seq !== requestSeq) return;
        listWrap.innerHTML = '';
        const errCard = document.createElement('div');
        errCard.className = 'card-item stack';
        const errText = document.createElement('div');
        errText.className = 'muted-text';
        errText.textContent = err?.message || 'Не удалось загрузить журнал доставок';
        const retryLoadBtn = document.createElement('button');
        retryLoadBtn.type = 'button';
        retryLoadBtn.className = 'secondary sm';
        retryLoadBtn.textContent = 'Повторить';
        retryLoadBtn.addEventListener('click', () => void renderList());
        errCard.append(errText, retryLoadBtn);
        listWrap.appendChild(errCard);
        showToast(err?.message || 'Не удалось загрузить журнал доставок');
      }
    };

    filterRow.setAttribute('role', 'group');
    filterRow.setAttribute('aria-label', 'Фильтр доставок');
    for (const [val, label] of [['all', 'Все'], ['failed', 'Ошибки'], ['ok', 'Успешные']]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = val === statusFilter ? 'sm' : 'secondary sm';
      btn.setAttribute('aria-pressed', val === statusFilter ? 'true' : 'false');
      btn.textContent = label;
      btn.addEventListener('click', () => {
        statusFilter = val;
        for (const el of filterRow.querySelectorAll('button')) {
          el.className = el === btn ? 'sm' : 'secondary sm';
          el.setAttribute('aria-pressed', el === btn ? 'true' : 'false');
        }
        renderList();
      });
      filterRow.appendChild(btn);
    }

    stack.append(filterRow, listWrap);
    body.appendChild(stack);
    renderList();
  });
}

export async function openBotsCatalogModal({
  api,
  currentChatId,
  isAdmin,
  openModal,
  closeModal,
  showToast,
  onReopen,
}) {
  try {
    const query = currentChatId ? `?chat_id=${encodeURIComponent(currentChatId)}` : '';
    const data = await api(`/bots${query}`);
    const bots = data.bots || [];
    openModal('Каталог ботов и slash-команды', (body, onCleanup) => {
      let closed = false;
      if (typeof onCleanup === 'function') onCleanup(() => { closed = true; });
      const stack = document.createElement('div');
      stack.className = 'stack';

      if (bots.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'card-item muted-text';
        empty.textContent = 'В каталоге пока нет ботов.';
        stack.appendChild(empty);
      }

      for (const b of bots) {
        const card = document.createElement('div');
        card.className = 'card-item stack';
        const head = document.createElement('div');
        head.className = 'row row-between';
        const name = document.createElement('div');
        name.className = 'card-item-title';
        name.textContent = `${b.name} (@${b.slug})${b.is_active ? '' : ' [выкл]'}`;
        head.appendChild(name);

        const actions = document.createElement('div');
        actions.className = 'row modal-actions-wrap';
        if (currentChatId && b.kind !== 'builtin' && b.is_active) {
          const instBtn = document.createElement('button');
          instBtn.type = 'button';
          instBtn.className = b.installed ? 'secondary sm' : 'sm';
          if (b.installed) {
            wireInlineConfirm(instBtn, 'Удалить из чата', 'Точно удалить?', async () => {
              try {
                await api(`/bots/${b.id}/install/${currentChatId}`, { method: 'DELETE' });
                if (closed) return true;
                showToast(`Бот ${b.name} удалён из чата`);
                closeModal();
                if (onReopen) onReopen();
                return true;
              } catch (err) {
                if (closed) return false;
                showToast(err?.message || 'Не удалось обновить установку бота');
                return false;
              }
            });
          } else {
            instBtn.textContent = 'В чат';
            instBtn.addEventListener('click', async () => {
              instBtn.disabled = true;
              try {
                await api(`/bots/${b.id}/install`, { method: 'POST', body: JSON.stringify({ chat_id: currentChatId }) });
                if (closed) return;
                showToast(`Бот ${b.name} добавлен в чат`);
                closeModal();
                if (onReopen) onReopen();
              } catch (err) {
                if (closed) return;
                instBtn.disabled = false;
                showToast(err?.message || 'Не удалось обновить установку бота');
              }
            });
          }
          actions.appendChild(instBtn);
        }
        if (isAdmin) {
          const togBtn = document.createElement('button');
          togBtn.type = 'button';
          togBtn.className = 'secondary sm';
          togBtn.textContent = b.is_active ? 'Выкл' : 'Вкл';
          togBtn.addEventListener('click', async () => {
            togBtn.disabled = true;
            try {
              await api(`/bots/${b.id}/toggle`, { method: 'PUT', body: JSON.stringify({ is_active: !b.is_active }) });
              if (closed) return;
              closeModal();
              if (onReopen) onReopen();
            } catch (err) {
              if (closed) return;
              togBtn.disabled = false;
              showToast(err?.message || 'Не удалось переключить бота');
            }
          });
          actions.appendChild(togBtn);
        }
        head.appendChild(actions);

        const desc = document.createElement('div');
        desc.className = 'bot-card-desc';
        desc.textContent = b.description || 'Интеграционный бот';

        const meta = document.createElement('div');
        meta.className = 'muted-text bot-card-meta';
        const cmdText = (b.commands || []).map((c) => c.usage).join(', ') || 'нет команд';
        meta.textContent = `Права: ${(b.permissions || []).join(', ')} · Лимит: ${b.rate_limit_per_min}/мин · Команды: ${cmdText}`;

        card.append(head, desc, meta);
        stack.appendChild(card);
      }

      if (isAdmin) {
        const title = Object.assign(document.createElement('div'), {
          className: 'modal-section-heading',
          textContent: 'Добавить нового бота',
        });
        const { wrap: slugField, inp: slugInput } = mkBotField(
          'botSlugInput', 'Системное имя (slug)', 'slug (например, deploy_bot)'
        );
        const { wrap: nameField, inp: nameInput } = mkBotField(
          'botNameInput', 'Название бота', 'Название бота'
        );
        const { wrap: urlField, inp: urlInput } = mkBotField(
          'botWebhookInput', 'URL вебхука (необязательно)', 'https://example.com/bot'
        );
        const { wrap: cmdField, inp: cmdInput } = mkBotField(
          'botCommandsInput', 'Slash-команды (через запятую)', 'status,deploy'
        );
        const createBtn = document.createElement('button');
        createBtn.type = 'button';
        createBtn.className = 'sm';
        createBtn.textContent = '+ Создать бота';
        createBtn.addEventListener('click', async () => {
          const slug = slugInput.value.trim().toLowerCase();
          const name = nameInput.value.trim();
          if (!slug) {
            showToast('Укажите slug бота');
            slugInput.focus();
            return;
          }
          if (!name) {
            showToast('Укажите название бота');
            nameInput.focus();
            return;
          }
          const commands = cmdInput.value
            .split(',')
            .map((s) => s.trim().replace(/^\/+/, ''))
            .filter(Boolean)
            .map((c) => ({ name: c, description: `Команда /${c}`, usage: `/${c}` }));
          createBtn.disabled = true;
          try {
            const res = await api('/bots', {
              method: 'POST',
              body: JSON.stringify({
                slug,
                name,
                webhook_url: urlInput.value.trim() || undefined,
                permissions: ['send_message', 'read_chat_meta'],
                commands,
              }),
            });
            if (closed) return;
            closeModal();
            openModal('Токен бота создан', (tokBody) => {
              const tokStack = document.createElement('div');
              tokStack.className = 'stack';
              const warn = document.createElement('div');
              warn.textContent = 'Сохраните токен сейчас — он показывается только один раз.';
              const tokInput = document.createElement('input');
              tokInput.type = 'text';
              tokInput.readOnly = true;
              tokInput.value = res.api_token;
              tokInput.setAttribute('aria-label', 'API-токен бота');
              const copyBtn = document.createElement('button');
              copyBtn.type = 'button';
              copyBtn.className = 'secondary sm';
              copyBtn.textContent = 'Копировать токен';
              copyBtn.addEventListener('click', async () => {
                try {
                  await navigator.clipboard.writeText(res.api_token);
                  showToast('Токен скопирован');
                } catch {
                  tokInput.select();
                  showToast('Выделите и скопируйте токен вручную');
                }
              });
              const doneBtn = document.createElement('button');
              doneBtn.type = 'button';
              doneBtn.className = 'sm';
              doneBtn.textContent = 'Готово';
              doneBtn.addEventListener('click', () => {
                closeModal();
                if (onReopen) onReopen();
              });
              tokStack.append(warn, tokInput, copyBtn, doneBtn);
              tokBody.appendChild(tokStack);
            });
          } catch (err) {
            if (closed) return;
            createBtn.disabled = false;
            showToast(err?.message || 'Не удалось создать бота');
          }
        });
        stack.append(title, slugField, nameField, urlField, cmdField, createBtn);
      }

      body.appendChild(stack);
    });
  } catch (err) {
    showToast(err?.message || 'Не удалось загрузить каталог ботов');
  }
}
