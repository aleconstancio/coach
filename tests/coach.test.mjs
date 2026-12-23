import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { renderCvHtml, buildCvPdf, exportPublicSnapshot } from '../src/compiler.mjs';
import { buildInterviewPrep, recordDebrief } from '../src/interview.mjs';
import { initLedger, loadLedger, validateLedger } from '../src/ledger.mjs';
import { scoreJob } from '../src/score.mjs';
import { exportMarkdownSummary, importCareerOps, listApplications, upsertApplication } from '../src/store.mjs';
import { detectAts, detectOutcome } from '../src/browser.mjs';
import { loadDriverBundle, readTelemetry, recordDriverOutcome, routeDriver } from '../src/drivers.mjs';
import { buildHitlDiff, listCheckpoints, loadCheckpoint, loadPlaybook, pruneAxTree, saveCheckpoint, savePlaybook } from '../src/jit.mjs';

function makeSyntheticLedger() {
  return {
    schemaVersion: 1,
    candidate: {
      name: 'Ada Lovelace',
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@example.org',
      phone: '+55 11 99999-0000',
      location: 'Remote · UTC-3',
      linkedin: 'https://www.linkedin.com/in/adalovelace/',
      github: 'https://github.com/adalovelace',
      website: 'https://adalovelace.example.org',
    },
    constraints: { remoteOnly: true },
    capabilities: {
      production: ['python', 'sql', 'postgresql', 'airflow', 'go'],
      functional: ['node.js', 'typescript'],
      neverClaim: ['databricks', 'c#'],
    },
    tracks: [
      {
        id: 'data',
        lang: 'en',
        headline: 'Software & Data Engineer',
        summary: 'Built production PostgreSQL and Airflow pipelines.',
        competencies: ['SQL & PostgreSQL', 'Python & Airflow', 'Go Backend Services'],
      },
    ],
    experience: [
      {
        company: 'Analytical Engine Co',
        role: 'Data Engineer',
        location: 'Remote',
        dates: '2023 – Present',
        bullets: ['Migrated 50+ legacy SQL databases into PostgreSQL with automated reconciliation.'],
      },
    ],
    projects: [
      { name: 'NoteG', tech: 'Go, PostgreSQL', description: 'Deterministic verification runtime.' },
    ],
    education: [{ title: 'B.S. Computer Engineering', org: 'Open University', year: '2026' }],
    skillGroups: [{ category: 'Core', items: 'Python, SQL, PostgreSQL, Airflow, Go' }],
    stories: [
      {
        title: 'Legacy ERP cutover',
        tags: ['sql', 'postgresql', 'migration'],
        situation: '50 legacy databases needed zero-downtime migration.',
        action: 'Built idempotent reconciliation checks.',
        result: '100% referential integrity preserved.',
      },
    ],
    answers: {},
  };
}

