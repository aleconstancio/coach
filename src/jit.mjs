import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadDriverBundle } from './drivers.mjs';
import { resolveWorkspace } from './ledger.mjs';

const INTERACTIVE_ROLES = new Set([
  'textbox',
  'combobox',
  'listbox',
  'option',
  'checkbox',
  'radio',
  'button',
  'link',
  'spinbutton',
  'switch',
]);

function safePathSegment(value, label) {
  const raw = String(value ?? '').trim();
  if (!raw || raw === '.' || raw === '..' || raw.includes('..') || /[\\/]/.test(raw)) {
    throw new Error(`Invalid ${label}: "${raw}"`);
  }
  const clean = raw.replace(/[^a-zA-Z0-9._-]+/g, '-');
  if (!clean || clean === '.' || clean === '..') throw new Error(`Invalid ${label}: "${raw}"`);
  return clean;
}

/**
 * Layer-1 Perception: prune Chromium's Accessibility Tree down to interactive
 * form controls and headings so agents save ~80% tokens vs raw HTML/screenshots.
 */
export function pruneAxTree(node, maxNodes = 60) {
  const out = [];
  function walk(n) {
    if (!n || out.length >= maxNodes) return;
    if (INTERACTIVE_ROLES.has(n.role) || (n.role === 'heading' && n.name)) {
      const item = { role: n.role, name: (n.name || '').trim().slice(0, 80) };
      if (n.value !== undefined && n.value !== '') item.value = String(n.value).slice(0, 60);
      if (n.checked !== undefined) item.checked = n.checked;
      if (n.disabled) item.disabled = true;
      if (n.required) item.required = true;
      out.push(item);
    }
    for (const child of n.children || []) walk(child);
  }
  walk(node);
  return out;
}

export function loadPlaybook(workspace, ats) {
  const safeAts = safePathSegment(ats, 'ats');
  const base = { ...(loadDriverBundle(safeAts).selectors || {}) };
  const file = join(resolveWorkspace(workspace), '.coach', 'playbooks', `${safeAts}.json`);
  if (!existsSync(file)) return base;
  try {
    const custom = JSON.parse(readFileSync(file, 'utf8'));
    return { ...base, ...custom };
  } catch {
    return base;
  }
}

export function savePlaybook(workspace, ats, mappings) {
  const safeAts = safePathSegment(ats, 'ats');
  const dir = join(resolveWorkspace(workspace), '.coach', 'playbooks');
  mkdirSync(dir, { recursive: true });
  const merged = { ...loadPlaybook(workspace, safeAts), ...mappings };
  const file = join(dir, `${safeAts}.json`);
  writeFileSync(file, JSON.stringify(merged, null, 2) + '\n', 'utf8');
  return { ats: safeAts, file, mappings: merged };
}

/**
 * Durable Suspend-Resume Checkpoints for long-running HITL pauses.
 */
export function saveCheckpoint(workspace, id, data) {
  const dir = join(resolveWorkspace(workspace), '.coach', 'checkpoints');
  mkdirSync(dir, { recursive: true });
  const safeId = String(id).replace(/[^a-zA-Z0-9._-]+/g, '-');
  const payload = { id: safeId, savedAt: new Date().toISOString(), ...data };
  const file = join(dir, `${safeId}.json`);
  writeFileSync(file, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  return { file, checkpoint: payload };
}

export function loadCheckpoint(workspace, id) {
  const safeId = String(id).replace(/[^a-zA-Z0-9._-]+/g, '-');
  const file = join(resolveWorkspace(workspace), '.coach', 'checkpoints', `${safeId}.json`);
  if (!existsSync(file)) throw new Error(`Checkpoint "${safeId}" not found.`);
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function listCheckpoints(workspace) {
  const dir = join(resolveWorkspace(workspace), '.coach', 'checkpoints');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
}

/**
 * Anti-fatigue HITL Diff: separates routine objective fills from items
 * requiring human eyes (inferred answers, open questions, disclosures, deopts).
 * `pausedBeforeSubmit` is true only when a submit-like control/click was
 * detected or blocked; it is not a blanket flag for every diff.
 */
export function buildHitlDiff({
  autoApplied = [],
  inferred = [],
  openQuestions = [],
  disclosures = [],
  selfHealRequired = [],
  gates = [],
  submitBlocked = false,
}) {
  return {
    autoAppliedCount: autoApplied.length,
    autoAppliedKeys: autoApplied,
    reviewRequired: {
      inferred,
      openQuestions,
      disclosures,
      selfHealRequired,
    },
    needsHumanAttention: inferred.length + openQuestions.length + disclosures.length + selfHealRequired.length + gates.length > 0,
    gates,
    pausedBeforeSubmit: Boolean(submitBlocked),
  };
}
