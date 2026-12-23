import { execFileSync } from 'node:child_process';
import { accessSync, constants, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { findTerms } from './text.mjs';
import { publicCorpus, resolveWorkspace } from './ledger.mjs';

const require = createRequire(import.meta.url);

const CSS = `
@page { size: A4; margin: 10mm 13.5mm 10mm 13.5mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: "Inter", "Liberation Sans", Arial, sans-serif; font-size: 8.6pt; line-height: 1.35; color: #1a1f26; }
a { color: #0f3a60; text-decoration: none; border-bottom: 0.4pt solid #c9d5e2; }
header { padding-bottom: 5pt; border-bottom: 1.2pt solid #0f2942; margin-bottom: 5pt; }
header h1 { font-size: 16pt; font-weight: 700; color: #0f2942; letter-spacing: -0.2pt; line-height: 1.1; }
header p.role { font-size: 9.2pt; font-weight: 600; color: #2b4c6f; margin-top: 2pt; }
header p.meta { font-size: 7.8pt; color: #475569; margin-top: 2pt; }
section { margin-top: 5pt; }
section h2 { font-size: 8.2pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.75pt; color: #0f2942; border-bottom: 0.6pt solid #cbd5e1; padding-bottom: 1.5pt; margin-bottom: 3pt; }
p { margin-bottom: 2.5pt; }
.entry { margin-bottom: 4pt; }
.entry-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8pt; }
.entry-head h3 { font-size: 8.8pt; font-weight: 700; color: #0f172a; }
.entry-head .period { font-size: 7.8pt; color: #475569; white-space: nowrap; }
.subrole { font-size: 7.9pt; font-style: italic; color: #475569; margin: 1pt 0 2pt 0; }
ul { padding-left: 11pt; margin-top: 1pt; }
li { margin-bottom: 1.4pt; }
ul.compact-list { padding-left: 11pt; }
ul.compact-list li { margin-bottom: 1.2pt; }
ul.comp-row { display: flex; flex-wrap: wrap; gap: 1.5pt 12pt; list-style: none; padding-left: 0; }
ul.comp-row li::before { content: "• "; color: #2b4c6f; font-weight: 700; }
strong { font-weight: 600; color: #0f172a; }
`;

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function linkify(text, candidate) {
  let out = esc(text);
  const links = [
    candidate.website,
    candidate.linkedin,
    candidate.github,
  ].filter(Boolean);

  for (const raw of links) {
    const clean = raw.replace(/^https?:\/\//, '').replace(/\/$/, '');
    if (clean) {
      out = out.split(clean).join(`<a href="${esc(raw)}">${esc(clean)}</a>`);
    }
  }
  if (candidate.email) {
    out = out.split(esc(candidate.email)).join(`<a href="mailto:${esc(candidate.email)}">${esc(candidate.email)}</a>`);
  }
  return out;
}

const LABELS = {
  pt: {
    summary: 'Resumo',
    competencies: 'Eixos de Atuação',
    experience: 'Experiência Profissional',
    projects: 'Projetos & Código Aberto',
    education: 'Formação',
    skills: 'Tooling & Stack',
  },
  en: {
    summary: 'Summary',
    competencies: 'Core Focus',
    experience: 'Experience',
    projects: 'Projects & Open Source',
    education: 'Education',
    skills: 'Tooling & Stack',
  },
};

function canExecute(path) {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolve Chromium from env override, PATH commands, or playwright-core cache.
 */
export function resolveChromiumExecutable(env = process.env, { allowPlaywright = true } = {}) {
  for (const candidate of [env.COACH_CHROMIUM, env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH].filter(Boolean)) {
    if (canExecute(candidate)) return candidate;
    throw new Error(
      `Chromium executable from environment is missing or not executable: ${candidate}. ` +
        'Install Chromium or set COACH_CHROMIUM / PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH to a valid binary.'
    );
  }
  const pathDirs = String(env.PATH || '').split(delimiter).filter(Boolean);
  for (const name of ['chromium', 'google-chrome', 'google-chrome-stable', 'chromium-browser']) {
    for (const dir of pathDirs) {
      const candidate = join(dir, name);
      if (canExecute(candidate)) return candidate;
    }
  }
  if (allowPlaywright) {
    try {
      const playwright = require('playwright-core');
      const chromium = playwright.chromium || playwright.default?.chromium;
      const candidate = chromium?.executablePath?.();
      if (candidate && canExecute(candidate)) return candidate;
    } catch {
      // Fall through to the clear error below.
    }
  }
  throw new Error(
    'Chromium executable not found. Install Chromium (or run "npx playwright-core install chromium") ' +
      'or set COACH_CHROMIUM / PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH.'
  );
}

export function renderCvHtml(ledger, { trackId, titleOverride, summaryOverride, competenciesOverride } = {}) {
  const track = (ledger.tracks || []).find((t) => t.id === trackId) || ledger.tracks?.[0];
  if (!track) throw new Error('No CV track available in ledger');

  const lang = track.lang === 'en' ? 'en' : 'pt';
  const lbl = { ...LABELS[lang], ...(ledger.sectionLabels || {}) };
  const c = ledger.candidate;
  const headline = titleOverride || track.headline;
  const summary = summaryOverride || track.summary;
  const competencies = competenciesOverride || track.competencies || [];

  const metaParts = [c.location, c.phone, c.email, c.website, c.linkedin, c.github]
    .filter(Boolean)
    .map((v) => String(v).replace(/^https?:\/\//, '').replace(/\/$/, ''));

  const expHtml = (ledger.experience || [])
    .map((e) => {
      const bullets = (e.bullets || []).map((b) => `<li>${linkify(b, c)}</li>`).join('');
      const sub = e.subrole ? `<p class="subrole">${esc(e.subrole)}</p>` : '';
      return `<div class="entry">
        <div class="entry-head"><h3>${esc(e.company)} — ${esc(e.role)}</h3><span class="period">${esc(e.location)} · ${esc(e.dates)}</span></div>
        ${sub}
        <ul>${bullets}</ul>
      </div>`;
    })
    .join('\n');

  const projHtml = (ledger.projects || [])
    .map((p) => `<li><strong>${esc(p.name)}</strong> (${esc(p.tech)}): ${linkify(p.description, c)}</li>`)
    .join('\n');

  const eduHtml = (ledger.education || [])
    .map((ed) => `<li><strong>${esc(ed.title)}</strong>, ${esc(ed.org)} (${esc(ed.year)})</li>`)
    .join('\n');

  const skillHtml = (ledger.skillGroups || [])
    .map((sk) => `<li><strong>${esc(sk.category)}:</strong> ${esc(sk.items)}</li>`)
    .join('\n');

  return `<!DOCTYPE html>
<html lang="${lang}">
<head><meta charset="utf-8" /><title>${esc(c.name)} — CV</title><style>${CSS}</style></head>
<body>
  <header>
    <h1>${esc(c.name)}</h1>
    <p class="role">${esc(headline)}</p>
    <p class="meta">${linkify(metaParts.join(' · '), c)}</p>
  </header>
  <section><h2>${esc(lbl.summary)}</h2><p>${linkify(summary, c)}</p></section>
  ${competencies.length ? `<section><h2>${esc(lbl.competencies)}</h2><ul class="comp-row">${competencies.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>` : ''}
  ${expHtml ? `<section><h2>${esc(lbl.experience)}</h2>${expHtml}</section>` : ''}
  ${projHtml ? `<section><h2>${esc(lbl.projects)}</h2><ul class="compact-list">${projHtml}</ul></section>` : ''}
  ${eduHtml ? `<section><h2>${esc(lbl.education)}</h2><ul class="compact-list">${eduHtml}</ul></section>` : ''}
  ${skillHtml ? `<section><h2>${esc(lbl.skills)}</h2><ul class="compact-list">${skillHtml}</ul></section>` : ''}
</body>
</html>`;
}

/**
 * Extract visible text from generated HTML without CSS/script/tag noise.
 */
export function extractVisibleText(html) {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

/**
 * Compile a track from coach-ledger.json into a strictly 1-page PDF via Chromium,
 * blocking compilation if any neverClaim term appears in the rendered text.
 */
export function buildCvPdf(workspace, ledger, { trackId, outFile, titleOverride, summaryOverride, competenciesOverride } = {}) {
  const html = renderCvHtml(ledger, { trackId, titleOverride, summaryOverride, competenciesOverride });
  const never = (ledger.capabilities?.neverClaim || []).filter((s) => typeof s === 'string' && s.trim());
  const visibleText = extractVisibleText(html);
  const checkedText = `${visibleText}\n${publicCorpus(ledger)}`;
  for (const term of findTerms(checkedText, never)) {
    throw new Error(`Refusing to compile CV: neverClaim term "${term}" detected in output.`);
  }

  const ws = resolveWorkspace(workspace);
  const outDir = join(ws, 'cv', 'compiled');
  mkdirSync(outDir, { recursive: true });
  const safeName = (ledger.candidate?.name || 'Candidate').replace(/[^A-Za-z0-9]+/g, '');
  const pdfPath = outFile || join(outDir, `${safeName}_${trackId || 'default'}.pdf`);
  const chromium = resolveChromiumExecutable();

  const tmp = mkdtempSync(join(tmpdir(), 'coach-cv-'));
  const htmlPath = join(tmp, 'cv.html');
  try {
    writeFileSync(htmlPath, html, 'utf8');
    // Headless Chromium often has no usable sandbox in CI/containers. The renderer
    // receives fully escaped HTML with JavaScript disabled, so user data cannot run script.
    execFileSync(
      chromium,
      ['--headless', '--no-sandbox', '--disable-gpu', '--disable-javascript', '--no-pdf-header-footer', `--print-to-pdf=${pdfPath}`, `file://${htmlPath}`],
      { stdio: 'pipe' }
    );
    const pdfRaw = readFileSync(pdfPath, 'latin1');
    const countMatch = pdfRaw.match(/\/Type\s*\/Pages[\s\S]*?\/Count\s+(\d+)/);
    const pageMatches = pdfRaw.match(/\/Type\s*\/Page\b(?!s)/g) || [];
    const pages = countMatch ? Number(countMatch[1]) : pageMatches.length;
    if (pages !== 1) {
      throw new Error(`Strict 1-page lint failed for ${pdfPath}: got ${pages} pages.`);
    }
    return { pdfPath, pages, bytes: Buffer.byteLength(html) };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

const strings = (arr) => (Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : []);

/**
 * Export a PII-safe public snapshot for portfolio/site-CV consumers.
 * Uses explicit field whitelists; never spreads ledger objects, omits
 * phone/email/answers and unknown fields.
 */
export function exportPublicSnapshot(workspace, ledger) {
  const ws = resolveWorkspace(workspace);
  const outDir = join(ws, 'cv', 'compiled');
  mkdirSync(outDir, { recursive: true });
  const c = ledger.candidate || {};
  const snapshot = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    candidate: {
      name: c.name,
      location: c.location,
      website: c.website,
      linkedin: c.linkedin,
      github: c.github,
      yearsOfExperience: c.yearsOfExperience,
    },
    tracks: (ledger.tracks || []).map((t) => ({
      id: t.id,
      lang: t.lang,
      headline: t.headline,
      summary: t.summary,
      competencies: strings(t.competencies),
    })),
    experience: (ledger.experience || []).map((e) => ({
      company: e.company,
      role: e.role,
      location: e.location,
      dates: e.dates,
      bullets: strings(e.bullets),
      ...(e.subrole !== undefined ? { subrole: e.subrole } : {}),
    })),
    projects: (ledger.projects || []).map((p) => ({
      name: p.name,
      tech: p.tech,
      description: p.description,
    })),
    education: (ledger.education || []).map((ed) => ({
      title: ed.title,
      org: ed.org,
      year: ed.year,
    })),
    skillGroups: (ledger.skillGroups || []).map((g) => ({
      category: g.category,
      items: g.items,
    })),
  };
  const outPath = join(outDir, 'public-snapshot.json');
  writeFileSync(outPath, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
  return outPath;
}