test('ledger init, validate, and neverClaim leak guard', () => {
  const dir = mkdtempSync(join(tmpdir(), 'coach-test-'));
  try {
    const res = initLedger(dir);
    assert.equal(res.created, true);
    const loaded = loadLedger(dir);
    assert.equal(validateLedger(loaded).valid, true);

    const bad = makeSyntheticLedger();
    bad.tracks[0].summary = 'Expert in Databricks pipelines.';
    const v = validateLedger(bad);
    assert.equal(v.valid, false);
    assert.match(v.errors[0], /neverClaim term leaked/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('scoreJob separates strongMatches, transferableGaps, and hardBlockers', () => {
  const ledger = makeSyntheticLedger();
  const good = scoreJob(ledger, 'Looking for Python, PostgreSQL, Airflow. Nice to have: Databricks.', {
    title: 'Data Engineer',
  });
  assert.equal(good.decision, 'Apply');
  assert.ok(good.strongMatches.includes('postgresql'));
  assert.ok(good.transferableGaps.includes('databricks'));
  assert.deepEqual(good.scamSignals, []);

  const blocked = scoreJob(ledger, 'Experiência obrigatória em C# .NET e presencial only', {
    title: 'Backend C#',
  });
  assert.equal(blocked.decision, 'Skip');
  assert.ok(blocked.hardBlockers.includes('c#/.net mandatory'));
});

test('score antifraude: scam signals force Skip even with a high score, clean JD stays Apply', () => {
  const ledger = makeSyntheticLedger();
  const scam = scoreJob(
    ledger,
    'Vaga Python, SQL, PostgreSQL e Airflow. Pague taxa de inscrição de R$ 199 para se candidatar. Envie seus dados bancários e contato somente pelo WhatsApp.',
    { title: 'Data Engineer' }
  );
  assert.ok(scam.score >= 3.8);
  assert.equal(scam.decision, 'Skip');
  assert.ok(scam.scamSignals.includes('cobranca_taxa'));
  assert.ok(scam.scamSignals.includes('dados_sensiveis'));
  assert.ok(scam.scamSignals.includes('contato_apenas_mensageria'));

  const courseScam = scoreJob(
    ledger,
    'Vaga Python, SQL e PostgreSQL. É obrigatório adquirir curso pago antes da contratação.',
    { title: 'Data Engineer' }
  );
  assert.ok(courseScam.score >= 3.0);
  assert.equal(courseScam.decision, 'Skip');
  assert.ok(courseScam.scamSignals.includes('curso_pago_obrigatorio'));

  const clean = scoreJob(
    ledger,
    'Buscamos pessoa com Python, SQL, PostgreSQL e Airflow para construir pipelines. Sem taxa de inscrição. Diferencial: Databricks.',
    { title: 'Data Engineer' }
  );
  assert.deepEqual(clean.scamSignals, []);
  assert.equal(clean.decision, 'Apply');
});

test('store requires submission evidence for Applied and exports markdown', () => {
  const dir = mkdtempSync(join(tmpdir(), 'coach-store-'));
  try {
    assert.throws(
      () => upsertApplication(dir, { company: 'Acme', role: 'Data Eng', status: 'Applied' }),
      /without confirmation evidence/
    );
    upsertApplication(dir, {
      company: 'Acme',
      role: 'Data Eng',
      status: 'Applied',
      score: 4.3,
      evidence: 'Candidatura enviada #991',
    });
    const list = listApplications(dir);
    assert.equal(list.length, 1);
    assert.equal(list[0].status, 'Applied');
    const md = exportMarkdownSummary(dir);
    assert.match(md, /\| 1 \| Acme \| Data Eng \| Applied \| 4\.3 \|/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('compiler renders dynamic links and builds strict 1-page PDF', () => {
  const dir = mkdtempSync(join(tmpdir(), 'coach-pdf-'));
  try {
    const ledger = makeSyntheticLedger();
    const html = renderCvHtml(ledger, { trackId: 'data' });
    assert.match(html, /href="https:\/\/adalovelace\.example\.org"/);
    assert.match(html, /Ada Lovelace/);
    assert.doesNotMatch(html, /undefined|\[object Object\]/);

    const built = buildCvPdf(dir, ledger, { trackId: 'data' });
    assert.equal(built.pages, 1);
    assert.equal(existsSync(built.pdfPath), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('interview prep and debrief close the Ledger loop', () => {
  const dir = mkdtempSync(join(tmpdir(), 'coach-int-'));
  try {
    const ledger = makeSyntheticLedger();
    const prep = buildInterviewPrep(ledger, {
      company: 'Acme',
      role: 'Data Engineer',
      jdText: 'Need PostgreSQL migration experience and Databricks knowledge.',
    });
    assert.equal(prep.topStories[0].title, 'Legacy ERP cutover');
    assert.equal(prep.gapDefenses[0].gap, 'databricks');

    const deb = recordDebrief(dir, {
      company: 'Acme',
      role: 'Data Engineer',
      outcome: 'passed',
      questions: ['How did you reconcile 50 DBs?'],
      gapsFound: ['cdc'],
    });
    assert.equal(deb.ledgerSuggestions[0].topic, 'cdc');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('detectAts identifies supported boards and CLI executes', () => {
  assert.equal(detectAts('https://empresa.inhire.app/vagas/1'), 'inhire');
  assert.equal(detectAts('https://app.quickin.io/x/jobs/2'), 'quickin');
  const out = execFileSync(process.execPath, ['bin/coach.mjs', 'detect', 'https://job-boards.greenhouse.io/a/jobs/1'], {
    encoding: 'utf8',
  });
  assert.equal(JSON.parse(out).ats, 'greenhouse');
});

test('importCareerOps and exportPublicSnapshot preserve PII boundary', () => {
  const dir = mkdtempSync(join(tmpdir(), 'coach-mig-'));
  try {
    const appsMd = join(dir, 'applications.md');
    writeFileSync(
      appsMd,
      '| 1 | [Acme](reports/1.md) | Data Eng | Applied | 4.5 | 2026-12-01 |\n| 2 | Beta | Backend | Evaluated | 3.8 | 2026-12-02 |\n',
      'utf8'
    );
    const imp = importCareerOps(dir, appsMd);
    assert.equal(imp.imported, 2);
    assert.equal(importCareerOps(dir, appsMd).imported, 0);

    const ledger = makeSyntheticLedger();
    const snapPath = exportPublicSnapshot(dir, ledger);
    const snap = JSON.parse(readFileSync(snapPath, 'utf8'));
    assert.equal(snap.candidate.name, 'Ada Lovelace');
    assert.equal(snap.candidate.email, undefined);
    assert.equal(snap.candidate.phone, undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('JIT helpers: pruneAxTree, playbook cache, checkpoints, and HITL diff', () => {
  const pruned = pruneAxTree({
    role: 'WebArea',
    children: [
      { role: 'generic', name: 'noise', children: [{ role: 'textbox', name: 'Email', required: true }] },
      { role: 'button', name: 'Submit' },
    ],
  });
  assert.deepEqual(pruned, [
    { role: 'textbox', name: 'Email', required: true },
    { role: 'button', name: 'Submit' },
  ]);

  const dir = mkdtempSync(join(tmpdir(), 'coach-jit-'));
  try {
    assert.equal(loadPlaybook(dir, 'inhire').email, 'input[name="email"]');
    savePlaybook(dir, 'inhire', { customField: 'input[name="custom"]' });
    assert.equal(loadPlaybook(dir, 'inhire').customField, 'input[name="custom"]');

    saveCheckpoint(dir, 'vaga-123', { url: 'https://empresa.inhire.app/vagas/1', ats: 'inhire' });
    assert.equal(loadCheckpoint(dir, 'vaga-123').ats, 'inhire');
    assert.equal(listCheckpoints(dir).length, 1);

    const diff = buildHitlDiff({
      autoApplied: ['name', 'email'],
      inferred: [{ key: 'years', value: '5' }],
      gates: ['human_gate_captcha'],
    });
    assert.equal(diff.autoAppliedCount, 2);
    assert.equal(diff.needsHumanAttention, true);
    assert.equal(diff.pausedBeforeSubmit, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('HAL driver registry routes deterministically, discloses progressively, and records telemetry', () => {
  const routed = routeDriver('https://empresa.inhire.app/vagas/999');
  assert.equal(routed.matched, true);
  assert.equal(routed.ats, 'inhire');
  assert.equal(routed.driverId, 'ats-inhire');

  const domRouted = routeDriver('https://custom.jobs/apply', ['.v-field', 'ENVIAR CANDIDATURA']);
  assert.equal(domRouted.matched, true);
  assert.equal(domRouted.ats, 'quickin');

  const bundle = loadDriverBundle('teamtailor');
  assert.equal(bundle.selectors.consentCheckbox, '#candidate_consent_given');
  assert.match(bundle.skillDoc, /422/);

  const dir = mkdtempSync(join(tmpdir(), 'coach-tel-'));
  try {
    recordDriverOutcome(dir, 'inhire', { ok: true, deoptCount: 0 });
    recordDriverOutcome(dir, 'inhire', { ok: false, deoptCount: 2 });
    const tel = readTelemetry(dir);
    assert.equal(tel.inhire.runs, 2);
    assert.equal(tel.inhire.cleanHits, 1);
    assert.equal(tel.inhire.deopts, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('detectOutcome catches /reproved knockout, ats-jobbol routes, and importCareerOps parses date column', () => {
  assert.equal(
    detectOutcome('https://aircompany.gupy.io/candidates/applications/785915024/steps/1/curriculum/reproved', 'Candidatura finalizada!'),
    'rejected_knockout'
  );
  assert.equal(
    detectOutcome('https://aircompany.gupy.io/candidates/applications/785907114/steps/1/curriculum', 'Candidatura finalizada!'),
    'confirmed_applied'
  );
  assert.equal(routeDriver('https://www.jobbol.com.br/candidatura/230618/2163').ats, 'jobbol');

  const ledger = makeSyntheticLedger();
  ledger.sectionLabels = { skills: 'Competências & Didática' };
  const customHtml = renderCvHtml(ledger, { trackId: 'data' });
  assert.match(customHtml, /Competências &amp; Didática/);

  const dir = mkdtempSync(join(tmpdir(), 'coach-datecol-'));
  try {
    const appsMd = join(dir, 'applications.md');
    writeFileSync(
      appsMd,
      '| 185 | 2026-12-15 | AIR COMPANY | Power BI Data Analyst | - | Rejected | cv/x.pdf |\n',
      'utf8'
    );
    importCareerOps(dir, appsMd);
    const list = listApplications(dir);
    assert.equal(list[0].company, 'AIR COMPANY');
    assert.equal(list[0].role, 'Power BI Data Analyst');
    assert.equal(list[0].status, 'Rejected');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
