const express = require('express');
const path = require('path');
const Database = require('better-sqlite3');

const app = express();
const PORT = process.env.PORT || 3000;

const dbPath = path.join(__dirname, 'workout.db');
const db = new Database(dbPath);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS workouts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      week_start TEXT NOT NULL,
      project_type TEXT NOT NULL,
      project_name TEXT NOT NULL,
      workout_date TEXT NOT NULL,
      achieved INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_workouts_week_start ON workouts (week_start);
    CREATE INDEX IF NOT EXISTS idx_workouts_workout_date ON workouts (workout_date);
  `);
}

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

function isValidDateInput(dateLike) {
  const parsed = parseDateInput(dateLike);
  return !Number.isNaN(parsed.getTime());
}

function getWeekStart(dateLike) {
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

function generateTemplateForWeek(weekStart) {
  return [
    {
      projectType: '上肢',
      projectName: '俯卧撑',
      workoutDate: addDays(weekStart, 0),
      notes: '目标: 3 组 x 12 次'
    },
    {
      projectType: '下肢',
      projectName: '深蹲',
      workoutDate: addDays(weekStart, 1),
      notes: '目标: 3 组 x 15 次'
    },
    {
      projectType: '核心',
      projectName: '平板支撑',
      workoutDate: addDays(weekStart, 2),
      notes: '目标: 3 组 x 45 秒'
    },
    {
      projectType: '有氧',
      projectName: '慢跑',
      workoutDate: addDays(weekStart, 4),
      notes: '目标: 20-30 分钟'
    },
    {
      projectType: '拉伸',
      projectName: '全身拉伸',
      workoutDate: addDays(weekStart, 6),
      notes: '训练后 10 分钟'
    }
  ];
}

function ensureWeekPlan(weekStart) {
  const countStmt = db.prepare('SELECT COUNT(*) AS count FROM workouts WHERE week_start = ?');
  const { count } = countStmt.get(weekStart);

  if (count > 0) {
    return;
  }

  const now = new Date().toISOString();
  const insert = db.prepare(`
    INSERT INTO workouts (
      week_start,
      project_type,
      project_name,
      workout_date,
      achieved,
      notes,
      created_at,
      updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const transaction = db.transaction((items) => {
    for (const item of items) {
      insert.run(
        weekStart,
        item.projectType,
        item.projectName,
        item.workoutDate,
        0,
        item.notes || '',
        now,
        now
      );
    }
  });

  transaction(generateTemplateForWeek(weekStart));
}

function listWeekItems(weekStart) {
  const stmt = db.prepare(`
    SELECT
      id,
      week_start AS weekStart,
      project_type AS projectType,
      project_name AS projectName,
      workout_date AS workoutDate,
      achieved,
      notes,
      created_at AS createdAt,
      updated_at AS updatedAt
    FROM workouts
    WHERE week_start = ?
    ORDER BY workout_date ASC, id ASC
  `);
  return stmt.all(weekStart).map((row) => ({
    ...row,
    achieved: Boolean(row.achieved)
  }));
}

function getWeekSummary(weekStart) {
  const stats = db
    .prepare(
      `
      SELECT
        COUNT(*) AS total,
        COALESCE(SUM(achieved), 0) AS achieved,
        COUNT(DISTINCT workout_date) AS activeDays
      FROM workouts
      WHERE week_start = ?
    `
    )
    .get(weekStart);

  const topType = db
    .prepare(
      `
      SELECT
        project_type AS projectType,
        COUNT(*) AS count
      FROM workouts
      WHERE week_start = ?
      GROUP BY project_type
      ORDER BY count DESC, project_type ASC
      LIMIT 1
    `
    )
    .get(weekStart);

  return {
    weekStart,
    weekEnd: addDays(weekStart, 6),
    total: stats.total,
    achieved: stats.achieved,
    activeDays: stats.activeDays,
    completionRate: stats.total ? stats.achieved / stats.total : 0,
    topType: topType ? topType.projectType : null,
    topTypeCount: topType ? topType.count : 0
  };
}

app.get('/api/current-week', (req, res) => {
  const weekStart = getWeekStart(new Date());
  ensureWeekPlan(weekStart);
  res.json({ weekStart, items: listWeekItems(weekStart) });
});

app.get('/api/weeks/:weekStart/items', (req, res) => {
  const requestedWeek = req.params.weekStart;
  if (!isValidDateInput(requestedWeek)) {
    return res.status(400).json({ error: 'Invalid weekStart date.' });
  }

  const weekStart = getWeekStart(requestedWeek);
  ensureWeekPlan(weekStart);
  return res.json({ weekStart, items: listWeekItems(weekStart) });
});

