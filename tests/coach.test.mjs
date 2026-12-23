import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { renderCvHtml, buildCvPdf, exportPublicSnapshot, extractVisibleText, resolveChromiumExecutable } from '../src/compiler.mjs';
import { buildInterviewPrep, recordDebrief } from '../src/interview.mjs';
import { initLedger, loadLedger, loadVault, validateLedger } from '../src/ledger.mjs';
import { findScamSignals, scoreJob } from '../src/score.mjs';
import { findTerms, termMatches } from '../src/text.mjs';
import { exportMarkdownSummary, importCareerOps, listApplications, upsertApplication } from '../src/store.mjs';
import {
  actOnForm,
  cdpAxNodesToPruned,
  detectAts,
  detectGates,
  detectOutcome,
  inspectForm,
  isSamePageUrl,
  isSensitivePiiField,
  isSubmitLike,
  normalizeCdpAxNodes,
  normalizePageUrl,
  prepareSessionDir,
  writeSessionFile,
} from '../src/browser.mjs';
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
    const imported = listApplications(dir);
    assert.equal(imported[0].status, 'Evaluated');
    assert.equal(imported[0].evidence, '');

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

    assert.throws(() => loadPlaybook(dir, '../evil'), /Invalid ats/);
    assert.throws(() => savePlaybook(dir, '../evil', { a: 'b' }), /Invalid ats/);

    const diff = buildHitlDiff({
      autoApplied: ['name', 'email'],
      inferred: [{ key: 'years', value: '5' }],
      gates: ['human_gate_captcha'],
    });
    assert.equal(diff.autoAppliedCount, 2);
    assert.equal(diff.needsHumanAttention, true);
    assert.equal(diff.pausedBeforeSubmit, false);
    const submitDiff = buildHitlDiff({
      openQuestions: [{ key: 'submit', reason: 'submit_requires_human' }],
      submitBlocked: true,
    });
    assert.equal(submitDiff.pausedBeforeSubmit, true);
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
  assert.equal(
    detectOutcome('https://empresa.example/vagas/1', 'Após a candidatura enviada, você receberá um e-mail de confirmação.'),
    'in_progress'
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

test('text helpers match whole terms including symbols and CJK without false positives', () => {
  assert.equal(termMatches('JavaScript', 'java'), false);
  assert.equal(termMatches('Java 17', 'java'), true);
  assert.equal(termMatches('good algorithms', 'go'), false);
  assert.equal(termMatches('Go Backend', 'go'), true);
  assert.equal(termMatches('C#', 'c#'), true);
  assert.equal(termMatches('C++', 'c++'), true);
  assert.equal(termMatches('Node.js', 'node.js'), true);
  assert.equal(termMatches('React Native', 'react native'), true);
  assert.equal(termMatches('開発者', '開発'), false);
  assert.equal(termMatches('開発', '開発'), true);
  assert.deepEqual(findTerms('Java 17, C#, C++, Node.js, React Native', ['java', 'c#', 'c++', 'node.js', 'react native', 'go']), [
    'java',
    'c#',
    'c++',
    'node.js',
    'react native',
  ]);

  const ledger = makeSyntheticLedger();
  ledger.capabilities.production = ['go', 'java', 'c#', 'c++', 'node.js', 'react native'];
  const scored = scoreJob(ledger, 'good algorithms JavaScript C# C++ Node.js React Native Java 17', {
    title: 'Engineer',
  });
  assert.ok(!scored.strongMatches.includes('go'));
  for (const skill of ['java', 'c#', 'c++', 'node.js', 'react native']) {
    assert.ok(scored.strongMatches.includes(skill), `missing ${skill}`);
  }
});

test('ledger validation is robust for malformed shapes, answers map, neverClaim scope, and PII', () => {
  assert.equal(validateLedger(null).valid, false);
  assert.equal(validateLedger([]).valid, false);
  assert.doesNotThrow(() => validateLedger({ schemaVersion: 1, candidate: null, capabilities: null, tracks: [null] }));
  assert.equal(validateLedger({ schemaVersion: 1, candidate: null, capabilities: null, tracks: [null] }).valid, false);

  const arrAnswers = makeSyntheticLedger();
  arrAnswers.answers = [];
  const arrRes = validateLedger(arrAnswers);
  assert.equal(arrRes.valid, false);
  assert.ok(arrRes.errors.some((e) => /answers must be an object map/.test(e)));

  const badAnswer = makeSyntheticLedger();
  badAnswer.answers = { inicio: { question: '', answer: 30 } };
  const badAnswerRes = validateLedger(badAnswer);
  assert.equal(badAnswerRes.valid, false);
  assert.ok(badAnswerRes.errors.some((e) => /question must be/.test(e)));
  assert.ok(badAnswerRes.errors.some((e) => /answer must be/.test(e)));

  const demo = JSON.parse(readFileSync('examples/demo/coach-ledger.json', 'utf8'));
  assert.equal(demo.answers && !Array.isArray(demo.answers) && typeof demo.answers === 'object', true);
  assert.equal(validateLedger(demo).valid, true);

  for (const leak of [
    (l) => (l.education[0].title = 'Java Bootcamp'),
    (l) => (l.stories[0].result = 'Wrote Java services.'),
    (l) => (l.answers = { java: { question: 'Java?', answer: 'Sim, Java' } }),
  ]) {
    const ledger = makeSyntheticLedger();
    ledger.capabilities.neverClaim = ['java'];
    leak(ledger);
    const res = validateLedger(ledger);
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => /neverClaim term leaked/.test(e)));
  }

  const jsLedger = makeSyntheticLedger();
  jsLedger.capabilities.neverClaim = ['java'];
  jsLedger.experience[0].bullets.push('Built JavaScript dashboards.');
  assert.equal(validateLedger(jsLedger).valid, true);

  const cpfLedger = makeSyntheticLedger();
  cpfLedger.experience[0].bullets.push('CPF: 000.111.222-33');
  const cpfRes = validateLedger(cpfLedger);
  assert.equal(cpfRes.valid, false);
  assert.ok(cpfRes.errors.some((e) => /sensitive PII detected.*cpf/.test(e)));

  const ansCpf = makeSyntheticLedger();
  ansCpf.answers = { doc: { question: 'Documento?', answer: 'CPF 000.111.222-33' } };
  assert.equal(validateLedger(ansCpf).valid, false);

  const normalPhone = makeSyntheticLedger();
  normalPhone.candidate.phone = '+55 11 90000-0000';
  assert.equal(validateLedger(normalPhone).valid, true);
});

