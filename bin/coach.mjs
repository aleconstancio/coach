#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { buildCvPdf, exportPublicSnapshot } from '../src/compiler.mjs';
import { loadDriverBundle, readTelemetry, routeDriver } from '../src/drivers.mjs';
import { buildInterviewPrep, recordDebrief } from '../src/interview.mjs';
import { listCheckpoints, loadCheckpoint, loadPlaybook, saveCheckpoint, savePlaybook } from '../src/jit.mjs';
import { initLedger, loadLedger, resolveWorkspace, validateLedger } from '../src/ledger.mjs';
import { scoreJob } from '../src/score.mjs';
import { exportMarkdownSummary, importCareerOps, listApplications, upsertApplication } from '../src/store.mjs';
import { actOnForm, detectAts, inspectForm, manageSession } from '../src/browser.mjs';

const args = process.argv.slice(2);
const cmd = args[0];

const HELP = `COACH CLI — comandos:
  init            Cria coach-ledger.json no workspace
  validate        Valida schema, PII e neverClaim do ledger
  build           Compila CV de 1 página e snapshot público
  score           Pontua uma vaga contra o ledger
  track           list | upsert (campos parciais preservados)
  export-md       Exporta resumo markdown do funil
  import-career-ops  Importa applications.md legado
  session         save | restore (cookies locais, modo 0600)
  detect          Detecta ATS pela URL
  route           Roteia URL para driver/ATS
  driver          Mostra bundle do driver ATS
  telemetry       Mostra telemetria de drivers
  inspect         Inspeciona formulário via CDP
  act             Executa plano em lote via CDP
  playbook        show | save playbooks por ATS
  checkpoint      list | show | save checkpoints HITL
  prep            Gera roteiro pré-entrevista
  debrief         Registra debrief e sugestões de ledger
  help            Mostra esta ajuda (também --help / -h)`;

function flag(name, fallback = '') {
  const i = args.indexOf(`--${name}`);
  return i > -1 && i + 1 < args.length ? args[i + 1] : fallback;
}
function hasFlag(name) {
  return args.includes(`--${name}`);
}

if (cmd === 'help' || hasFlag('help') || cmd === '-h' || cmd === '--help') {
  console.log(HELP);
  process.exit(0);
}

const ws = resolveWorkspace(flag('workspace', ''));

function readTextInput(fileFlag, textFlag) {
  const f = flag(fileFlag, '');
  if (f) return readFileSync(f, 'utf8');
  return flag(textFlag, '');
}

