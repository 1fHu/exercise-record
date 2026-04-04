const weekStartInput = document.getElementById('weekStartInput');
const loadWeekBtn = document.getElementById('loadWeekBtn');
const currentWeekBtn = document.getElementById('currentWeekBtn');
const addForm = document.getElementById('addForm');
const itemsBody = document.getElementById('itemsBody');
const statusEl = document.getElementById('status');
const historyList = document.getElementById('historyList');
const currentWeekRange = document.getElementById('currentWeekRange');

function toIsoDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseDateInput(dateLike) {
  if (dateLike instanceof Date) {
    return new Date(dateLike.getFullYear(), dateLike.getMonth(), dateLike.getDate());
  }

  if (typeof dateLike === 'string') {
    const matched = dateLike.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (matched) {
      const year = Number(matched[1]);
      const month = Number(matched[2]) - 1;
      const day = Number(matched[3]);
      return new Date(year, month, day);
    }
  }

  return new Date(dateLike);
}

function getWeekStart(dateLike = new Date()) {
  const date = parseDateInput(dateLike);
  const day = date.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  date.setDate(date.getDate() + diff);
  date.setHours(0, 0, 0, 0);
  return toIsoDate(date);
}

function addDays(isoDate, days) {
  const date = parseDateInput(isoDate);
  date.setDate(date.getDate() + days);
  return toIsoDate(date);
}

function formatWeekRange(weekStart) {
  return `${weekStart} ~ ${addDays(weekStart, 6)}`;
}

function updateCurrentWeekRange(weekStart) {
  if (!currentWeekRange) return;
  currentWeekRange.textContent = formatWeekRange(weekStart);
}

function setStatus(message) {
  statusEl.textContent = message;
}

async function fetchWeek(weekStart) {
  const res = await fetch(`/api/weeks/${weekStart}/items`);
  if (!res.ok) throw new Error('加载失败');
  return res.json();
}

async function fetchHistory(weekStart) {
  const params = new URLSearchParams({ limit: '4' });
  if (weekStart) {
    params.set('exclude', weekStart);
  }
  const res = await fetch(`/api/weeks/summary?${params.toString()}`);
  if (!res.ok) throw new Error('加载失败');
  return res.json();
}

async function loadWeek(weekStart) {
  setStatus('加载中...');
  const data = await fetchWeek(weekStart);
  weekStartInput.value = data.weekStart;
  renderRows(data.items);
  updateCurrentWeekRange(data.weekStart);
  setStatus(`已加载 ${data.weekStart} 这一周，共 ${data.items.length} 条。`);
  await loadHistory(data.weekStart);
}

function rowTemplate(item) {
  const dateValue = item.workoutDate || '';
  const isAchieved = Boolean(item.achieved);
  const dateInputType = isAchieved ? 'text' : 'date';
  const dateInputValue = isAchieved ? dateValue : '';

  return `
    <tr data-id="${item.id}">
      <td class="col-type"><input class="row-input" name="projectType" value="${escapeHtml(item.projectType)}" /></td>
      <td class="col-name"><input class="row-input" name="projectName" value="${escapeHtml(item.projectName)}" /></td>
      <td class="col-date">
        <input
          class="row-input date-input"
          name="workoutDate"
          type="${dateInputType}"
          value="${dateInputValue}"
          data-date="${dateValue}"
        />
      </td>
      <td class="col-achieved"><input class="check-ok" name="achieved" type="checkbox" ${item.achieved ? 'checked' : ''} /></td>
      <td class="col-notes"><input class="row-input inline-note" name="notes" value="${escapeHtml(item.notes || '')}" /></td>
      <td class="col-action"><button class="save-btn" type="button">保存</button></td>
    </tr>
  `;
}

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderRows(items) {
  itemsBody.innerHTML = items.map((item) => rowTemplate(item)).join('');
}

function renderHistory(weeks) {
  if (!historyList) return;

  if (!weeks || weeks.length === 0) {
    historyList.innerHTML = '<p class="empty-state">暂无过往记录。</p>';
    return;
  }

  historyList.innerHTML = weeks
    .map((week) => {
      const rate = week.completionRate ? Math.round(week.completionRate * 100) : 0;
      const hasWorkouts = Number(week.achieved) > 0;
      const safeType = week.topType ? escapeHtml(week.topType) : '暂无';
      const typeCount = week.topTypeCount ? `${week.topTypeCount} 次` : '0 次';
      const summaryLines = hasWorkouts
        ? `
            <p>主要训练：${safeType}（${typeCount}）</p>
            <p>活跃天数：${week.activeDays || 0} 天</p>
          `
        : '';

      return `
        <article class="history-card" data-week-start="${week.weekStart}">
          <div class="history-head">
            <div>
              <h3>${formatWeekRange(week.weekStart)}</h3>
              <p class="history-meta">共 ${week.total} 项 · 达成 ${week.achieved} 项 · 完成率 ${rate}%</p>
            </div>
            <button class="ghost-btn" type="button" data-week-start="${week.weekStart}">查看</button>
          </div>
          <div class="history-body">
            ${summaryLines}
          </div>
        </article>
      `;
    })
    .join('');
}

