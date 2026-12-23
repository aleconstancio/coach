import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { findTerms } from './text.mjs';

export const LEDGER_FILE = 'coach-ledger.json';

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const nonEmptyString = (v) => typeof v === 'string' && v.trim().length > 0;

const PII_RULES = [
  { key: 'cpf', re: /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b|\bcpf\b/i },
  { key: 'rg', re: /\brg\b/i },
  { key: 'senha', re: /\b(?:senha|password)\b/i },
  { key: 'dados_bancarios', re: /\bcart[aã]o\s+(?:de\s+)?cr[eé]dito\b|\bdados\s+banc[aá]rios?\b/i },
];

function collectStrings(value, path, out = []) {
  if (typeof value === 'string') {
    out.push({ path, value });
  } else if (Array.isArray(value)) {
    value.forEach((item, idx) => collectStrings(item, `${path}[${idx}]`, out));
  } else if (isPlainObject(value)) {
    for (const [key, item] of Object.entries(value)) {
      collectStrings(item, path ? `${path}.${key}` : key, out);
    }
  }
  return out;
}

export function publicCorpus(ledger) {
  const parts = [];
  const push = (v) => {
    if (typeof v === 'string') parts.push(v);
  };
  const pushArray = (arr) => {
    if (Array.isArray(arr)) arr.forEach((x) => typeof x === 'string' && parts.push(x));
  };

  if (isPlainObject(ledger.candidate)) {
    for (const key of ['name', 'firstName', 'lastName', 'location', 'city', 'state', 'country', 'website', 'linkedin', 'github']) {
      push(ledger.candidate[key]);
    }
  }
  if (Array.isArray(ledger.tracks)) {
    for (const track of ledger.tracks) {
      if (!isPlainObject(track)) continue;
      push(track.headline);
      push(track.summary);
      pushArray(track.competencies);
    }
  }
  if (Array.isArray(ledger.experience)) {
    for (const exp of ledger.experience) {
      if (!isPlainObject(exp)) continue;
      for (const key of ['company', 'role', 'location', 'dates', 'subrole']) push(exp[key]);
      pushArray(exp.bullets);
    }
  }
  if (Array.isArray(ledger.projects)) {
    for (const project of ledger.projects) {
      if (!isPlainObject(project)) continue;
      for (const key of ['name', 'tech', 'description']) push(project[key]);
    }
  }
  if (Array.isArray(ledger.education)) {
    for (const edu of ledger.education) {
      if (!isPlainObject(edu)) continue;
      for (const key of ['title', 'org', 'year']) push(edu[key]);
    }
  }
  if (Array.isArray(ledger.skillGroups)) {
    for (const group of ledger.skillGroups) {
      if (!isPlainObject(group)) continue;
      for (const key of ['category', 'items']) push(group[key]);
    }
  }
  if (Array.isArray(ledger.stories)) {
    for (const story of ledger.stories) {
      if (!isPlainObject(story)) continue;
      for (const key of ['title', 'situation', 'action', 'result']) push(story[key]);
      pushArray(story.tags);
    }
  }
  if (isPlainObject(ledger.answers)) {
    for (const answer of Object.values(ledger.answers)) {
      if (!isPlainObject(answer)) continue;
      for (const key of ['question', 'answer', 'scope']) push(answer[key]);
    }
  }
  return parts.join('\n');
}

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
    taxId: vars.COACH_TAX_ID || '',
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
 * Validate schema integrity, PII boundaries, and verify that neverClaim terms
 * do not leak into public summaries, competencies, experience, projects,
 * education, skill groups, stories, answers, or candidate fields.
 */
