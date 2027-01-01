import { setButtonIcon } from '../icons.js';
import { isAccessDeniedError, wireInlineConfirm } from '../ui.js';

export const WORKSPACE_COLORS = ['#2563eb', '#16a34a', '#7c3aed', '#d97706', '#dc2626', '#0891b2'];

function pluralizeRu(count, one, few, many) {
  const abs = Math.abs(Number(count) || 0);
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 19) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

export function formatWorkspaceCount(count, kind = 'chats') {
  const n = Math.max(0, Number(count) || 0);
  if (kind === 'members') {
    return `${n} ${pluralizeRu(n, 'участник', 'участника', 'участников')}`;
  }
  return `${n} ${pluralizeRu(n, 'чат', 'чата', 'чатов')}`;
}

export async function openWorkspacesModal({
  state, api, openModal, showToast, onSelectWorkspace, onWorkspacesChanged, onOpenWorkspaceMedia, onOpenWorkspaceWiki,
}) {
  let workspaces = [];
  let selectedDetail = null;
  let activeColor = WORKSPACE_COLORS[0];

  const loadList = async () => {
    const data = await api('/workspaces');
    workspaces = Array.isArray(data?.workspaces) ? data.workspaces : [];
    state.workspaces = workspaces;
    if (state.activeWorkspaceId && !workspaces.some((w) => w.id === state.activeWorkspaceId)) {
      state.activeWorkspaceId = null;
    }
    if (typeof onWorkspacesChanged === 'function') onWorkspacesChanged();
  };

  try {
    await loadList();
  } catch (err) {
    showToast(err?.message || 'Не удалось загрузить рабочие пространства');
    return;
  }

  openModal('Рабочие пространства', (body, onCleanup) => {
    const root = document.createElement('div');
    root.className = 'ws-modal-view';
    let closed = false;
    let detailSeq = 0;
    let refreshSeq = 0;

    const renderListView = () => {
      if (closed) return;
      detailSeq += 1;
      root.innerHTML = '';

      const allRow = document.createElement('button');
      allRow.type = 'button';
      allRow.className = `card-item ws-row-btn${!state.activeWorkspaceId ? ' active' : ''}`;
      allRow.textContent = 'Все чаты (без фильтра пространства)';
      allRow.addEventListener('click', () => {
        if (typeof onSelectWorkspace === 'function') onSelectWorkspace(null);
        renderListView();
      });
      root.appendChild(allRow);

      const listWrap = document.createElement('div');
      listWrap.id = 'wsModalList';
      listWrap.className = 'ws-modal-list';

      if (workspaces.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'muted-text ws-empty-hint';
        empty.textContent = 'У вас пока нет рабочих пространств. Создайте первое или присоединитесь по коду.';
        listWrap.appendChild(empty);
      } else {
        for (const ws of workspaces) {
          const card = document.createElement('div');
          card.className = `card-item ws-card${state.activeWorkspaceId === ws.id ? ' active' : ''}`;
          card.dataset.workspaceId = String(ws.id);

          const infoBtn = document.createElement('button');
          infoBtn.type = 'button';
          infoBtn.className = 'ws-card-main';
          const dot = document.createElement('span');
          dot.className = 'ws-color-dot';
          dot.style.backgroundColor = ws.color || WORKSPACE_COLORS[0];

          const textWrap = document.createElement('span');
          textWrap.className = 'ws-card-text';
          const nameEl = document.createElement('span');
          nameEl.className = 'ws-card-name';
          nameEl.textContent = ws.name;
          const metaEl = document.createElement('span');
          metaEl.className = 'muted-text tabular-nums ws-card-meta';
          metaEl.textContent = `${formatWorkspaceCount(ws.chat_count, 'chats')} · ${formatWorkspaceCount(ws.member_count, 'members')}`;
          textWrap.append(nameEl, metaEl);
          infoBtn.append(dot, textWrap);
          infoBtn.addEventListener('click', () => {
            if (typeof onSelectWorkspace === 'function') onSelectWorkspace(ws.id);
            renderListView();
          });

          const manageBtn = document.createElement('button');
          manageBtn.type = 'button';
          manageBtn.className = 'secondary sm ws-card-manage-btn';
          manageBtn.textContent = 'Открыть';
          manageBtn.addEventListener('click', async () => {
            if (manageBtn.disabled || closed) return;
            manageBtn.disabled = true;
            const reqSeq = ++detailSeq;
            try {
              const res = await api(`/workspaces/${ws.id}`);
              if (closed || reqSeq !== detailSeq) return;
              selectedDetail = res?.workspace || null;
              if (selectedDetail) renderDetailView();
              else manageBtn.disabled = false;
            } catch (err) {
              if (closed || reqSeq !== detailSeq) return;
              showToast(err?.message || 'Не удалось открыть пространство');
              if (isAccessDeniedError(err)) {
                await loadList().catch(() => {});
                if (!closed && reqSeq === detailSeq && root.isConnected) renderListView();
              } else manageBtn.disabled = false;
            }
          });

          card.append(infoBtn, manageBtn);
          listWrap.appendChild(card);
        }
      }
      root.appendChild(listWrap);

      const createForm = document.createElement('form');
      createForm.id = 'wsCreateForm';
      createForm.className = 'ws-section-form';
      const createTitle = document.createElement('b');
      createTitle.textContent = 'Создать пространство';
      const nameInput = document.createElement('input');
      nameInput.id = 'wsNameInput';
      nameInput.maxLength = 80;
      nameInput.placeholder = 'Название (например, Разработка)';
      nameInput.setAttribute('aria-label', 'Название рабочего пространства');
      const descInput = document.createElement('input');
      descInput.id = 'wsDescInput';
      descInput.maxLength = 280;
      descInput.placeholder = 'Описание (необязательно)';
      descInput.setAttribute('aria-label', 'Описание рабочего пространства');

      const colorsRow = document.createElement('div');
      colorsRow.className = 'ws-colors-row';
      const colorBtns = WORKSPACE_COLORS.map((hex) => {
        const cb = document.createElement('button');
        cb.type = 'button';
        cb.className = `ws-color-pick${hex === activeColor ? ' active' : ''}`;
        cb.style.backgroundColor = hex;
        cb.setAttribute('aria-label', `Цвет ${hex}`);
        cb.setAttribute('aria-pressed', hex === activeColor ? 'true' : 'false');
        cb.addEventListener('click', () => {
          activeColor = hex;
          colorBtns.forEach((b) => {
            const isActive = b === cb;
            b.classList.toggle('active', isActive);
            b.setAttribute('aria-pressed', isActive ? 'true' : 'false');
          });
        });
        colorsRow.appendChild(cb);
        return cb;
      });

      const createBtn = document.createElement('button');
      createBtn.id = 'wsCreateSubmitBtn';
      createBtn.type = 'submit';
      createBtn.textContent = 'Создать';
      createForm.append(createTitle, nameInput, descInput, colorsRow, createBtn);
      createForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (createBtn.disabled) return;
        const name = nameInput.value.trim();
        if (!name) { showToast('Введите название пространства'); nameInput.focus(); return; }
        createBtn.disabled = true;
        const seq = detailSeq;
        try {
          const res = await api('/workspaces', { method: 'POST', body: JSON.stringify({ name, description: descInput.value.trim() || null, color: activeColor }) });
          if (closed || seq !== detailSeq) return;
          await loadList();
          if (closed || seq !== detailSeq) return;
          if (res?.workspace?.id && typeof onSelectWorkspace === 'function') onSelectWorkspace(res.workspace.id);
          showToast('Рабочее пространство создано');
          renderListView();
        } catch (err) {
          if (closed || seq !== detailSeq) return;
          showToast(err?.message || 'Ошибка создания пространства');
        } finally {
          if (!closed && seq === detailSeq) createBtn.disabled = false;
        }
      });
      root.appendChild(createForm);

      const joinForm = document.createElement('form');
      joinForm.id = 'wsJoinForm';
      joinForm.className = 'ws-join-form';
      const codeInput = document.createElement('input');
      codeInput.id = 'wsInviteCodeInput';
      codeInput.placeholder = 'Код приглашения…';
      codeInput.setAttribute('aria-label', 'Код приглашения в пространство');
      const joinBtn = document.createElement('button');
      joinBtn.id = 'wsJoinSubmitBtn';
      joinBtn.type = 'submit';
      joinBtn.className = 'secondary';
      joinBtn.textContent = 'Присоединиться';
      joinForm.append(codeInput, joinBtn);
      joinForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (joinBtn.disabled) return;
        const code = codeInput.value.trim();
        if (!code) { showToast('Введите код приглашения'); codeInput.focus(); return; }
        joinBtn.disabled = true;
        const seq = detailSeq;
        try {
          const res = await api('/workspaces/join', { method: 'POST', body: JSON.stringify({ invite_code: code }) });
          if (closed || seq !== detailSeq) return;
          await loadList();
          if (closed || seq !== detailSeq) return;
          if (res?.workspace?.id && typeof onSelectWorkspace === 'function') onSelectWorkspace(res.workspace.id);
          showToast('Вы присоединились к пространству');
          renderListView();
        } catch (err) {
          if (closed || seq !== detailSeq) return;
          showToast(err?.message || 'Неверный код приглашения');
        } finally {
          if (!closed && seq === detailSeq) joinBtn.disabled = false;
        }
      });
      root.appendChild(joinForm);
    };

    const renderDetailView = () => {
      if (!selectedDetail) { renderListView(); return; }
      const ws = selectedDetail;
      const seq = detailSeq;
      const canManage = ws.my_role === 'owner' || ws.my_role === 'admin' || state.currentUser?.role === 'admin';
      const isOwner = ws.my_role === 'owner' || state.currentUser?.role === 'admin';
      root.innerHTML = '';

      const topBar = document.createElement('div');
      topBar.className = 'ws-detail-top';
      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'secondary sm';
      setButtonIcon(backBtn, 'chevronLeft', 'Назад', 14);
      backBtn.addEventListener('click', () => {
        selectedDetail = null;
        renderListView();
      });
      const filterBtn = document.createElement('button');
      filterBtn.type = 'button';
      filterBtn.className = 'sm';
      filterBtn.textContent = state.activeWorkspaceId === ws.id ? 'Активно' : 'Показать чаты';
      filterBtn.addEventListener('click', () => {
        if (typeof onSelectWorkspace === 'function') onSelectWorkspace(ws.id);
        renderDetailView();
      });
      const mediaBtn = document.createElement('button');
      mediaBtn.type = 'button';
      mediaBtn.className = 'secondary sm';
      mediaBtn.textContent = 'Материалы';
      mediaBtn.addEventListener('click', () => {
        if (typeof onOpenWorkspaceMedia === 'function') {
          onOpenWorkspaceMedia(ws.id, ws.name);
        }
      });
      const wikiBtn = document.createElement('button');
      wikiBtn.type = 'button';
      wikiBtn.className = 'secondary sm';
      wikiBtn.textContent = 'Wiki';
      wikiBtn.addEventListener('click', () => {
        if (typeof onOpenWorkspaceWiki === 'function') {
          onOpenWorkspaceWiki(ws.id, ws.name);
        }
      });
      topBar.append(backBtn, wikiBtn, mediaBtn, filterBtn);
      root.appendChild(topBar);

      const headerCard = document.createElement('div');
      headerCard.className = 'card-item ws-detail-header';
      const dot = document.createElement('span');
      dot.className = 'ws-color-dot';
      dot.style.backgroundColor = ws.color || WORKSPACE_COLORS[0];
      const titleBox = document.createElement('div');
      const hTitle = document.createElement('b');
      hTitle.textContent = ws.name;
      titleBox.appendChild(hTitle);
      if (ws.description) {
        const hDesc = document.createElement('div');
        hDesc.className = 'muted-text';
        hDesc.textContent = ws.description;
        titleBox.appendChild(hDesc);
      }
      headerCard.append(dot, titleBox);
      root.appendChild(headerCard);

      if (canManage && ws.invite_code) {
        const inviteRow = document.createElement('div');
        inviteRow.className = 'card-item ws-invite-row';
        const codeLabel = document.createElement('span');
        codeLabel.className = 'muted-text ws-invite-code';
        codeLabel.textContent = `Код: ${ws.invite_code}`;
        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'secondary sm';
        copyBtn.textContent = 'Копировать';
        copyBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(ws.invite_code);
            showToast('Код приглашения скопирован');
          } catch {
            showToast(ws.invite_code);
          }
        });
        inviteRow.append(codeLabel, copyBtn);
        root.appendChild(inviteRow);
      }

      const chatsSection = document.createElement('div');
      chatsSection.className = 'ws-section';
      const chatsHead = document.createElement('b');
      chatsHead.textContent = `Чаты (${ws.chats.length})`;
      chatsSection.appendChild(chatsHead);

      const linkedIds = new Set(ws.chats.map((c) => c.chat_id));
      const availableChats = (state.chats || []).filter((item) => item?.chat && !linkedIds.has(item.chat.id));
      if (availableChats.length > 0) {
        const addChatRow = document.createElement('div');
        addChatRow.className = 'ws-inline-form';
        const chatSel = document.createElement('select');
        chatSel.id = 'wsAddChatSelect';
        chatSel.setAttribute('aria-label', 'Выбрать чат для добавления');
        for (const item of availableChats) {
          const opt = document.createElement('option');
          opt.value = String(item.chat.id);
          opt.textContent = item.chat.title || `Чат #${item.chat.id}`;
          chatSel.appendChild(opt);
        }
        const addChatBtn = document.createElement('button');
        addChatBtn.type = 'button';
        addChatBtn.className = 'secondary sm';
        addChatBtn.textContent = '+ Чат';
        addChatBtn.addEventListener('click', async () => {
          if (addChatBtn.disabled) return;
          addChatBtn.disabled = true;
          try {
            const res = await api(`/workspaces/${ws.id}/chats`, { method: 'POST', body: JSON.stringify({ chat_id: Number(chatSel.value) }) });
            if (closed || seq !== detailSeq) return;
            selectedDetail = res?.workspace || selectedDetail;
            await loadList();
            if (closed || seq !== detailSeq) return;
            renderDetailView();
          } catch (err) {
            if (closed || seq !== detailSeq) return;
            showToast(err?.message || 'Не удалось добавить чат');
            addChatBtn.disabled = false;
          }
        });
        addChatRow.append(chatSel, addChatBtn);
        chatsSection.appendChild(addChatRow);
      }

      if (ws.chats.length === 0) {
        const emptyChats = document.createElement('div');
        emptyChats.className = 'card-item muted-text';
        emptyChats.textContent = 'К этому пространству пока не привязаны чаты.';
        chatsSection.appendChild(emptyChats);
      }

      for (const ch of ws.chats) {
        const row = document.createElement('div');
        row.className = 'card-item ws-sub-row';
        const label = document.createElement('span');
        label.textContent = ch.title;
        row.appendChild(label);
        if (canManage) {
          const rmBtn = document.createElement('button');
          rmBtn.type = 'button';
          rmBtn.className = 'secondary sm';
          rmBtn.textContent = 'Убрать';
          rmBtn.addEventListener('click', async () => {
            if (rmBtn.disabled) return;
            rmBtn.disabled = true;
            try {
              const res = await api(`/workspaces/${ws.id}/chats/${ch.chat_id}`, { method: 'DELETE' });
              if (closed || seq !== detailSeq) return;
              selectedDetail = res?.workspace || selectedDetail;
              await loadList();
              if (closed || seq !== detailSeq) return;
              renderDetailView();
            } catch (err) {
              if (closed || seq !== detailSeq) return;
              showToast(err?.message || 'Ошибка');
              rmBtn.disabled = false;
            }
          });
          row.appendChild(rmBtn);
        }
        chatsSection.appendChild(row);
      }
      root.appendChild(chatsSection);

      const memSection = document.createElement('div');
      memSection.className = 'ws-section';
      const memHead = document.createElement('b');
      memHead.textContent = `Участники (${ws.members.length})`;
      memSection.appendChild(memHead);

      if (canManage) {
        const addMemForm = document.createElement('form');
        addMemForm.className = 'ws-inline-form';
        const uInput = document.createElement('input');
        uInput.placeholder = '@username';
        uInput.setAttribute('aria-label', 'Имя пользователя для добавления');
        const addMemBtn = document.createElement('button');
        addMemBtn.type = 'submit';
        addMemBtn.className = 'secondary sm';
        addMemBtn.textContent = 'Добавить';
        addMemForm.append(uInput, addMemBtn);
        addMemForm.addEventListener('submit', async (e) => {
          e.preventDefault();
          if (addMemBtn.disabled) return;
          const uname = uInput.value.trim();
          if (!uname) { showToast('Введите логин участника'); uInput.focus(); return; }
          addMemBtn.disabled = true;
          try {
            const res = await api(`/workspaces/${ws.id}/members`, { method: 'POST', body: JSON.stringify({ username: uname }) });
            if (closed || seq !== detailSeq) return;
            selectedDetail = res?.workspace || selectedDetail;
            await loadList();
            if (closed || seq !== detailSeq) return;
            renderDetailView();
          } catch (err) {
            if (closed || seq !== detailSeq) return;
            showToast(err?.message || 'Не удалось добавить участника');
            addMemBtn.disabled = false;
          }
        });
        memSection.appendChild(addMemForm);
      }

      for (const m of ws.members) {
        const row = document.createElement('div');
        row.className = 'card-item ws-sub-row';
        const label = document.createElement('span');
        label.textContent = `${m.display_name || m.username} (${m.role === 'owner' ? 'владелец' : m.role === 'admin' ? 'админ' : 'участник'})`;
        row.appendChild(label);
        const canRemove = m.role !== 'owner' && (canManage || (state.currentUser && Number(m.user_id) === Number(state.currentUser.id)));
        if (canRemove) {
          const isSelf = Number(m.user_id) === Number(state.currentUser?.id);
          const defaultLabel = isSelf ? 'Выйти' : 'Удалить';
          const rmBtn = document.createElement('button');
          rmBtn.type = 'button';
          rmBtn.className = 'secondary sm';
          wireInlineConfirm(rmBtn, defaultLabel, isSelf ? 'Точно выйти?' : 'Точно удалить?', async () => {
            try {
              await api(`/workspaces/${ws.id}/members/${m.user_id}`, { method: 'DELETE' });
              if (closed || seq !== detailSeq) return true;
              await loadList();
              if (closed || seq !== detailSeq) return true;
              if (isSelf) {
                selectedDetail = null;
                renderListView();
              } else {
                const fresh = await api(`/workspaces/${ws.id}`);
                if (closed || seq !== detailSeq) return true;
                selectedDetail = fresh?.workspace || null;
                renderDetailView();
              }
              return true;
            } catch (err) {
              if (closed || seq !== detailSeq) return false;
              showToast(err?.message || 'Ошибка');
              return false;
            }
          }, { onReset: (btn) => { btn.className = 'secondary sm'; btn.textContent = defaultLabel; } });
          rmBtn.addEventListener('click', () => {
            if (rmBtn.dataset.confirming === '1') rmBtn.className = 'danger sm';
          });
          row.appendChild(rmBtn);
        }
        memSection.appendChild(row);
      }
      root.appendChild(memSection);

      if (isOwner) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'danger sm ws-delete-btn';
        wireInlineConfirm(delBtn, 'Удалить пространство', 'Подтвердить удаление пространства', async () => {
          try {
            await api(`/workspaces/${ws.id}`, { method: 'DELETE' });
            if (closed || seq !== detailSeq) return true;
            selectedDetail = null;
            await loadList();
            if (closed || seq !== detailSeq) return true;
            renderListView();
            showToast('Пространство удалено');
            return true;
          } catch (err) {
            if (closed || seq !== detailSeq) return false;
            showToast(err?.message || 'Не удалось удалить пространство');
            return false;
          }
        });
        root.appendChild(delBtn);
      }
    };

    const refresh = async () => {
      if (closed || !root.isConnected) return;
      const mySeq = ++refreshSeq;
      try {
        await loadList();
        if (closed || mySeq !== refreshSeq || !root.isConnected) return;
        if (selectedDetail) {
          if (!workspaces.some((w) => w.id === selectedDetail.id)) {
            selectedDetail = null;
            renderListView();
          } else {
            const fresh = await api(`/workspaces/${selectedDetail.id}`);
            if (closed || mySeq !== refreshSeq || !root.isConnected) return;
            selectedDetail = fresh?.workspace || null;
            renderDetailView();
          }
        } else renderListView();
      } catch (err) {
        if (!closed && mySeq === refreshSeq && selectedDetail && isAccessDeniedError(err)) {
          selectedDetail = null;
          showToast(err?.message || 'Доступ к пространству изменён');
          if (root.isConnected) renderListView();
        }
      }
    };

    if (typeof onCleanup === 'function') {
      onCleanup(() => {
        closed = true;
        detailSeq += 1;
        refreshSeq += 1;
        if (state.activeWorkspaceModal?.refresh === refresh) state.activeWorkspaceModal = null;
      });
    }
    renderListView();
    body.appendChild(root);
    state.activeWorkspaceModal = { isOpen: () => !closed && root.isConnected, refresh };
  });
}
