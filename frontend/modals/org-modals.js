import { wireInlineConfirm } from '../ui.js';

function formatMb(bytes) {
  const mb = Math.max(0, Number(bytes) || 0) / (1024 * 1024);
  return `${mb.toFixed(mb < 10 ? 2 : 1)} МБ`;
}

function mkOrgField(id, labelText, el) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-field';
  const lbl = document.createElement('label');
  lbl.className = 'modal-field-label';
  lbl.htmlFor = id;
  lbl.textContent = labelText;
  el.id = id;
  el.setAttribute('aria-label', labelText);
  wrap.append(lbl, el);
  return wrap;
}

export async function openOrganizationsModal({
  api,
  formatTime,
  openModal,
  closeModal,
  showToast,
}) {
  let orgs = [];
  let selectedOrg = null;

  const loadOrgs = async () => {
    const res = await api('/orgs');
    orgs = Array.isArray(res?.organizations) ? res.organizations : [];
  };

  try {
    await loadOrgs();
  } catch (err) {
    showToast(err?.message || 'Не удалось загрузить организации');
    return;
  }

  openModal('Организации (тенант-изоляция)', (body, onCleanup) => {
    const root = document.createElement('div');
    root.className = 'stack';
    let closed = false;
    let detailSeq = 0;
    if (typeof onCleanup === 'function') onCleanup(() => { closed = true; detailSeq += 1; });

    const renderList = () => {
      if (closed) return;
      detailSeq += 1;
      root.innerHTML = '';

      if (orgs.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'card-item muted-text';
        empty.textContent = 'Организаций пока нет. Создайте первую для изоляции пространств, квот и аудита.';
        root.appendChild(empty);
      } else {
        for (const o of orgs) {
          const card = document.createElement('div');
          card.className = 'card-item row row-between';
          const info = document.createElement('div');
          info.className = 'org-card-info';
          const title = document.createElement('div');
          title.className = 'card-item-title';
          title.textContent = `${o.name} (${o.slug})`;
          const meta = document.createElement('div');
          meta.className = 'muted-text tabular-nums org-card-meta';
          const retText = o.retention_days > 0 ? `${o.retention_days} дн.` : 'бессрочно';
          meta.textContent = `Квота: ${formatMb(o.quota?.used_bytes || 0)} / ${o.storage_quota_mb} МБ · Хранение: ${retText} · Пространств: ${o.workspace_count}`;
          info.append(title, meta);

          const openBtn = document.createElement('button');
          openBtn.type = 'button';
          openBtn.className = 'secondary sm';
          openBtn.textContent = 'Открыть';
          openBtn.addEventListener('click', async () => {
            if (openBtn.disabled || closed) return;
            openBtn.disabled = true;
            const reqSeq = ++detailSeq;
            try {
              const det = await api(`/orgs/${o.id}`);
              if (closed || reqSeq !== detailSeq) return;
              selectedOrg = det?.organization || null;
              if (selectedOrg) void renderDetail();
              else openBtn.disabled = false;
            } catch (err) {
              if (closed || reqSeq !== detailSeq) return;
              showToast(err?.message || 'Не удалось открыть организацию');
              openBtn.disabled = false;
            }
          });
          card.append(info, openBtn);
          root.appendChild(card);
        }
      }

      const formTitle = Object.assign(document.createElement('div'), {
        className: 'modal-section-heading',
        textContent: 'Создать организацию',
      });
      const nameInp = Object.assign(document.createElement('input'), { placeholder: 'Название организации' });
      const slugInp = Object.assign(document.createElement('input'), { placeholder: 'slug (например, acme-corp)' });
      const nameField = mkOrgField('orgCreateNameInput', 'Название организации', nameInp);
      const slugField = mkOrgField('orgCreateSlugInput', 'Идентификатор (slug)', slugInp);
      const limitsRow = document.createElement('div');
      limitsRow.className = 'modal-fields-grid';
      const quotaInp = Object.assign(document.createElement('input'), {
        type: 'number', min: '10', value: '1024', placeholder: 'Квота (МБ)',
      });
      const retInp = Object.assign(document.createElement('input'), {
        type: 'number', min: '0', value: '365', placeholder: 'Срок хранения (дн.)',
      });
      limitsRow.append(
        mkOrgField('orgCreateQuotaInput', 'Квота хранения (МБ)', quotaInp),
        mkOrgField('orgCreateRetentionInput', 'Срок хранения (дн.)', retInp)
      );

      const createBtn = document.createElement('button');
      createBtn.type = 'button';
      createBtn.className = 'sm';
      createBtn.textContent = '+ Создать организацию';
      const submitCreateOrg = async () => {
        if (createBtn.disabled) return;
        const name = nameInp.value.trim();
        const slug = slugInp.value.trim().toLowerCase();
        if (!name) {
          showToast('Введите название организации');
          nameInp.focus();
          return;
        }
        if (!slug) {
          showToast('Введите slug организации');
          slugInp.focus();
          return;
        }
        createBtn.disabled = true;
        try {
          await api('/orgs', {
            method: 'POST',
            body: JSON.stringify({
              name,
              slug,
              storage_quota_mb: Number(quotaInp.value || 1024),
              retention_days: Number(retInp.value || 365),
            }),
          });
          await loadOrgs();
          if (closed) return;
          showToast('Организация создана');
          renderList();
        } catch (err) {
          if (closed) return;
          showToast(err?.message || 'Ошибка создания организации');
          createBtn.disabled = false;
        }
      };
      createBtn.addEventListener('click', submitCreateOrg);
      for (const inp of [nameInp, slugInp]) {
        inp.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            void submitCreateOrg();
          }
        });
      }

      root.append(formTitle, nameField, slugField, limitsRow, createBtn);
    };

    const ROLE_LABELS = {
      owner: 'Владелец',
      admin: 'Администратор',
      member: 'Участник',
    };

    const refreshSelectedOrg = async (orgId) => {
      const det = await api(`/orgs/${orgId}`);
      selectedOrg = det?.organization || null;
    };

    const renderDetail = async () => {
      if (closed) return;
      if (!selectedOrg) {
        renderList();
        return;
      }
      const seq = ++detailSeq;
      const org = selectedOrg;
      const canManage = org.my_role === 'owner' || org.my_role === 'admin';
      const isOwner = org.my_role === 'owner';
      const members = Array.isArray(org.members) ? org.members : [];
      const workspaces = Array.isArray(org.workspaces) ? org.workspaces : [];
      root.innerHTML = '';

      const topRow = document.createElement('div');
      topRow.className = 'row';
      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'secondary sm';
      backBtn.textContent = '← Список';
      backBtn.addEventListener('click', async () => {
        if (backBtn.disabled || closed) return;
        backBtn.disabled = true;
        const reqSeq = ++detailSeq;
        try {
          await loadOrgs();
          if (closed || reqSeq !== detailSeq) return;
          renderList();
        } catch (err) {
          if (closed || reqSeq !== detailSeq) return;
          showToast(err?.message || 'Не удалось загрузить организации');
          backBtn.disabled = false;
        }
      });
      topRow.appendChild(backBtn);
      root.appendChild(topRow);

      const card = document.createElement('div');
      card.className = 'card-item stack';
      const h = document.createElement('div');
      h.className = 'card-item-title';
      h.textContent = `${org.name} (${org.slug})`;
      const q = document.createElement('div');
      q.className = 'muted-text tabular-nums';
      q.textContent = `Использовано: ${formatMb(org.quota?.used_bytes || 0)} из ${org.storage_quota_mb} МБ (${org.quota?.used_percent || 0}%) · Срок хранения: ${org.retention_days > 0 ? `${org.retention_days} дн.` : 'бессрочно'}`;
      card.append(h, q);
      root.appendChild(card);

      if (canManage) {
        const retBtn = document.createElement('button');
        retBtn.type = 'button';
        retBtn.className = 'secondary sm';
        retBtn.textContent = 'Применить политику хранения сейчас';
        retBtn.addEventListener('click', async () => {
          retBtn.disabled = true;
          try {
            const res = await api(`/orgs/${org.id}/retention/apply`, { method: 'POST' });
            if (closed || seq !== detailSeq) return;
            showToast(`Удалено устаревших сообщений: ${res.removed_messages || 0}`);
            await refreshSelectedOrg(org.id);
            if (closed || seq !== detailSeq) return;
            await renderDetail();
          } catch (err) {
            if (closed || seq !== detailSeq) return;
            showToast(err?.message || 'Не удалось применить политику хранения');
            retBtn.disabled = false;
          }
        });
        root.appendChild(retBtn);
      }

      const membersTitle = Object.assign(document.createElement('div'), {
        className: 'modal-section-heading',
        textContent: `Участники (${members.length})`,
      });
      root.appendChild(membersTitle);

      for (const m of members) {
        const mRow = document.createElement('div');
        mRow.className = 'card-item row row-between';

        const mInfo = document.createElement('div');
        mInfo.className = 'org-card-info';
        const mName = document.createElement('div');
        mName.className = 'card-item-title';
        mName.textContent = m.display_name ? `${m.display_name} (@${m.username})` : `@${m.username}`;
        const mRole = document.createElement('div');
        mRole.className = 'muted-text org-card-meta';
        mRole.textContent = ROLE_LABELS[m.role] || m.role;
        mInfo.append(mName, mRole);
        mRow.appendChild(mInfo);

        if (canManage && m.role !== 'owner') {
          const rmBtn = document.createElement('button');
          rmBtn.type = 'button';
          rmBtn.className = 'secondary sm';
          wireInlineConfirm(rmBtn, 'Удалить', 'Точно удалить?', async () => {
            try {
              await api(`/orgs/${org.id}/members/${m.user_id}`, { method: 'DELETE' });
              if (closed || seq !== detailSeq) return true;
              showToast(`Участник @${m.username} удалён`);
              await refreshSelectedOrg(org.id);
              if (closed || seq !== detailSeq) return true;
              await renderDetail();
              return true;
            } catch (err) {
              if (closed || seq !== detailSeq) return false;
              showToast(err?.message || 'Не удалось удалить участника');
              return false;
            }
          }, {
            onReset: (btn) => {
              btn.className = 'secondary sm';
              btn.textContent = 'Удалить';
            },
          });
          rmBtn.addEventListener('click', () => {
            if (rmBtn.dataset.confirming === '1') rmBtn.className = 'danger sm';
          });
          mRow.appendChild(rmBtn);
        }
        root.appendChild(mRow);
      }

      if (canManage) {
        const addMemberBox = document.createElement('div');
        addMemberBox.className = 'row org-inline-form';
        const userInp = document.createElement('input');
        userInp.placeholder = 'Логин участника (@username)';
        userInp.setAttribute('aria-label', 'Логин участника организации');

        const roleSel = document.createElement('select');
        roleSel.setAttribute('aria-label', 'Роль участника');
        const optMember = document.createElement('option');
        optMember.value = 'member';
        optMember.textContent = 'Участник';
        const optAdmin = document.createElement('option');
        optAdmin.value = 'admin';
        optAdmin.textContent = 'Администратор';
        roleSel.append(optMember, optAdmin);

        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'sm';
        addBtn.textContent = '+ Добавить';
        const submitAddMember = async () => {
          if (addBtn.disabled) return;
          const username = userInp.value.trim().replace(/^@/, '').toLowerCase();
          if (!username) {
            showToast('Введите логин участника');
            userInp.focus();
            return;
          }
          addBtn.disabled = true;
          try {
            const res = await api(`/orgs/${org.id}/members`, {
              method: 'POST',
              body: JSON.stringify({ username, role: roleSel.value }),
            });
            if (closed || seq !== detailSeq) return;
            selectedOrg = res?.organization || selectedOrg;
            showToast(`Участник @${username} добавлен`);
            await renderDetail();
          } catch (err) {
            if (closed || seq !== detailSeq) return;
            showToast(err?.message || 'Не удалось добавить участника');
            addBtn.disabled = false;
          }
        };
        addBtn.addEventListener('click', submitAddMember);
        userInp.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            void submitAddMember();
          }
        });
        addMemberBox.append(userInp, roleSel, addBtn);
        root.appendChild(addMemberBox);
      }

      const wsTitle = Object.assign(document.createElement('div'), {
        className: 'modal-section-heading',
        textContent: `Рабочие пространства (${workspaces.length})`,
      });
      root.appendChild(wsTitle);

      if (workspaces.length === 0) {
        const wsEmpty = document.createElement('div');
        wsEmpty.className = 'card-item muted-text org-card-meta';
        wsEmpty.textContent = 'К организации ещё не привязано ни одного рабочего пространства.';
        root.appendChild(wsEmpty);
      } else {
        for (const ws of workspaces) {
          const wsRow = document.createElement('div');
          wsRow.className = 'card-item row row-between';
          const wsName = document.createElement('div');
          wsName.className = 'card-item-title';
          wsName.textContent = ws.name;
          wsRow.appendChild(wsName);

          if (canManage) {
            const unlinkBtn = document.createElement('button');
            unlinkBtn.type = 'button';
            unlinkBtn.className = 'secondary sm';
            unlinkBtn.textContent = 'Отвязать';
            unlinkBtn.addEventListener('click', async () => {
              unlinkBtn.disabled = true;
              try {
                const res = await api(`/orgs/${org.id}/workspaces/${ws.id}`, { method: 'DELETE' });
                if (closed || seq !== detailSeq) return;
                selectedOrg = res?.organization || selectedOrg;
                showToast('Пространство отвязано');
                await renderDetail();
              } catch (err) {
                if (closed || seq !== detailSeq) return;
                showToast(err?.message || 'Не удалось отвязать пространство');
                unlinkBtn.disabled = false;
              }
            });
            wsRow.appendChild(unlinkBtn);
          }
          root.appendChild(wsRow);
        }
      }

      if (canManage) {
        try {
          const wsListRes = await api('/workspaces');
          if (closed || seq !== detailSeq) return;
          const allWs = Array.isArray(wsListRes?.workspaces) ? wsListRes.workspaces : [];
          const linkedIds = new Set(workspaces.map((w) => Number(w.id)));
          const availableWs = allWs.filter((w) => !linkedIds.has(Number(w.id)));
          if (availableWs.length > 0) {
            const linkRow = document.createElement('div');
            linkRow.className = 'row org-inline-form';
            const wsSel = document.createElement('select');
            wsSel.setAttribute('aria-label', 'Выбор рабочего пространства для привязки');
            for (const w of availableWs) {
              const opt = document.createElement('option');
              opt.value = String(w.id);
              opt.textContent = w.name;
              wsSel.appendChild(opt);
            }
            const linkBtn = document.createElement('button');
            linkBtn.type = 'button';
            linkBtn.className = 'secondary sm';
            linkBtn.textContent = 'Привязать';
            linkBtn.addEventListener('click', async () => {
              const workspaceId = Number(wsSel.value);
              if (!workspaceId) return;
              linkBtn.disabled = true;
              try {
                const res = await api(`/orgs/${org.id}/workspaces`, {
                  method: 'POST',
                  body: JSON.stringify({ workspace_id: workspaceId }),
                });
                if (closed || seq !== detailSeq) return;
                selectedOrg = res?.organization || selectedOrg;
                showToast('Пространство привязано');
                await renderDetail();
              } catch (err) {
                if (closed || seq !== detailSeq) return;
                showToast(err?.message || 'Не удалось привязать пространство');
                linkBtn.disabled = false;
              }
            });
            linkRow.append(wsSel, linkBtn);
            root.appendChild(linkRow);
          }
        } catch {
          // Optional workspace list lookup
        }
      }

      try {
        const auditRes = await api(`/orgs/${org.id}/audit?limit=15`);
        if (closed || seq !== detailSeq) return;
        const entries = auditRes?.entries || [];
        const audTitle = Object.assign(document.createElement('div'), {
          className: 'modal-section-heading',
          textContent: `Аудит организации (${entries.length})`,
        });
        root.appendChild(audTitle);
        if (entries.length === 0) {
          const emptyAud = document.createElement('div');
          emptyAud.className = 'card-item muted-text org-card-meta';
          emptyAud.textContent = 'Записей аудита пока нет.';
          root.appendChild(emptyAud);
        }
        for (const a of entries.slice(0, 10)) {
          const row = document.createElement('div');
          row.className = 'card-item tabular-nums org-audit-row';
          row.textContent = `${formatTime(a.created_at)} · ${a.username || 'system'} · ${a.action} ${a.details || ''}`;
          root.appendChild(row);
        }
      } catch {
        if (closed || seq !== detailSeq) return;
        // Non-admins do not see org audit
      }

      if (closed || seq !== detailSeq) return;
      if (isOwner) {
        const candidates = members.filter((m) => Number(m.user_id) !== Number(org.owner_id));
        if (candidates.length > 0) {
          const transferCard = document.createElement('div');
          transferCard.className = 'card-item stack';
          const trTitle = document.createElement('div');
          trTitle.className = 'modal-section-heading';
          trTitle.textContent = 'Передать владение организацией';
          const trHint = document.createElement('div');
          trHint.className = 'muted-text org-card-meta';
          trHint.textContent = 'Вы станете администратором, а выбранный участник — новым владельцем.';

          const trRow = document.createElement('div');
          trRow.className = 'row org-inline-form';
          const trSel = document.createElement('select');
          trSel.setAttribute('aria-label', 'Новый владелец организации');
          for (const c of candidates) {
            const opt = document.createElement('option');
            opt.value = String(c.user_id);
            opt.textContent = c.display_name ? `${c.display_name} (@${c.username})` : `@${c.username}`;
            trSel.appendChild(opt);
          }
          const trBtn = document.createElement('button');
          trBtn.type = 'button';
          trBtn.className = 'secondary sm';
          const trConfirm = wireInlineConfirm(trBtn, 'Передать владение', 'Подтвердить передачу', async () => {
            const targetUserId = Number(trSel.value);
            if (!targetUserId) return false;
            try {
              const res = await api(`/orgs/${org.id}/transfer-ownership`, {
                method: 'POST',
                body: JSON.stringify({ user_id: targetUserId }),
              });
              if (closed || seq !== detailSeq) return true;
              selectedOrg = res?.organization || selectedOrg;
              showToast('Владение организацией передано');
              await renderDetail();
              return true;
            } catch (err) {
              if (closed || seq !== detailSeq) return false;
              showToast(err?.message || 'Не удалось передать владение');
              return false;
            }
          }, {
            onReset: (btn) => {
              btn.className = 'secondary sm';
              btn.textContent = 'Передать владение';
            },
          });
          trBtn.addEventListener('click', () => {
            if (trBtn.dataset.confirming === '1') trBtn.className = 'danger sm';
          });
          trSel.addEventListener('change', () => trConfirm.reset());
          trRow.append(trSel, trBtn);
          transferCard.append(trTitle, trHint, trRow);
          root.appendChild(transferCard);
        }

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'danger sm';
        wireInlineConfirm(delBtn, 'Удалить организацию', 'Подтвердить удаление организации', async () => {
          try {
            await api(`/orgs/${org.id}`, { method: 'DELETE' });
            if (closed || seq !== detailSeq) return true;
            showToast('Организация удалена');
            closeModal();
            openOrganizationsModal({ api, formatTime, openModal, closeModal, showToast });
            return true;
          } catch (err) {
            if (closed || seq !== detailSeq) return false;
            showToast(err?.message || 'Не удалось удалить организацию');
            return false;
          }
        });
        root.appendChild(delBtn);
      }
    };

    renderList();
    body.appendChild(root);
  });
}
