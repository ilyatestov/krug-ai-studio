export async function openNotificationsModal({
  loadNotifications,
  api,
  formatTime,
  openModal,
  closeModal,
  showToast,
  onJumpToMessage,
}) {
  let items;
  try {
    items = await loadNotifications();
  } catch (err) {
    showToast(err?.message || 'Не удалось загрузить уведомления');
    return;
  }
  const typeLabel = (t) => (t === 'mention' ? 'Упоминание' : t === 'reply' ? 'Ответ' : 'Событие');

  openModal('Уведомления', (body, onCleanup) => {
    let closed = false;
    if (typeof onCleanup === 'function') onCleanup(() => { closed = true; });
    const view = document.createElement('div');
    view.className = 'notif-modal-view';

    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'card-item muted-text';
      empty.textContent = 'Нет уведомлений';
      view.appendChild(empty);
      body.appendChild(view);
      return;
    }

    const unreadCount = items.filter((n) => !n.is_read).length;
    const head = document.createElement('div');
    head.className = 'notif-modal-head';
    const summary = document.createElement('span');
    summary.className = 'muted-text tabular-nums';
    summary.textContent =
      unreadCount > 0 ? `Новых: ${unreadCount} · всего: ${items.length}` : `Всего: ${items.length} · все прочитаны`;
    head.appendChild(summary);

    if (unreadCount > 0) {
      const markBtn = document.createElement('button');
      markBtn.type = 'button';
      markBtn.className = 'sm';
      markBtn.textContent = 'Прочитать все';
      markBtn.addEventListener('click', async () => {
        markBtn.disabled = true;
        try {
          await api('/users/me/notifications/read', { method: 'POST' });
          await loadNotifications().catch(() => {});
          if (!closed) closeModal();
        } catch (err) {
          if (closed) return;
          markBtn.disabled = false;
          showToast(err?.message || 'Не удалось обновить уведомления');
        }
      });
      head.appendChild(markBtn);
    }

    const list = document.createElement('div');
    list.className = 'notif-list';

    for (const n of items) {
      const row = document.createElement('div');
      row.className = `card-item notif-item${n.is_read ? '' : ' is-unread'}`;

      const top = document.createElement('div');
      top.className = 'notif-item-meta tabular-nums';
      const ts = n.created_at && typeof formatTime === 'function' ? ` · ${formatTime(n.created_at)}` : '';
      top.textContent = `${n.is_read ? '' : 'Новое · '}${typeLabel(n.type)}${ts}`;

      const text = document.createElement('div');
      text.className = 'notif-item-text';
      text.textContent = n.text;

      row.append(top, text);

      if (n.chat_id && n.message_id && typeof onJumpToMessage === 'function') {
        const goBtn = document.createElement('button');
        goBtn.type = 'button';
        goBtn.className = 'secondary sm notif-jump-btn';
        goBtn.textContent = 'Перейти к сообщению';
        goBtn.addEventListener('click', async () => {
          goBtn.disabled = true;
          if (!n.is_read) {
            await api('/users/me/notifications/read', {
              method: 'POST',
              body: JSON.stringify([n.id]),
            }).catch(() => {});
            await loadNotifications().catch(() => {});
          }
          if (closed) return;
          closeModal();
          await onJumpToMessage(n.chat_id, n.message_id);
        });
        row.appendChild(goBtn);
      }

      list.appendChild(row);
    }

    view.append(head, list);
    body.appendChild(view);
  });
}