test('loadVault reads COACH_TAX_ID from local env without persisting ledger data', () => {
  const dir = mkdtempSync(join(tmpdir(), 'coach-vault-'));
  try {
    writeFileSync(join(dir, '.env'), 'COACH_TAX_ID=000.111.222-33\nCOACH_ADDRESS=Rua Exemplo 1\n', 'utf8');
    const vault = loadVault(dir);
    assert.equal(vault.taxId, '000.111.222-33');
    assert.equal(vault.address, 'Rua Exemplo 1');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('scam signals lint legitimate security copy, fee negation, and collection context', () => {
  assert.deepEqual(
    findScamSignals('Vaga backend Python. Requisitos: autenticação, senha e conta de usuários; banco PostgreSQL.'),
    []
  );
  assert.ok(findScamSignals('Treinamento gratuito; pague a taxa de inscrição para se candidatar.').includes('cobranca_taxa'));
  assert.deepEqual(findScamSignals('Não há cobrança de taxa.'), []);
  assert.deepEqual(findScamSignals('Não há cobrança de taxa de inscrição.'), []);
  assert.deepEqual(findScamSignals('Sem taxa de inscrição. Curso gratuito. Convidamos para entrevista.'), []);
  assert.ok(findScamSignals('Envie seus dados bancários para se candidatar.').includes('dados_sensiveis'));
  assert.ok(findScamSignals('Para continuar, informe sua senha e os dados do cartão.').includes('dados_sensiveis'));
  assert.deepEqual(findScamSignals('Senha com hash e autenticação de usuários são tratadas no backend.'), []);
});

test('PII and submit classification helpers are conservative and precise', () => {
  for (const [key, hint] of [
    ['taxId', 'input[name="document.value"]'],
    ['cpf', 'Informe seu CPF'],
    ['rg', 'Número do RG'],
    ['documento', 'Documento de identidade'],
    ['address', 'Endereço completo'],
    ['', 'Endereço residencial'],
    ['cep', 'CEP'],
    ['password', 'Senha'],
  ]) {
    assert.equal(isSensitivePiiField(key, hint), true, `${key}/${hint}`);
  }
  for (const [key, hint] of [
    ['email', 'Endereço de e-mail'],
    ['', 'E-mail'],
    ['city', 'Cidade'],
    ['phone', 'Telefone'],
    ['linkedin', 'LinkedIn'],
    ['name', 'Nome completo'],
  ]) {
    assert.equal(isSensitivePiiField(key, hint), false, `${key}/${hint}`);
  }

  for (const submit of [
    { text: 'Enviar candidatura' },
    { text: 'Enviar inscrição' },
    { text: 'Finalizar' },
    { text: 'Concluir' },
    { text: 'Aplicar agora' },
    { text: 'Send application' },
    { text: 'Apply now' },
    { selector: 'button[type="submit"]' },
    { tag: 'input', type: 'submit' },
  ]) {
    assert.equal(isSubmitLike(submit), true, JSON.stringify(submit));
  }
  for (const nonSubmit of [
    { text: 'Continuar' },
    { text: 'Aceitar cookies' },
    { text: 'Salvar e continuar' },
    { text: 'Voltar' },
    { selector: 'button.continuar', type: 'button', text: 'Continuar' },
  ]) {
    assert.equal(isSubmitLike(nonSubmit), false, JSON.stringify(nonSubmit));
  }
});

test('gate detection shares specific signals and avoids text false positives', () => {
  assert.equal(detectGates({ text: 'Promoção: volte em um momento!', url: 'https://empresa.example/vagas/1', title: 'Vaga' }).gateState, 'ready');
  assert.equal(detectGates({ text: 'Clique em entrar com sua conta Google', url: 'https://empresa.example/vagas/1', title: 'Vagas' }).gateState, 'ready');
  assert.equal(detectGates({ hasPassword: true, url: 'https://empresa.example/vagas/1', title: 'Vagas' }).gateState, 'login_required');
  assert.equal(detectGates({ text: 'Verificação de segurança', url: 'https://empresa.example/vagas/1' }).gateState, 'cloudflare_wait');
  assert.equal(detectGates({ text: 'Just a moment... checking your browser', url: 'https://empresa.example/vagas/1' }).gateState, 'cloudflare_wait');
  assert.equal(detectGates({ url: 'https://empresa.example/login', title: 'Entrar' }).gateState, 'login_required');
  assert.equal(detectGates({ text: 'faça login para continuar', url: 'https://empresa.example/vagas/1' }).gateState, 'login_required');
  assert.equal(detectGates({ text: 'Esta vaga expirou', url: 'https://empresa.example/vagas/1' }).gateState, 'expired');
  assert.equal(detectGates({ text: 'Preparando a avaliação', url: 'https://smartapply.indeed.com/x' }).gateState, 'smartapply_stuck_abort');
  assert.equal(detectGates({ hasCaptcha: true, url: 'https://empresa.example/vagas/1' }).gateState, 'human_gate_captcha');
  assert.equal(detectGates({ outcome: 'rejected_knockout', url: 'https://empresa.example/vagas/1' }).gateState, 'rejected_knockout');
});

test('URL matching ignores query but enforces origin and segment boundaries', () => {
  assert.equal(isSamePageUrl('https://x.example/apply/123?utm=1', 'https://x.example/apply/123'), true);
  assert.equal(isSamePageUrl('https://x.example/application', 'https://x.example/apply'), false);
  assert.equal(isSamePageUrl('https://x.example/apply/123', 'https://x.example/apply'), true);
  assert.equal(isSamePageUrl('https://other.example/apply', 'https://x.example/apply'), false);
  assert.equal(normalizePageUrl('https://x.example/apply/?a=1#b').path, '/apply');
});

test('CDP AXTree normalization produces pruned interactive controls', () => {
  const nodes = [
    { nodeId: '1', role: { value: 'RootWebArea' }, name: { value: '' }, childIds: ['2', '3', '4'] },
    {
      nodeId: '2',
      role: { value: 'textbox' },
      name: { value: 'Email' },
      value: { value: 'a@example.org' },
      properties: [{ name: 'required', value: { value: true } }],
      childIds: [],
    },
    {
      nodeId: '3',
      role: { value: 'button' },
      name: { value: 'Enviar' },
      properties: [{ name: 'disabled', value: { value: true } }],
      childIds: [],
    },
    { nodeId: '4', role: { value: 'generic' }, name: { value: 'noise' }, childIds: [] },
  ];
  const normalized = normalizeCdpAxNodes(nodes);
  assert.equal(normalized.role, 'RootWebArea');
  assert.deepEqual(cdpAxNodesToPruned(nodes), [
    { role: 'textbox', name: 'Email', value: 'a@example.org', required: true },
    { role: 'button', name: 'Enviar', disabled: true },
  ]);
});

test('compiler escapes all section labels and enforces neverClaim on visible text boundaries', () => {
  const dir = mkdtempSync(join(tmpdir(), 'coach-compiler-'));
  try {
    const ledger = makeSyntheticLedger();
    ledger.sectionLabels = {
      summary: '</h2><img src=x onerror=alert(1)>',
      competencies: '<b>Competencias</b>',
      experience: '<script>alert(1)</script>',
      projects: '<i>Projetos</i>',
      education: '<u>Formacao</u>',
      skills: '<em>Skills</em>',
    };
    const html = renderCvHtml(ledger, { trackId: 'data' });
    assert.doesNotMatch(html, /<img src=x/);
    assert.doesNotMatch(html, /<b>Competencias<\/b>/);
    assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
    assert.doesNotMatch(html, /<i>Projetos<\/i>/);
    assert.doesNotMatch(html, /<u>Formacao<\/u>/);
    assert.doesNotMatch(html, /<em>Skills<\/em>/);
    assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
    assert.ok(extractVisibleText(html).includes('<img src=x'));

    const jsLedger = makeSyntheticLedger();
    jsLedger.capabilities.neverClaim = ['java'];
    jsLedger.experience[0].bullets.push('Built JavaScript tooling.');
    assert.equal(buildCvPdf(dir, jsLedger, { trackId: 'data' }).pages, 1);

    const eduLeak = makeSyntheticLedger();
    eduLeak.capabilities.neverClaim = ['java'];
    eduLeak.education[0].title = 'Java Developer';
    assert.throws(() => buildCvPdf(dir, eduLeak, { trackId: 'data' }), /neverClaim term "java"/);

    const storyLeak = makeSyntheticLedger();
    storyLeak.capabilities.neverClaim = ['java'];
    storyLeak.stories[0].result = 'Wrote Java services.';
    assert.throws(() => buildCvPdf(dir, storyLeak, { trackId: 'data' }), /neverClaim term "java"/);

    const answerLeak = makeSyntheticLedger();
    answerLeak.capabilities.neverClaim = ['java'];
    answerLeak.answers = { java: { question: 'Java?', answer: 'Sim, Java' } };
    assert.throws(() => buildCvPdf(dir, answerLeak, { trackId: 'data' }), /neverClaim term "java"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('public snapshot uses explicit whitelists and omits secrets/PII/answers', () => {
  const dir = mkdtempSync(join(tmpdir(), 'coach-snap-'));
  try {
    const ledger = makeSyntheticLedger();
    ledger.candidate.secret = 'candidate-secret';
    ledger.tracks[0].secret = 'track-secret';
    ledger.experience[0].secret = 'exp-secret';
    ledger.projects[0].secret = 'project-secret';
    ledger.education[0].secret = 'edu-secret';
    ledger.skillGroups[0].secret = 'skill-secret';
    ledger.answers = { segredo: { question: 'Segredo?', answer: 'answer-secret' } };
    const snapPath = exportPublicSnapshot(dir, ledger);
    const raw = readFileSync(snapPath, 'utf8');
    for (const secret of [
      'candidate-secret',
      'track-secret',
      'exp-secret',
      'project-secret',
      'edu-secret',
      'skill-secret',
      'answer-secret',
      'ada@example.org',
      '+55 11 99999-0000',
    ]) {
      assert.ok(!raw.includes(secret), `leaked ${secret}`);
    }
    const snap = JSON.parse(raw);
    assert.equal(snap.answers, undefined);
    assert.equal(snap.capabilities, undefined);
    assert.equal(snap.candidate.email, undefined);
    assert.equal(snap.candidate.phone, undefined);
    assert.deepEqual(Object.keys(snap.tracks[0]).sort(), ['competencies', 'headline', 'id', 'lang', 'summary']);
    assert.deepEqual(Object.keys(snap.experience[0]).sort(), ['bullets', 'company', 'dates', 'location', 'role']);
    assert.deepEqual(Object.keys(snap.projects[0]).sort(), ['description', 'name', 'tech']);
    assert.deepEqual(Object.keys(snap.education[0]).sort(), ['org', 'title', 'year']);
    assert.deepEqual(Object.keys(snap.skillGroups[0]).sort(), ['category', 'items']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Chromium resolver honors env override and gives a clear error when missing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'coach-chromium-'));
  try {
    const fake = join(dir, 'chromium-fake');
    writeFileSync(fake, '#!/bin/sh\nexit 0\n', 'utf8');
    chmodSync(fake, 0o755);
    assert.equal(
      resolveChromiumExecutable({ COACH_CHROMIUM: fake, PATH: '' }, { allowPlaywright: false }),
      fake
    );
    assert.throws(
      () => resolveChromiumExecutable({ COACH_CHROMIUM: join(dir, 'missing'), PATH: '' }, { allowPlaywright: false }),
      /missing or not executable|not found/
    );
    assert.throws(
      () => resolveChromiumExecutable({ PATH: '' }, { allowPlaywright: false }),
      /Chromium executable not found/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('store partial upsert preserves fields and accepts existing evidence for Applied', () => {
  const dir = mkdtempSync(join(tmpdir(), 'coach-partial-'));
  try {
    upsertApplication(dir, {
      company: 'Acme',
      role: 'Data Eng',
      status: 'Applied',
      url: 'https://example.org/job/1',
      score: 4.4,
      channel: 'gupy',
      track: 'data',
      evidence: 'Candidatura enviada #123',
    });
    const updated = upsertApplication(dir, { company: 'Acme', role: 'Data Eng', status: 'Interview' }).record;
    assert.equal(updated.status, 'Interview');
    assert.equal(updated.url, 'https://example.org/job/1');
    assert.equal(updated.score, 4.4);
    assert.equal(updated.channel, 'gupy');
    assert.equal(updated.track, 'data');
    assert.equal(updated.evidence, 'Candidatura enviada #123');

    const back = upsertApplication(dir, { company: 'Acme', role: 'Data Eng', status: 'Applied' }).record;
    assert.equal(back.status, 'Applied');
    assert.equal(back.url, 'https://example.org/job/1');

    assert.throws(
      () => upsertApplication(dir, { company: 'Acme', role: 'Data Eng', status: 'Applied', evidence: '' }),
      /without confirmation evidence/
    );
    assert.throws(
      () => upsertApplication(dir, { company: 'Beta', role: 'Data Eng', status: 'Applied' }),
      /without confirmation evidence/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI help, unknown commands, and partial track upsert work', () => {
  const help = execFileSync(process.execPath, ['bin/coach.mjs', '--help'], { encoding: 'utf8' });
  for (const cmd of ['import-career-ops', 'session', 'route', 'driver', 'telemetry', 'playbook', 'checkpoint']) {
    assert.ok(help.includes(cmd), `missing help for ${cmd}`);
  }
  let unknown;
  try {
    execFileSync(process.execPath, ['bin/coach.mjs', 'comando-inexistente'], { encoding: 'utf8', stdio: 'pipe' });
  } catch (err) {
    unknown = err;
  }
  assert.ok(unknown);
  assert.equal(unknown.status, 2);
  assert.match(String(unknown.stderr), /Unknown command/);

  const dir = mkdtempSync(join(tmpdir(), 'coach-cli-track-'));
  try {
    execFileSync(
      process.execPath,
      [
        'bin/coach.mjs',
        'track',
        'upsert',
        '--workspace',
        dir,
        '--company',
        'Acme',
        '--role',
        'Data Eng',
        '--status',
        'Applied',
        '--url',
        'https://example.org/job/1',
        '--score',
        '4.5',
        '--evidence',
        'Enviada #1',
      ],
      { encoding: 'utf8' }
    );
    execFileSync(
      process.execPath,
      ['bin/coach.mjs', 'track', 'upsert', '--workspace', dir, '--company', 'Acme', '--role', 'Data Eng', '--status', 'Interview'],
      { encoding: 'utf8' }
    );
    const rows = listApplications(dir);
    assert.equal(rows[0].status, 'Interview');
    assert.equal(rows[0].url, 'https://example.org/job/1');
    assert.equal(rows[0].score, 4.5);
    assert.equal(rows[0].evidence, 'Enviada #1');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('session directory and file permissions are private and ignore git', () => {
  const dir = mkdtempSync(join(tmpdir(), 'coach-session-'));
  try {
    const { dir: coachDir, file } = prepareSessionDir(dir);
    writeSessionFile(file, { savedAt: '2026-12-23', cookies: [] });
    assert.equal(statSync(coachDir).mode & 0o777, 0o700);
    assert.equal(statSync(file).mode & 0o777, 0o600);
    assert.equal(readFileSync(join(coachDir, '.gitignore'), 'utf8'), '*\n');
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).cookies.length, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('debrief only writes suggestions and never mutates coach-ledger.json', () => {
  const dir = mkdtempSync(join(tmpdir(), 'coach-debrief-'));
  try {
    const ledgerPath = join(dir, 'coach-ledger.json');
    writeFileSync(ledgerPath, '{"sentinel":true}\n', 'utf8');
    const res = recordDebrief(dir, {
      company: 'Acme',
      role: 'Data Eng',
      outcome: 'rejected',
      questions: ['Tell me about Kafka'],
      gapsFound: ['kafka'],
    });
    assert.equal(res.ledgerSuggestions[0].topic, 'kafka');
    assert.equal(readFileSync(ledgerPath, 'utf8'), '{"sentinel":true}\n');
    assert.equal(existsSync(join(dir, '.coach', 'debriefs.jsonl')), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
    server.on('error', reject);
  });
}

async function startChromiumCdp() {
  let exe;
  try {
    exe = resolveChromiumExecutable();
  } catch {
    return null;
  }
  const profile = mkdtempSync(join(tmpdir(), 'coach-cdp-'));
  let port;
  let child;
  try {
    port = await freePort();
    child = spawn(
      exe,
      [
        '--headless',
        '--no-sandbox',
        '--disable-gpu',
        '--no-first-run',
        '--no-default-browser-check',
        `--remote-debugging-port=${port}`,
        `--user-data-dir=${profile}`,
        'about:blank',
      ],
      { stdio: 'ignore', detached: true }
    );
  } catch {
    rmSync(profile, { recursive: true, force: true });
    return null;
  }
  const killTree = () => {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      try { child.kill('SIGKILL'); } catch {}
    }
  };
  const waitExit = () =>
    new Promise((resolve) => {
      if (child.exitCode !== null || child.signalCode !== null) return resolve();
      child.once('exit', resolve);
      setTimeout(resolve, 3000);
    });
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) break;
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) {
        ready = true;
        break;
      }
    } catch {
      // retry until timeout
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  if (!ready) {
    killTree();
    await waitExit();
    rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    return null;
  }
  return {
    cdpUrl: `http://127.0.0.1:${port}`,
    async cleanup() {
      killTree();
      await waitExit();
      try {
        rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
      } catch {
        // Chromium may still be flushing its temp profile after exit; /tmp is disposable.
      }
    },
  };
}

test('CDP integration: inspect AXTree, gate abort, sensitive PII handoff, and submit block', async (t) => {
  const cdp = await startChromiumCdp();
  if (!cdp) {
    t.skip('Chromium/CDP not available');
    return;
  }
  const ws = mkdtempSync(join(tmpdir(), 'coach-act-'));
  try {
    savePlaybook(ws, 'generic', { taxId: 'input[name="cpf"]' });
    const ledger = {
      candidate: {
        name: 'Teste Exemplo',
        firstName: 'Teste',
        lastName: 'Exemplo',
        email: 'teste@example.org',
        phone: '+55 11 00000-0000',
        linkedin: 'https://example.org/in/teste',
        github: '',
        website: '',
        location: 'Remoto',
      },
    };
    const formHtml = `<!doctype html><html><body>
      <h1>Vaga Exemplo</h1>
      <form>
        <label>Nome <input name="full_name"></label>
        <label>E-mail <input name="email" type="email"></label>
        <label>CPF <input name="cpf"></label>
        <label>Endereço <input name="address"></label>
        <button type="button">Aceitar cookies</button>
        <button type="submit" onclick="event.preventDefault()">Enviar candidatura</button>
      </form></body></html>`;
    const formUrl = `data:text/html,${encodeURIComponent(formHtml)}`;

    const inspected = await inspectForm(formUrl, { cdpUrl: cdp.cdpUrl });
    assert.ok(Array.isArray(inspected.axTree));
    assert.ok(inspected.axTree.some((n) => n.role === 'textbox' && /e-?mail/i.test(n.name)));
    assert.equal(inspected.gateState, 'ready');

    const gateHtml =
      '<!doctype html><html><body><h1>Just a moment...</h1><input name="email" type="email"><button>Enviar candidatura</button></body></html>';
    const gateUrl = `data:text/html,${encodeURIComponent(gateHtml)}`;
    const gated = await actOnForm(ws, ledger, gateUrl, {
      cdpUrl: cdp.cdpUrl,
      plan: { fills: [{ selector: 'input[name="email"]', value: 'teste@example.org' }] },
    });
    assert.equal(gated.aborted, true);
    assert.equal(gated.gateState, 'cloudflare_wait');
    assert.deepEqual(gated.autoApplied, []);
    assert.equal(gated.uploaded, false);
    assert.ok(gated.gates.includes('cloudflare_wait'));

    const acted = await actOnForm(ws, ledger, formUrl, {
      cdpUrl: cdp.cdpUrl,
      plan: {
        fills: [
          { selector: 'input[name="cpf"]', label: 'CPF', value: '000.111.222-33' },
          { selector: 'input[name="address"]', label: 'Endereço', value: 'Rua Exemplo 1' },
        ],
        clicks: [{ text: 'Enviar candidatura' }],
      },
    });
    assert.ok(acted.autoAppliedKeys.includes('email'));
    for (const forbidden of ['cpf', 'taxId', 'address']) {
      assert.ok(!acted.autoAppliedKeys.includes(forbidden), `auto-filled ${forbidden}`);
    }
    const open = acted.reviewRequired.openQuestions;
    assert.ok(open.some((q) => q.reason === 'sensitive_pii_human_only'));
    assert.ok(open.some((q) => q.reason === 'submit_requires_human'));
    assert.equal(acted.pausedBeforeSubmit, true);
  } finally {
    await cdp.cleanup();
    rmSync(ws, { recursive: true, force: true });
  }
});
