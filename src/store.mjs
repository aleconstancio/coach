import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveWorkspace } from './ledger.mjs';

export const STATES = [
  'Evaluated',
  'Applied',
  'Responded',
  'Assessment',
  'Interview',
  'Offer',
  'Rejected',
  'Discarded',
];

function stateDir(workspace) {
  const dir = join(resolveWorkspace(workspace), '.coach');
  mkdirSync(dir, { recursive: true });
  return dir;
}

function readJsonl(file) {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function writeJsonl(file, rows) {
  const body = rows.map((r) => JSON.stringify(r)).join('\n');
  writeFileSync(file, body ? body + '\n' : '', 'utf8');
}

export function listApplications(workspace) {
  return readJsonl(join(stateDir(workspace), 'applications.jsonl'));
}

/**
 * Upsert an application record. Partial updates preserve existing fields.
 * Enforces non-empty submission evidence when transitioning to Applied so
 * agents cannot record unverified submissions. Existing evidence counts only
 * when no new evidence is supplied.
 */
export function upsertApplication(workspace, entry = {}) {
  const file = join(stateDir(workspace), 'applications.jsonl');
  const rows = readJsonl(file);
  const now = new Date().toISOString().slice(0, 10);
  const idx = rows.findIndex(
    (r) =>
      (entry.id !== undefined && r.id === entry.id) ||
      (entry.company !== undefined && entry.role !== undefined && r.company === entry.company && r.role === entry.role)
  );
  const existing = idx >= 0 ? rows[idx] : null;

  const status = entry.status !== undefined ? entry.status : existing?.status || 'Evaluated';
  if (!STATES.includes(status)) {
    throw new Error(`Invalid status "${status}". Expected one of: ${STATES.join(', ')}`);
  }
  const evidence = entry.evidence !== undefined ? entry.evidence : existing?.evidence || '';
  if (status === 'Applied' && !(typeof evidence === 'string' && evidence.trim())) {
    throw new Error('Cannot set status=Applied without confirmation evidence (--evidence).');
  }

  if (existing) {
    const patch = {};
    for (const [key, value] of Object.entries(entry)) {
      if (value !== undefined) patch[key] = value;
    }
    patch.status = status;
    rows[idx] = { ...existing, ...patch, updatedAt: now };
    writeJsonl(file, rows);
    return { action: 'updated', record: rows[idx] };
  }

  const nextId = rows.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0) + 1;
  const record = {
    id: entry.id !== undefined ? entry.id : nextId,
    company: entry.company,
    role: entry.role,
    url: entry.url ?? '',
    channel: entry.channel ?? 'generic',
    track: entry.track ?? 'default',
    score: entry.score ?? null,
    status,
    evidence,
    createdAt: now,
    updatedAt: now,
  };
  appendFileSync(file, JSON.stringify(record) + '\n', 'utf8');
  return { action: 'created', record };
}

export function appendDebrief(workspace, debrief) {
  const file = join(stateDir(workspace), 'debriefs.jsonl');
  const record = {
    ts: new Date().toISOString(),
    company: debrief.company,
    role: debrief.role,
    outcome: debrief.outcome || 'pending',
    questions: debrief.questions || [],
    gapsFound: debrief.gapsFound || [],
    ledgerSuggestions: debrief.ledgerSuggestions || [],
  };
  appendFileSync(file, JSON.stringify(record) + '\n', 'utf8');
  return record;
}

export function exportMarkdownSummary(workspace) {
  const rows = listApplications(workspace);
  const header = [
    '# COACH Pipeline Snapshot',
    '',
    '| # | Company | Role | Status | Score | Channel | Updated |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ];
  const lines = rows.map(
    (r) => `| ${r.id} | ${r.company} | ${r.role} | ${r.status} | ${r.score ?? '-'} | ${r.channel} | ${r.updatedAt} |`
  );
  return [...header, ...lines, ''].join('\n');
}

/**
 * Import legacy applications.md rows into .coach/applications.jsonl.
 * Idempotent by (id) or (company, role). Legacy Applied rows are downgraded
 * to Evaluated because no verifiable confirmation evidence exists.
 */
export function importCareerOps(workspace, appsMdPath) {
  const raw = readFileSync(appsMdPath, 'utf8');
  const file = join(stateDir(workspace), 'applications.jsonl');
  const existing = readJsonl(file);
  const seen = new Set(existing.map((r) => `${r.id}::${r.company}::${r.role}`));
  let imported = 0;

  for (const line of raw.split(/\r?\n/)) {
    if (!line.startsWith('|')) continue;
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length < 5 || !/^\d+$/.test(cells[0])) continue;
    const id = Number(cells[0]);
    const clean = (s) => s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim();
    const hasDateCol = /^\d{4}-\d{2}-\d{2}$/.test(cells[1]);
    const company = clean(hasDateCol ? cells[2] : cells[1]);
    const role = clean(hasDateCol ? cells[3] : cells[2]);
    const colA = hasDateCol ? cells[4] : cells[3];
    const colB = hasDateCol ? cells[5] : cells[4];
    const rawScore = Number(colA);
    const hasScoreFirst = STATES.includes(colB) && !STATES.includes(colA);
    const status = hasScoreFirst ? colB : colA;
    const score = hasScoreFirst ? (Number.isNaN(rawScore) ? null : rawScore) : (Number.isNaN(Number(colB)) ? null : Number(colB));
    const normalizedStatus = STATES.includes(status) ? status : 'Evaluated';
    const safeStatus = normalizedStatus === 'Applied' ? 'Evaluated' : normalizedStatus;
    const key = `${id}::${company}::${role}`;
    if (seen.has(key) || !company || !role) continue;

    existing.push({
      id,
      company,
      role,
      url: '',
      channel: 'career-ops-import',
      track: 'default',
      score,
      status: safeStatus,
      evidence: '',
      createdAt: new Date().toISOString().slice(0, 10),
      updatedAt: new Date().toISOString().slice(0, 10),
    });
    seen.add(key);
    imported++;
  }
  writeJsonl(file, existing);
  return { imported, total: existing.length, file };
}