async function main() {
  switch (cmd) {
    case 'init': {
      console.log(JSON.stringify(initLedger(ws, { force: hasFlag('force') }), null, 2));
      return;
    }
    case 'validate': {
      const ledger = loadLedger(ws);
      const res = validateLedger(ledger);
      console.log(JSON.stringify(res, null, 2));
      process.exit(res.valid ? 0 : 1);
    }
    case 'build': {
      const ledger = loadLedger(ws);
      const trackId = flag('track', '');
      const targets = trackId ? [trackId] : (ledger.tracks || []).map((t) => t.id);
      const built = targets.map((id) => buildCvPdf(ws, ledger, { trackId: id, outFile: flag('out', '') }));
      const snapshotPath = exportPublicSnapshot(ws, ledger);
      console.log(JSON.stringify({ built, snapshotPath }, null, 2));
      return;
    }
    case 'score': {
      const ledger = loadLedger(ws);
      const jdText = readTextInput('jd', 'text');
      const res = scoreJob(ledger, jdText, { title: flag('role', '') });
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    case 'track': {
      const sub = args[1];
      if (sub === 'list') {
        console.log(JSON.stringify(listApplications(ws), null, 2));
        return;
      }
      if (sub === 'upsert') {
        const payload = {};
        if (hasFlag('company')) payload.company = flag('company');
        if (hasFlag('role')) payload.role = flag('role');
        if (hasFlag('status')) payload.status = flag('status');
        if (hasFlag('url')) payload.url = flag('url');
        if (hasFlag('channel')) payload.channel = flag('channel');
        if (hasFlag('track')) payload.track = flag('track');
        if (hasFlag('score')) {
          const raw = flag('score', '');
          payload.score = raw === '' ? null : Number(raw);
        }
        if (hasFlag('evidence')) payload.evidence = flag('evidence');
        const res = upsertApplication(ws, payload);
        console.log(JSON.stringify(res, null, 2));
        return;
      }
      throw new Error('Usage: coach track <list|upsert> ...');
    }
    case 'export-md': {
      console.log(exportMarkdownSummary(ws));
      return;
    }
    case 'import-career-ops': {
      const target = args[1] || flag('file', '');
      if (!target) throw new Error('Usage: coach import-career-ops <applications.md>');
      console.log(JSON.stringify(importCareerOps(ws, target), null, 2));
      return;
    }
    case 'session': {
      const action = args[1];
      console.log(JSON.stringify(await manageSession(ws, action, { cdpUrl: flag('cdp', '') }), null, 2));
      return;
    }
    case 'detect': {
      const url = args[1] || flag('url');
      console.log(JSON.stringify({ url, ats: detectAts(url) }));
      return;
    }
    case 'route': {
      const url = args[1] || flag('url');
      console.log(JSON.stringify(routeDriver(url), null, 2));
      return;
    }
    case 'driver': {
      const target = args[1] || flag('ats');
      console.log(JSON.stringify(loadDriverBundle(target), null, 2));
      return;
    }
    case 'telemetry': {
      console.log(JSON.stringify(readTelemetry(ws), null, 2));
      return;
    }
    case 'inspect': {
      const url = args[1] || flag('url');
      console.log(JSON.stringify(await inspectForm(url, { cdpUrl: flag('cdp', ''), screenshotPath: flag('screenshot', '') }), null, 2));
      return;
    }
    case 'act': {
      const ledger = loadLedger(ws);
      const url = args[1] || flag('url');
      const planFile = flag('plan', '');
      const plan = planFile ? JSON.parse(readFileSync(planFile, 'utf8')) : null;
      const res = await actOnForm(ws, ledger, url, { cvPath: flag('cv', ''), plan, cdpUrl: flag('cdp', '') });
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    case 'playbook': {
      const sub = args[1];
      const ats = args[2] || flag('ats', 'generic');
      if (sub === 'show') {
        console.log(JSON.stringify({ ats, mappings: loadPlaybook(ws, ats) }, null, 2));
        return;
      }
      if (sub === 'save') {
        const file = flag('file', '');
        if (!file) throw new Error('Usage: coach playbook save <ats> --file map.json');
        const mappings = JSON.parse(readFileSync(file, 'utf8'));
        console.log(JSON.stringify(savePlaybook(ws, ats, mappings), null, 2));
        return;
      }
      throw new Error('Usage: coach playbook <show|save> <ats>');
    }
    case 'checkpoint': {
      const sub = args[1];
      if (sub === 'list') {
        console.log(JSON.stringify(listCheckpoints(ws), null, 2));
        return;
      }
      if (sub === 'show') {
        console.log(JSON.stringify(loadCheckpoint(ws, args[2] || flag('id')), null, 2));
        return;
      }
      if (sub === 'save') {
        const id = args[2] || flag('id');
        const url = flag('url', '');
        const ats = detectAts(url);
        const planFile = flag('plan', '');
        const plan = planFile ? JSON.parse(readFileSync(planFile, 'utf8')) : null;
        console.log(JSON.stringify(saveCheckpoint(ws, id, { url, ats, plan }), null, 2));
        return;
      }
      throw new Error('Usage: coach checkpoint <list|show|save> ...');
    }
    case 'prep': {
      const ledger = loadLedger(ws);
      const jdText = readTextInput('jd', 'text');
      const res = buildInterviewPrep(ledger, {
        company: flag('company', ''),
        role: flag('role', ''),
        jdText,
      });
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    case 'debrief': {
      const questions = flag('questions', '') ? flag('questions', '').split('|').map((s) => s.trim()).filter(Boolean) : [];
      const gapsFound = flag('gaps', '') ? flag('gaps', '').split('|').map((s) => s.trim()).filter(Boolean) : [];
      const res = recordDebrief(ws, {
        company: flag('company', ''),
        role: flag('role', ''),
        outcome: flag('outcome', 'pending'),
        questions,
        gapsFound,
      });
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    default: {
      if (!cmd) {
        console.log(HELP);
        process.exit(0);
      }
      console.error(`Unknown command: ${cmd}\n\n${HELP}`);
      process.exit(2);
    }
  }
}

main().catch((err) => {
  console.error(JSON.stringify({ error: err.message }));
  process.exit(1);
});