async function loadHistory(weekStart) {
  if (!historyList) return;
  try {
    const data = await fetchHistory(weekStart);
    renderHistory(data.weeks);
  } catch (error) {
    historyList.innerHTML = '<p class="empty-state">过往记录加载失败。</p>';
  }
}

function collectRowData(tr) {
  const dateInput = tr.querySelector('input[name="workoutDate"]');
  const dateValue = dateInput ? dateInput.value.trim() : '';
  const fallbackDate = dateInput ? dateInput.dataset.date || '' : '';

  return {
    id: Number(tr.dataset.id),
    projectType: tr.querySelector('input[name="projectType"]').value.trim(),
    projectName: tr.querySelector('input[name="projectName"]').value.trim(),
    workoutDate: dateValue || fallbackDate,
    achieved: tr.querySelector('input[name="achieved"]').checked,
    notes: tr.querySelector('input[name="notes"]').value.trim()
  };
}

function updateDateInputForAchieved(tr, achieved) {
  const dateInput = tr.querySelector('input[name="workoutDate"]');
  if (!dateInput) return;

  if (achieved) {
    const existing = dateInput.dataset.date || dateInput.value.trim();
    const nextValue = existing || toIsoDate(new Date());
    dateInput.type = 'text';
    dateInput.value = nextValue;
    dateInput.dataset.date = nextValue;
  } else {
    const existing = dateInput.value.trim() || dateInput.dataset.date || '';
    dateInput.type = 'date';
    dateInput.value = '';
    dateInput.dataset.date = existing;
  }
}

async function saveRow(tr) {
  const payload = collectRowData(tr);

  if (!payload.projectType || !payload.projectName || !payload.workoutDate) {
    setStatus('类型、名称、日期不能为空。');
    return;
  }

  const res = await fetch(`/api/items/${payload.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    setStatus('保存失败，请重试。');
    return;
  }

  setStatus(`已保存: ${payload.projectName}`);

  const activeWeek = weekStartInput.value || getWeekStart();
  await loadWeek(activeWeek);
}

itemsBody.addEventListener('click', async (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (!target.classList.contains('save-btn')) return;

  const tr = target.closest('tr');
  if (!tr) return;
  await saveRow(tr);
});

itemsBody.addEventListener('change', async (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;

  if (target.name === 'workoutDate') {
    const tr = target.closest('tr');
    if (!tr) return;
    const achieved = tr.querySelector('input[name="achieved"]').checked;
    const nextValue = target.value.trim();

    if (target.type === 'date') {
      if (nextValue) {
        target.dataset.date = nextValue;
        target.type = 'text';
        target.value = nextValue;
      } else {
        target.dataset.date = '';
      }
    } else {
      target.dataset.date = nextValue;
      if (!achieved && !nextValue) {
        target.type = 'date';
        target.value = '';
      }
    }

    return;
  }

  if (target.name !== 'achieved') return;

  const tr = target.closest('tr');
  if (!tr) return;

  updateDateInputForAchieved(tr, target.checked);

  const id = Number(tr.dataset.id);
  const res = await fetch(`/api/items/${id}/achieved`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ achieved: target.checked })
  });

  if (!res.ok) {
    setStatus('勾选更新失败，请重试。');
    return;
  }

  setStatus('达成状态已更新。');
});

historyList?.addEventListener('click', async (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;

  const button = target.closest('button[data-week-start]');
  if (!button) return;

  const weekStart = button.getAttribute('data-week-start');
  if (!weekStart) return;

  await loadWeek(weekStart);
});

addForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const formData = new FormData(addForm);

  const payload = {
    projectType: String(formData.get('projectType') || '').trim(),
    projectName: String(formData.get('projectName') || '').trim(),
    workoutDate: String(formData.get('workoutDate') || ''),
    notes: String(formData.get('notes') || '').trim(),
    achieved: formData.get('achieved') === 'on'
  };

  if (!payload.projectType || !payload.projectName || !payload.workoutDate) {
    setStatus('新增失败：类型、名称、日期必填。');
    return;
  }

  const res = await fetch('/api/items', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    setStatus('新增失败，请重试。');
    return;
  }

  addForm.reset();
  setStatus('新增成功。');

  const activeWeek = weekStartInput.value || getWeekStart();
  await loadWeek(activeWeek);
});

loadWeekBtn.addEventListener('click', async () => {
  const weekStart = weekStartInput.value || getWeekStart();
  await loadWeek(weekStart);
});

currentWeekBtn.addEventListener('click', async () => {
  const currentWeek = getWeekStart();
  weekStartInput.value = currentWeek;
  await loadWeek(currentWeek);
});

(async () => {
  const currentWeek = getWeekStart();
  weekStartInput.value = currentWeek;
  await loadWeek(currentWeek);
})();

(async function bootstrap() {
  const currentWeek = getWeekStart();
  weekStartInput.value = currentWeek;
  addForm.elements.workoutDate.value = toIsoDate(new Date());
  await loadWeek(currentWeek);
})();