export function validateLedger(ledger) {
  const errors = [];
  const warnings = [];
  if (!isPlainObject(ledger)) {
    return { valid: false, errors: ['ledger must be an object'], warnings };
  }
  if (ledger.schemaVersion !== 1) errors.push('schemaVersion must be 1');

  const cand = ledger.candidate;
  if (!isPlainObject(cand)) {
    errors.push('candidate must be an object');
  } else {
    if (!nonEmptyString(cand.name)) errors.push('candidate.name is required');
    if (!nonEmptyString(cand.email)) errors.push('candidate.email is required');
  }

  const constraints = ledger.constraints;
  if (!isPlainObject(constraints)) {
    errors.push('constraints must be an object');
  } else {
    if (constraints.remoteOnly !== undefined && typeof constraints.remoteOnly !== 'boolean') {
      errors.push('constraints.remoteOnly must be a boolean');
    }
    if (constraints.languages !== undefined && !Array.isArray(constraints.languages)) {
      errors.push('constraints.languages must be an array');
    }
  }

  const caps = ledger.capabilities;
  if (!isPlainObject(caps)) {
    errors.push('capabilities must be an object');
  } else {
    for (const key of ['production', 'functional', 'neverClaim']) {
      if (!Array.isArray(caps[key])) {
        errors.push(`capabilities.${key} must be an array`);
      } else if (caps[key].some((x) => typeof x !== 'string')) {
        errors.push(`capabilities.${key} must contain strings`);
      }
    }
  }

  for (const field of ['experience', 'projects', 'education', 'skillGroups', 'stories']) {
    if (!Array.isArray(ledger[field])) {
      errors.push(`${field} must be an array`);
    } else if (ledger[field].some((entry) => !isPlainObject(entry))) {
      errors.push(`${field} entries must be objects`);
    }
  }

  if (!Array.isArray(ledger.tracks) || ledger.tracks.length === 0) {
    errors.push('at least one track is required');
  } else {
    ledger.tracks.forEach((track, idx) => {
      if (!isPlainObject(track)) {
        errors.push(`tracks[${idx}] must be an object`);
        return;
      }
      if (!nonEmptyString(track.id)) errors.push(`tracks[${idx}].id is required`);
      if (!nonEmptyString(track.headline)) errors.push(`tracks[${idx}].headline is required`);
      if (!nonEmptyString(track.summary)) errors.push(`tracks[${idx}].summary is required`);
      if (track.competencies !== undefined && !Array.isArray(track.competencies)) {
        errors.push(`tracks[${idx}].competencies must be an array`);
      }
    });
  }

  if (!isPlainObject(ledger.answers)) {
    errors.push('answers must be an object map keyed by normalized question');
  } else {
    for (const [key, entry] of Object.entries(ledger.answers)) {
      if (!isPlainObject(entry)) {
        errors.push(`answers.${key} must be an object`);
        continue;
      }
      if (!nonEmptyString(entry.question)) errors.push(`answers.${key}.question must be a non-empty string`);
      if (typeof entry.answer !== 'string') errors.push(`answers.${key}.answer must be a string`);
      if (entry.scope !== undefined && typeof entry.scope !== 'string') {
        errors.push(`answers.${key}.scope must be a string`);
      }
      if (entry.updatedAt !== undefined && typeof entry.updatedAt !== 'string') {
        errors.push(`answers.${key}.updatedAt must be a string`);
      }
    }
  }

  const never = Array.isArray(caps?.neverClaim)
    ? caps.neverClaim.filter((term) => nonEmptyString(term))
    : [];
  if (never.length > 0) {
    const corpus = publicCorpus(ledger);
    for (const term of findTerms(corpus, never)) {
      errors.push(`neverClaim term leaked into ledger profile: "${term}"`);
    }
  }

  for (const { path, value } of collectStrings(ledger, 'ledger')) {
    for (const rule of PII_RULES) {
      if (rule.re.test(value)) {
        errors.push(`sensitive PII detected in ledger field ${path} (${rule.key})`);
      }
    }
  }

  if (Array.isArray(ledger.stories) && ledger.stories.length === 0) {
    warnings.push('stories[] is empty — add STAR stories for coach prep');
  }
  return { valid: errors.length === 0, errors, warnings };
}
