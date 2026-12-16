import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveWorkspace } from './ledger.mjs';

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
  <section><h2>${lbl.summary}</h2><p>${linkify(summary, c)}</p></section>
  ${competencies.length ? `<section><h2>${lbl.competencies}</h2><ul class="comp-row">${competencies.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>` : ''}
  ${expHtml ? `<section><h2>${lbl.experience}</h2>${expHtml}</section>` : ''}
  ${projHtml ? `<section><h2>${lbl.projects}</h2><ul class="compact-list">${projHtml}</ul></section>` : ''}
  ${eduHtml ? `<section><h2>${lbl.education}</h2><ul class="compact-list">${eduHtml}</ul></section>` : ''}
  ${skillHtml ? `<section><h2>${esc(lbl.skills)}</h2><ul class="compact-list">${skillHtml}</ul></section>` : ''}
</body>
</html>`;
}

/**
 * Compile a track from coach-ledger.json into a strictly 1-page PDF via Chromium,
 * blocking compilation if any neverClaim term appears in the rendered text.
 */
export function buildCvPdf(workspace, ledger, { trackId, outFile, titleOverride, summaryOverride, competenciesOverride } = {}) {
  const html = renderCvHtml(ledger, { trackId, titleOverride, summaryOverride, competenciesOverride });
  const never = (ledger.capabilities?.neverClaim || []).map((s) => s.toLowerCase()).filter(Boolean);
  const lowHtml = html.toLowerCase();
  for (const term of never) {
    if (lowHtml.includes(term)) {
      throw new Error(`Refusing to compile CV: neverClaim term "${term}" detected in output.`);
    }
  }

  const ws = resolveWorkspace(workspace);
  const outDir = join(ws, 'cv', 'compiled');
  mkdirSync(outDir, { recursive: true });
  const safeName = (ledger.candidate?.name || 'Candidate').replace(/[^A-Za-z0-9]+/g, '');
  const pdfPath = outFile || join(outDir, `${safeName}_${trackId || 'default'}.pdf`);

  const tmp = mkdtempSync(join(tmpdir(), 'coach-cv-'));
  const htmlPath = join(tmp, 'cv.html');
  try {
    writeFileSync(htmlPath, html, 'utf8');
    execFileSync(
      'chromium',
      ['--headless', '--disable-gpu', '--no-sandbox', '--no-pdf-header-footer', `--print-to-pdf=${pdfPath}`, `file://${htmlPath}`],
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

/**
 * Export a PII-safe public snapshot for portfolio/site-CV consumers (e.g. forge).
 * Omits phone, email, and any runtime vault secrets.
 */
export function exportPublicSnapshot(workspace, ledger) {
  const ws = resolveWorkspace(workspace);
  const outDir = join(ws, 'cv', 'compiled');
  mkdirSync(outDir, { recursive: true });
  const snapshot = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    candidate: {
      name: ledger.candidate?.name,
      location: ledger.candidate?.location,
      website: ledger.candidate?.website,
      linkedin: ledger.candidate?.linkedin,
      github: ledger.candidate?.github,
      yearsOfExperience: ledger.candidate?.yearsOfExperience,
    },
    tracks: ledger.tracks || [],
    experience: ledger.experience || [],
    projects: ledger.projects || [],
    education: ledger.education || [],
    skillGroups: ledger.skillGroups || [],
  };
  const outPath = join(outDir, 'public-snapshot.json');
  writeFileSync(outPath, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
  return outPath;
}
