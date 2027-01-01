import { setButtonIcon } from '../icons.js';
import { wireInlineConfirm } from '../ui.js';

export function formatTaskProgress(done, total) {
  const t = Math.max(0, Number(total) || 0);
  const d = Math.min(t, Math.max(0, Number(done) || 0));
  if (t === 0) return 'Нет задач';
  const pct = Math.round((d / t) * 100);
  return `Выполнено ${d} из ${t} (${pct}%)`;
}

export async function openChatTasksModal({
  chatId,
  state,
  api,
  openModal,
  showToast,
  onOpenWiki = null,
}) {
  if (!chatId) return;

  let payload;
  try {
    payload = await api(`/chats/${chatId}/tasks`);
  } catch (err) {
    showToast(err?.message || 'Не удалось загрузить задачи');
    return;
  }

  let tasks = Array.isArray(payload?.tasks) ? payload.tasks : [];
  let activeFilter = 'all';
  let searchQuery = '';
  let viewMode = 'list';
  try {
    if (globalThis.localStorage?.getItem('krug_tasks_view') === 'kanban') viewMode = 'kanban';
  } catch {}

  openModal('Задачи и чек-лист чата', (body, onCleanup) => {
    const view = document.createElement('div');
    view.className = 'tasks-view';

    const progressWrap = document.createElement('div');
    progressWrap.className = 'tasks-progress-wrap';
    const progressLabel = document.createElement('div');
    progressLabel.id = 'tasksProgressLabel';
    progressLabel.className = 'muted-text tabular-nums tasks-progress-label';
    const progressTrack = document.createElement('div');
    progressTrack.className = 'tasks-progress-track';
    const progressBar = document.createElement('div');
    progressBar.className = 'tasks-progress-bar';
    progressTrack.appendChild(progressBar);
    progressWrap.append(progressLabel, progressTrack);

    const members = Array.isArray(state.currentChatInfo?.members) ? state.currentChatInfo.members : [];
    const populateAssigneeSelect = (sel, currentAssigneeId = null, emptyLabel = 'Без исполнителя') => {
      const noneOpt = document.createElement('option');
      noneOpt.value = '';
      noneOpt.textContent = emptyLabel;
      sel.appendChild(noneOpt);
      for (const m of members) {
        if (!m?.user_id) continue;
        const opt = document.createElement('option');
        opt.value = String(m.user_id);
        opt.textContent = m.display_name || (m.username ? `@${m.username}` : `#${m.user_id}`);
        sel.appendChild(opt);
      }
      if (currentAssigneeId) sel.value = String(currentAssigneeId);
    };

    const form = document.createElement('form');
    form.id = 'tasksCreateForm';
    form.className = 'tasks-create-form';

    const titleInput = document.createElement('input');
    titleInput.id = 'taskTitleInput';
    titleInput.type = 'text';
    titleInput.maxLength = 240;
    titleInput.placeholder = 'Новая задача или пункт чек-листа…';
    titleInput.setAttribute('aria-label', 'Название задачи');

    const metaRow = document.createElement('div');
    metaRow.className = 'tasks-create-meta';

    const assigneeSelect = document.createElement('select');
    assigneeSelect.id = 'taskAssigneeSelect';
    assigneeSelect.setAttribute('aria-label', 'Исполнитель');
    populateAssigneeSelect(assigneeSelect, null, 'Без исполнителя');

    const dueInput = document.createElement('input');
    dueInput.id = 'taskDueDateInput';
    dueInput.type = 'date';
    dueInput.setAttribute('aria-label', 'Срок выполнения');

    const addBtn = document.createElement('button');
    addBtn.id = 'taskSubmitBtn';
    addBtn.type = 'submit';
    addBtn.textContent = 'Добавить';

    metaRow.append(assigneeSelect, dueInput, addBtn);
    form.append(titleInput, metaRow);

    const toolbar = document.createElement('div');
    toolbar.className = 'tasks-toolbar';

    const filtersRow = document.createElement('div');
    filtersRow.className = 'tasks-filters';
    filtersRow.setAttribute('role', 'group');
    filtersRow.setAttribute('aria-label', 'Фильтр задач');
    const filterButtons = [
      { key: 'all', label: 'Все' },
      { key: 'open', label: 'Открытые' },
      { key: 'done', label: 'Готово' },
      { key: 'mine', label: 'Мои' },
    ].map((f) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `secondary sm tasks-filter-btn${f.key === activeFilter ? ' active' : ''}`;
      btn.dataset.filter = f.key;
      btn.setAttribute('aria-pressed', f.key === activeFilter ? 'true' : 'false');
      btn.textContent = f.label;
      btn.addEventListener('click', () => {
        activeFilter = f.key;
        filterButtons.forEach((b) => {
          const isActive = b.dataset.filter === activeFilter;
          b.classList.toggle('active', isActive);
          b.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        });
        renderList();
      });
      filtersRow.appendChild(btn);
      return btn;
    });

    const rightTools = document.createElement('div');
    rightTools.className = 'tasks-toolbar-right';

    const searchInput = document.createElement('input');
    searchInput.id = 'taskSearchInput';
    searchInput.type = 'search';
    searchInput.className = 'tasks-search-input';
    searchInput.placeholder = 'Поиск задач…';
    searchInput.setAttribute('aria-label', 'Поиск задач');
    searchInput.addEventListener('input', () => {
      searchQuery = searchInput.value.trim().toLowerCase();
      renderList();
    });

    const viewSwitch = document.createElement('div');
    viewSwitch.className = 'tasks-view-switch';
    viewSwitch.setAttribute('role', 'group');
    viewSwitch.setAttribute('aria-label', 'Режим отображения задач');
    const viewButtons = [
      { key: 'list', label: 'Список' },
      { key: 'kanban', label: 'Канбан' },
    ].map((v) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `secondary sm tasks-view-btn${v.key === viewMode ? ' active' : ''}`;
      btn.dataset.view = v.key;
      btn.setAttribute('aria-pressed', v.key === viewMode ? 'true' : 'false');
      btn.textContent = v.label;
      btn.addEventListener('click', () => {
        viewMode = v.key;
        try {
          globalThis.localStorage?.setItem('krug_tasks_view', viewMode);
        } catch {}
        viewButtons.forEach((b) => {
          const isActive = b.dataset.view === viewMode;
          b.classList.toggle('active', isActive);
          b.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        });
        renderList();
      });
      viewSwitch.appendChild(btn);
      return btn;
    });

    rightTools.append(searchInput, viewSwitch);
    if (typeof onOpenWiki === 'function') {
      const wikiBtn = document.createElement('button');
      wikiBtn.id = 'tasksOpenWikiBtn';
      wikiBtn.type = 'button';
      wikiBtn.className = 'secondary sm tasks-wiki-btn';
      setButtonIcon(wikiBtn, 'bookOpen', 'Wiki ›', 13);
      wikiBtn.addEventListener('click', () => onOpenWiki());
      rightTools.appendChild(wikiBtn);
    }
    toolbar.append(filtersRow, rightTools);

    const listWrap = document.createElement('div');
    listWrap.id = 'tasksList';
    listWrap.className = 'tasks-list';

    const updateProgress = () => {
      const total = tasks.length;
      const done = tasks.filter((t) => Boolean(t.is_done)).length;
      progressLabel.textContent = formatTaskProgress(done, total);
      progressBar.style.width = total > 0 ? `${Math.round((done / total) * 100)}%` : '0%';
    };

    const canDeleteTask = (task) =>
      Boolean(state.currentUser && task.created_by === state.currentUser.id) ||
      Boolean(state.currentChatInfo && ['owner', 'admin'].includes(state.currentChatInfo.my_role)) ||
      Boolean(state.currentUser && ['admin', 'moderator'].includes(state.currentUser.role));

    const toggleTaskDone = async (task, chk) => {
      chk.disabled = true;
      try {
        const res = await api(`/chats/${chatId}/tasks/${task.id}`, {
          method: 'PUT',
          body: JSON.stringify({ is_done: chk.checked ? 1 : 0 }),
        });
        if (res?.task) tasks = tasks.map((item) => (item.id === task.id ? res.task : item));
        tasks.sort((a, b) => (a.is_done !== b.is_done ? a.is_done - b.is_done : b.id - a.id));
        renderList();
      } catch (err) {
        chk.checked = Boolean(task.is_done);
        chk.disabled = false;
        showToast(err?.message || 'Не удалось обновить задачу');
      }
    };

    const buildInlineAssigneeSelect = (task) => {
      const sel = document.createElement('select');
      sel.className = 'task-inline-assignee';
      sel.setAttribute('aria-label', `Исполнитель задачи: ${task.title}`);
      populateAssigneeSelect(sel, task.assignee_id || null, 'Без исп.');
      sel.addEventListener('change', async () => {
        const nextVal = sel.value ? Number(sel.value) : null;
        sel.disabled = true;
        try {
          const res = await api(`/chats/${chatId}/tasks/${task.id}`, {
            method: 'PUT',
            body: JSON.stringify({ assignee_id: nextVal }),
          });
          if (res?.task) tasks = tasks.map((item) => (item.id === task.id ? res.task : item));
          renderList();
        } catch (err) {
          sel.value = task.assignee_id ? String(task.assignee_id) : '';
          sel.disabled = false;
          showToast(err?.message || 'Не удалось сменить исполнителя');
        }
      });
      return sel;
    };

    const buildDeleteButton = (task) => {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'secondary sm task-del-btn';
      delBtn.setAttribute('aria-label', 'Удалить задачу');
      delBtn.title = 'Удалить задачу';
      setButtonIcon(delBtn, 'trash', '', 13);
      wireInlineConfirm(
        delBtn,
        null,
        'Удалить?',
        async () => {
          try {
            await api(`/chats/${chatId}/tasks/${task.id}`, { method: 'DELETE' });
            tasks = tasks.filter((item) => item.id !== task.id);
            renderList();
          } catch (err) {
            showToast(err?.message || 'Не удалось удалить задачу');
            return false;
          }
        },
        { onReset: (b) => setButtonIcon(b, 'trash', '', 13) }
      );
      return delBtn;
    };

    const formatDueBadge = (dueDate, isDone, todayIso) => {
      const d = new Date(dueDate);
      const valid = !Number.isNaN(d.getTime());
      const dueIso = valid ? d.toISOString().slice(0, 10) : String(dueDate);
      const due = document.createElement('span');
      due.className = `kanban-due tabular-nums${!isDone && dueIso < todayIso ? ' is-overdue' : ''}`;
      due.textContent = valid
        ? `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`
        : String(dueDate);
      return due;
    };

    const renderKanban = (filtered) => {
      listWrap.className = 'tasks-kanban';
      const todayIso = new Date().toISOString().slice(0, 10);
      const cols = [
        { key: 'new', title: 'К выполнению', tone: 'dot-new', items: [] },
        { key: 'progress', title: 'В работе', tone: 'dot-progress', items: [] },
        { key: 'done', title: 'Готово', tone: 'dot-done', items: [] },
      ];
      for (const t of filtered) {
        if (t.is_done) cols[2].items.push(t);
        else if (t.assignee_id || t.assignee_name) cols[1].items.push(t);
        else cols[0].items.push(t);
      }

      for (const col of cols) {
        if ((activeFilter === 'open' || activeFilter === 'mine') && col.key === 'done') continue;
        if (activeFilter === 'done' && col.key !== 'done') continue;

        const colEl = document.createElement('section');
        colEl.className = 'kanban-col';
        colEl.dataset.kanbanCol = col.key;

        const head = document.createElement('div');
        head.className = 'kanban-col-head';
        const dot = document.createElement('span');
        dot.className = `kanban-dot ${col.tone}`;
        dot.setAttribute('aria-hidden', 'true');
        const name = document.createElement('span');
        name.className = 'kanban-col-title';
        name.textContent = col.title;
        const cnt = document.createElement('span');
        cnt.className = 'kanban-col-count tabular-nums';
        cnt.textContent = String(col.items.length);
        head.append(dot, name, cnt);
        colEl.appendChild(head);

        const stack = document.createElement('div');
        stack.className = 'kanban-col-cards';

        if (col.items.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'kanban-empty muted-text';
          empty.textContent = 'Пусто';
          stack.appendChild(empty);
        } else {
          for (const task of col.items) {
            const card = document.createElement('article');
            card.className = `kanban-card${task.is_done ? ' is-done' : ''}`;
            card.dataset.taskId = String(task.id);

            const top = document.createElement('label');
            top.className = 'kanban-card-top';
            const chk = document.createElement('input');
            chk.type = 'checkbox';
            chk.className = 'task-checkbox';
            chk.checked = Boolean(task.is_done);
            chk.setAttribute('aria-label', `Отметить задачу: ${task.title}`);
            chk.addEventListener('change', () => void toggleTaskDone(task, chk));

            const titleEl = document.createElement('span');
            titleEl.className = 'kanban-card-title';
            titleEl.textContent = task.title;
            top.append(chk, titleEl);
            card.appendChild(top);

            const foot = document.createElement('div');
            foot.className = 'kanban-card-foot';
            if (members.length > 0 && !task.is_done) {
              foot.appendChild(buildInlineAssigneeSelect(task));
            } else if (task.assignee_name) {
              const badge = document.createElement('span');
              badge.className = 'kanban-pill';
              badge.textContent = task.assignee_name;
              foot.appendChild(badge);
            }
            const hasDue = Boolean(task.due_date);
            const hasDel = canDeleteTask(task);
            if (hasDue || hasDel) {
              const bottomRow = document.createElement('div');
              bottomRow.className = 'kanban-foot-bottom';
              if (hasDue) bottomRow.appendChild(formatDueBadge(task.due_date, task.is_done, todayIso));
              if (hasDel) {
                const spacer = document.createElement('span');
                spacer.className = 'kanban-spacer';
                bottomRow.append(spacer, buildDeleteButton(task));
              }
              foot.appendChild(bottomRow);
            }
            if (foot.children.length > 0) card.appendChild(foot);
            stack.appendChild(card);
          }
        }
        colEl.appendChild(stack);
        listWrap.appendChild(colEl);
      }
    };

    const renderList = () => {
      updateProgress();
      listWrap.innerHTML = '';
      const myId = state.currentUser?.id ? Number(state.currentUser.id) : null;
      const filtered = tasks.filter((t) => {
        if (activeFilter === 'open' && t.is_done) return false;
        if (activeFilter === 'done' && !t.is_done) return false;
        if (activeFilter === 'mine' && (t.is_done || !myId || Number(t.assignee_id) !== myId)) return false;
        if (searchQuery) {
          const hay = `${t.title || ''} ${t.assignee_name || ''}`.toLowerCase();
          if (!hay.includes(searchQuery)) return false;
        }
        return true;
      });
      if (viewMode === 'kanban') {
        renderKanban(filtered);
        return;
      }

      listWrap.className = 'tasks-list';
      if (filtered.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'muted-text tasks-empty-hint';
        empty.textContent = searchQuery
          ? 'По вашему запросу задач не найдено.'
          : activeFilter === 'all'
            ? 'В этом чате пока нет задач.'
            : 'Нет задач в выбранном фильтре.';
        listWrap.appendChild(empty);
        return;
      }

      for (const task of filtered) {
        const row = document.createElement('div');
        row.className = `card-item task-item${task.is_done ? ' is-done' : ''}`;
        row.dataset.taskId = String(task.id);

        const label = document.createElement('label');
        label.className = 'task-check-label';

        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.className = 'task-checkbox';
        chk.checked = Boolean(task.is_done);
        chk.setAttribute('aria-label', `Отметить задачу: ${task.title}`);
        chk.addEventListener('change', () => void toggleTaskDone(task, chk));

        const textWrap = document.createElement('div');
        textWrap.className = 'task-text-wrap';
        const titleEl = document.createElement('div');
        titleEl.className = 'task-title';
        titleEl.textContent = task.title;
        textWrap.appendChild(titleEl);

        const todayIso = new Date().toISOString().slice(0, 10);
        const hasMeta = Boolean(task.assignee_name || task.due_date || (task.is_done && task.completed_by_name));
        if (hasMeta) {
          const metaEl = document.createElement('div');
          metaEl.className = 'muted-text tabular-nums task-meta';
          const parts = [];
          if (task.assignee_name) parts.push(`Исп.: ${task.assignee_name}`);
          if (task.is_done && task.completed_by_name) parts.push(`Закрыл(а): ${task.completed_by_name}`);
          if (parts.length > 0) {
            const txt = document.createElement('span');
            txt.textContent = parts.join(' · ');
            metaEl.appendChild(txt);
          }
          if (task.due_date) {
            metaEl.appendChild(formatDueBadge(task.due_date, task.is_done, todayIso));
          }
          textWrap.appendChild(metaEl);
        }

        label.append(chk, textWrap);
        row.appendChild(label);
        if (members.length > 0 && !task.is_done) row.appendChild(buildInlineAssigneeSelect(task));
        if (canDeleteTask(task)) row.appendChild(buildDeleteButton(task));
        listWrap.appendChild(row);
      }
    };

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = titleInput.value.trim();
      if (!title) {
        showToast('Введите название задачи');
        titleInput.focus();
        return;
      }
      addBtn.disabled = true;
      try {
        const res = await api(`/chats/${chatId}/tasks`, {
          method: 'POST',
          body: JSON.stringify({
            title,
            assignee_id: assigneeSelect.value || null,
            due_date: dueInput.value || null,
          }),
        });
        if (res?.task) tasks.unshift(res.task);
        if (activeFilter === 'done') {
          activeFilter = 'all';
          filterButtons.forEach((b) => {
            const isActive = b.dataset.filter === activeFilter;
            b.classList.toggle('active', isActive);
            b.setAttribute('aria-pressed', isActive ? 'true' : 'false');
          });
        }
        titleInput.value = '';
        dueInput.value = '';
        assigneeSelect.value = '';
        renderList();
        titleInput.focus();
      } catch (err) {
        showToast(err?.message || 'Не удалось создать задачу');
      } finally {
        addBtn.disabled = false;
      }
    });

    let refreshSeq = 0;
    const refresh = async () => {
      if (!view.isConnected) return;
      const seq = ++refreshSeq;
      try {
        const latest = await api(`/chats/${chatId}/tasks`);
        if (seq !== refreshSeq || !view.isConnected) return;
        tasks = Array.isArray(latest?.tasks) ? latest.tasks : [];
        renderList();
      } catch {}
    };

    renderList();
    view.append(progressWrap, form, toolbar, listWrap);
    body.appendChild(view);

    state.activeTasks = {
      chatId,
      isOpen: () => view.isConnected,
      refresh,
    };

    const focusTimer = setTimeout(() => {
      if (view.isConnected) titleInput.focus();
    }, 30);
    if (typeof onCleanup === 'function') {
      onCleanup(() => {
        refreshSeq += 1;
        clearTimeout(focusTimer);
        if (state.activeTasks?.chatId === chatId) state.activeTasks = null;
      });
    }
  });
}