app.get('/api/weeks/summary', (req, res) => {
  const rawLimit = Number(req.query.limit || 8);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 24) : 8;
  const exclude = req.query.exclude;

  if (exclude && !isValidDateInput(exclude)) {
    return res.status(400).json({ error: 'Invalid exclude date.' });
  }

  const weekStarts = db
    .prepare(
      `
      SELECT week_start AS weekStart
      FROM workouts
      GROUP BY week_start
      ORDER BY week_start DESC
      LIMIT ?
    `
    )
    .all(limit + 1)
    .map((row) => row.weekStart);

  const normalizedExclude = exclude ? getWeekStart(exclude) : null;
  const filtered = weekStarts.filter((weekStart) => weekStart !== normalizedExclude);
  const summaries = filtered.slice(0, limit).map((weekStart) => getWeekSummary(weekStart));

  return res.json({ weeks: summaries });
});

app.post('/api/weeks/:weekStart/generate', (req, res) => {
  const requestedWeek = req.params.weekStart;
  if (!isValidDateInput(requestedWeek)) {
    return res.status(400).json({ error: 'Invalid weekStart date.' });
  }

  const weekStart = getWeekStart(requestedWeek);
  ensureWeekPlan(weekStart);
  return res.json({ weekStart, items: listWeekItems(weekStart) });
});

app.post('/api/items', (req, res) => {
  const {
    projectType,
    projectName,
    workoutDate,
    achieved = false,
    notes = ''
  } = req.body;

  if (!projectType || !projectName || !workoutDate) {
    return res.status(400).json({ error: 'projectType, projectName, workoutDate are required.' });
  }

  if (!isValidDateInput(workoutDate)) {
    return res.status(400).json({ error: 'Invalid workoutDate.' });
  }

  const weekStart = getWeekStart(workoutDate);
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO workouts (
      week_start,
      project_type,
      project_name,
      workout_date,
      achieved,
      notes,
      created_at,
      updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const result = stmt.run(
    weekStart,
    projectType,
    projectName,
    workoutDate,
    achieved ? 1 : 0,
    notes,
    now,
    now
  );

  const inserted = db.prepare(`
    SELECT
      id,
      week_start AS weekStart,
      project_type AS projectType,
      project_name AS projectName,
      workout_date AS workoutDate,
      achieved,
      notes,
      created_at AS createdAt,
      updated_at AS updatedAt
    FROM workouts
    WHERE id = ?
  `).get(result.lastInsertRowid);

  return res.status(201).json({ ...inserted, achieved: Boolean(inserted.achieved) });
});

app.put('/api/items/:id', (req, res) => {
  const id = Number(req.params.id);
  const {
    projectType,
    projectName,
    workoutDate,
    achieved = false,
    notes = ''
  } = req.body;

  if (!id || !projectType || !projectName || !workoutDate) {
    return res.status(400).json({ error: 'id, projectType, projectName, workoutDate are required.' });
  }

  if (!isValidDateInput(workoutDate)) {
    return res.status(400).json({ error: 'Invalid workoutDate.' });
  }

  const weekStart = getWeekStart(workoutDate);
  const now = new Date().toISOString();

  const stmt = db.prepare(`
    UPDATE workouts
    SET
      week_start = ?,
      project_type = ?,
      project_name = ?,
      workout_date = ?,
      achieved = ?,
      notes = ?,
      updated_at = ?
    WHERE id = ?
  `);

  const result = stmt.run(
    weekStart,
    projectType,
    projectName,
    workoutDate,
    achieved ? 1 : 0,
    notes,
    now,
    id
  );

  if (result.changes === 0) {
    return res.status(404).json({ error: 'Item not found.' });
  }

  const updated = db.prepare(`
    SELECT
      id,
      week_start AS weekStart,
      project_type AS projectType,
      project_name AS projectName,
      workout_date AS workoutDate,
      achieved,
      notes,
      created_at AS createdAt,
      updated_at AS updatedAt
    FROM workouts
    WHERE id = ?
  `).get(id);

  return res.json({ ...updated, achieved: Boolean(updated.achieved) });
});

app.patch('/api/items/:id/achieved', (req, res) => {
  const id = Number(req.params.id);
  const { achieved } = req.body;

  if (!id || typeof achieved !== 'boolean') {
    return res.status(400).json({ error: 'id and achieved(boolean) are required.' });
  }

  const now = new Date().toISOString();
  const stmt = db.prepare(`
    UPDATE workouts
    SET achieved = ?, updated_at = ?
    WHERE id = ?
  `);

  const result = stmt.run(achieved ? 1 : 0, now, id);
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Item not found.' });
  }

  const updated = db.prepare(`
    SELECT
      id,
      week_start AS weekStart,
      project_type AS projectType,
      project_name AS projectName,
      workout_date AS workoutDate,
      achieved,
      notes,
      created_at AS createdAt,
      updated_at AS updatedAt
    FROM workouts
    WHERE id = ?
  `).get(id);

  return res.json({ ...updated, achieved: Boolean(updated.achieved) });
});

initDb();

app.listen(PORT, () => {
  console.log(`Workout planner is running at http://localhost:${PORT}`);
});
