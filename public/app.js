const weekStartInput = document.getElementById('weekStartInput');
const loadWeekBtn = document.getElementById('loadWeekBtn');
const currentWeekBtn = document.getElementById('currentWeekBtn');
const addForm = document.getElementById('addForm');
const itemsBody = document.getElementById('itemsBody');
const statusEl = document.getElementById('status');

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

function setStatus(message) {
  statusEl.textContent = message;
}

async function fetchWeek(weekStart) {
  const res = await fetch(`/api/weeks/${weekStart}/items`);
  if (!res.ok) throw new Error('加载失败');
  return res.json();
}

async function loadWeek(weekStart) {
  setStatus('加载中...');
  const data = await fetchWeek(weekStart);
  weekStartInput.value = data.weekStart;
  renderRows(data.items);
  setStatus(`已加载 ${data.weekStart} 这一周，共 ${data.items.length} 条。`);
}

function rowTemplate(item) {
  return `
    <tr data-id="${item.id}">
      <td><input class="row-input" name="projectType" value="${escapeHtml(item.projectType)}" /></td>
      <td><input class="row-input" name="projectName" value="${escapeHtml(item.projectName)}" /></td>
      <td><input class="row-input" name="workoutDate" type="date" value="${item.workoutDate}" /></td>
      <td><input class="check-ok" name="achieved" type="checkbox" ${item.achieved ? 'checked' : ''} /></td>
      <td><input class="row-input inline-note" name="notes" value="${escapeHtml(item.notes || '')}" /></td>
      <td><button class="save-btn" type="button">保存</button></td>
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

function collectRowData(tr) {
  return {
    id: Number(tr.dataset.id),
    projectType: tr.querySelector('input[name="projectType"]').value.trim(),
    projectName: tr.querySelector('input[name="projectName"]').value.trim(),
    workoutDate: tr.querySelector('input[name="workoutDate"]').value,
    achieved: tr.querySelector('input[name="achieved"]').checked,
    notes: tr.querySelector('input[name="notes"]').value.trim()
  };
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
  if (target.name !== 'achieved') return;

  const tr = target.closest('tr');
  if (!tr) return;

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

(async function bootstrap() {
  const currentWeek = getWeekStart();
  weekStartInput.value = currentWeek;
  addForm.elements.workoutDate.value = toIsoDate(new Date());
  await loadWeek(currentWeek);
})();
