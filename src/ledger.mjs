import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const LEDGER_FILE = 'coach-ledger.json';

export function resolveWorkspace(wsArg) {
  return resolve(wsArg || process.env.COACH_WORKSPACE || process.cwd());
}

export function ledgerPath(workspace) {
  return join(resolveWorkspace(workspace), LEDGER_FILE);
}

/**
 * Resolve runtime-only sensitive PII (e.g. taxId) from environment or local .env files.
 * Never persisted in coach-ledger.json or engine code.
 */
export function loadVault(workspace) {
  const ws = resolveWorkspace(workspace);
  const envPaths = [join(ws, '.env'), join(ws, 'co', '.env')];
  const vars = { ...process.env };
  for (const p of envPaths) {
    if (!existsSync(p)) continue;
    for (const line of readFileSync(p, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.+?)\s*$/);
      if (m && !vars[m[1]]) vars[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
  return {
    taxId: vars.COACH_TAX_ID || vars.CARREIRA_CPF || '',
    address: vars.COACH_ADDRESS || '',
  };
}

export function createTemplateLedger() {
  return {
    schemaVersion: 1,
    candidate: {
      name: 'Your Name',
      firstName: 'Your',
      lastName: 'Name',
      email: 'you@example.com',
      phone: '+00 00 00000-0000',
      location: 'City, Country · Remote',
      city: 'City',
      state: 'ST',
      country: 'Country',
      linkedin: 'https://www.linkedin.com/in/your-handle/',
      github: 'https://github.com/your-handle',
      website: 'https://your-site.example',
      yearsOfExperience: 0,
    },
    constraints: {
      remoteOnly: false,
      targetCompMin: { currency: 'BRL', clt: 0, pj: 0 },
      languages: ['pt-BR', 'en'],
    },
    capabilities: {
      production: [],
      functional: [],
      neverClaim: [],
    },
    tracks: [
      {
        id: 'default',
        lang: 'en',
        headline: 'Software Engineer',
        summary: 'Concise positioning summary grounded in verifiable production outcomes.',
        competencies: ['Backend Systems', 'Data Pipelines'],
      },
    ],
    experience: [],
    projects: [],
    education: [],
    skillGroups: [],
    stories: [],
    answers: {},
  };
}

export function initLedger(workspace, { force = false } = {}) {
  const ws = resolveWorkspace(workspace);
  mkdirSync(ws, { recursive: true });
  const target = ledgerPath(ws);
  if (existsSync(target) && !force) {
    return { created: false, path: target, reason: 'already_exists' };
  }
  const tpl = createTemplateLedger();
  writeFileSync(target, JSON.stringify(tpl, null, 2) + '\n', 'utf8');
  return { created: true, path: target };
}

export function loadLedger(workspace) {
  const target = ledgerPath(workspace);
  if (!existsSync(target)) {
    throw new Error(`Missing ${LEDGER_FILE} in ${resolveWorkspace(workspace)}. Run "coach init" first.`);
  }
  return JSON.parse(readFileSync(target, 'utf8'));
}

/**
 * Validate schema integrity and verify that neverClaim terms do not leak into
 * public summaries, competencies, experience bullets, projects, or answers.
 */
export function validateLedger(ledger) {
  const errors = [];
  const warnings = [];
  if (!ledger || ledger.schemaVersion !== 1) errors.push('schemaVersion must be 1');
  if (!ledger?.candidate?.name) errors.push('candidate.name is required');
  if (!ledger?.candidate?.email) errors.push('candidate.email is required');
  if (!Array.isArray(ledger?.tracks) || ledger.tracks.length === 0) errors.push('at least one track is required');

  const never = (ledger?.capabilities?.neverClaim || []).map((s) => s.toLowerCase()).filter(Boolean);
  if (never.length > 0) {
    const corpus = [
      ...(ledger.tracks || []).flatMap((t) => [t.headline, t.summary, ...(t.competencies || [])]),
      ...(ledger.experience || []).flatMap((e) => [e.role, ...(e.bullets || [])]),
      ...(ledger.projects || []).map((p) => `${p.name} ${p.tech} ${p.description}`),
      ...(ledger.skillGroups || []).map((g) => `${g.category} ${g.items}`),
    ]
      .join(' \n ')
      .toLowerCase();

    for (const term of never) {
      if (corpus.includes(term)) {
        errors.push(`neverClaim term leaked into ledger profile: "${term}"`);
      }
    }
  }

  if (!Array.isArray(ledger?.stories) || ledger.stories.length === 0) {
    warnings.push('stories[] is empty — add STAR stories for coach prep');
  }
  return { valid: errors.length === 0, errors, warnings };
}
