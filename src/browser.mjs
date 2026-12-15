import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { loadVault, resolveWorkspace } from './ledger.mjs';

const require = createRequire(import.meta.url);

export function detectAts(rawUrl) {
  const u = (rawUrl || '').toLowerCase();
  if (u.includes('inhire.app')) return 'inhire';
  if (u.includes('quickin.io')) return 'quickin';
  if (u.includes('gupy.io')) return 'gupy';
  if (u.includes('smartapply.indeed.com')) return 'smartapply';
  if (u.includes('indeed.com')) return 'indeed';
  if (u.includes('greenhouse.io')) return 'greenhouse';
  if (u.includes('ashbyhq.com')) return 'ashby';
  if (u.includes('jobs.lever.co')) return 'lever';
  if (u.includes('breezy.hr')) return 'breezy';
  if (u.includes('myworkdayjobs.com')) return 'workday';
  if (u.includes('linkedin.com')) return 'linkedin';
  if (u.includes('teamtailor')) return 'teamtailor';
  return 'generic';
}

async function connectCdp(cdpUrl) {
  let playwright;
  const custom = process.env.COACH_PLAYWRIGHT_PATH;
  try {
    playwright = custom ? require(custom) : await import('playwright-core');
  } catch {
    throw new Error('playwright-core not found. Run npm install in coach or set COACH_PLAYWRIGHT_PATH.');
  }
  const chromium = playwright.chromium || playwright.default?.chromium;
  return chromium.connectOverCDP(cdpUrl || process.env.COACH_CDP_URL || 'http://127.0.0.1:9222');
}

export async function manageSession(workspace, action, { cdpUrl } = {}) {
  const dir = join(resolveWorkspace(workspace), '.coach');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'session.json');
  const browser = await connectCdp(cdpUrl);
  try {
    const ctx = browser.contexts()[0];
    if (action === 'save') {
      const cookies = await ctx.cookies();
      writeFileSync(file, JSON.stringify({ savedAt: new Date().toISOString(), cookies }, null, 2), 'utf8');
      return { action: 'save', count: cookies.length, file };
    }
    if (action === 'restore') {
      if (!existsSync(file)) throw new Error(`No saved session at ${file}`);
      const data = JSON.parse(readFileSync(file, 'utf8'));
      const cookies = data.cookies || [];
      if (cookies.length) await ctx.addCookies(cookies);
      return { action: 'restore', count: cookies.length, savedAt: data.savedAt };
    }
    throw new Error(`Unsupported session action "${action}". Use save|restore.`);
  } finally {
    await browser.close();
  }
}

async function getPage(browser, url) {
  const ctx = browser.contexts()[0];
  const existing = ctx.pages().find((p) => p.url() === url || (url && p.url().startsWith(url.split('?')[0])));
  const page = existing || (await ctx.newPage());
  if (!existing && url) {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(1500);
  }
  return page;
}

/**
 * Semantic Browser Protocol — inspect:
 * Returns a clean, low-token JSON schema of visible form controls, gates,
 * file inputs, and submit buttons instead of raw DOM.
 */
export async function inspectForm(url, { cdpUrl } = {}) {
  const browser = await connectCdp(cdpUrl);
  try {
    const page = await getPage(browser, url);
    const snap = await page.evaluate(() => {
      const vis = (el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      };
      const low = (document.body?.innerText || '').toLowerCase();
      const gates = {
        expired: /vaga expirou|no longer accepting|position has been filled|encerrada/.test(low),
        cloudflare: /um momento|just a moment|verificação adicional/.test(low),
        captcha: Boolean(document.querySelector('iframe[src*="captcha"], iframe[src*="turnstile"], .h-captcha, .g-recaptcha')),
        smartapplyStuck: low.includes('preparando a avaliação'),
        loginRequired: /faça login|sign in|entrar com/.test(low.slice(0, 800)) && !document.querySelector('input[type="file"]'),
      };
      const controls = [...document.querySelectorAll('input, textarea, select, .react-dropdown-select')]
        .filter((el) => el.type !== 'hidden' && (el.type === 'file' || vis(el)))
        .map((el, idx) => {
          const vField = el.closest('.v-field, .v-input');
          const vLabel = vField ? vField.querySelector('label, .v-label')?.innerText || '' : '';
          const forLabel = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.innerText || '' : '';
          return {
            idx,
            kind: el.classList.contains('react-dropdown-select') ? 'react-select' : el.tagName.toLowerCase(),
            type: el.type || '',
            name: el.name || '',
            id: el.id || '',
            label: (forLabel || vLabel || el.getAttribute('aria-label') || el.placeholder || '').replace(/\s+/g, ' ').trim().slice(0, 80),
            value: (el.value || '').slice(0, 80),
            required: Boolean(el.required),
          };
        });
      const buttons = [...document.querySelectorAll('button, input[type="submit"]')]
        .filter(vis)
        .map((b) => ({
          text: (b.innerText || b.value || '').replace(/\s+/g, ' ').trim().slice(0, 50),
          disabled: Boolean(b.disabled),
        }));
      return { url: page.url(), title: document.title, gates, controls, buttons };
    });

    let gateState = 'ready';
    if (snap.gates.expired) gateState = 'expired';
    else if (snap.gates.cloudflare) gateState = 'cloudflare_wait';
    else if (snap.gates.smartapplyStuck) gateState = 'smartapply_stuck_abort';
    else if (snap.gates.captcha) gateState = 'human_gate_captcha';
    else if (snap.gates.loginRequired) gateState = 'login_required';

    return { ats: detectAts(snap.url), gateState, ...snap };
  } finally {
    await browser.close();
  }
}

/**
 * Semantic Browser Protocol — act:
 * Fills visible text/email/tel/url/city/consent controls from Candidate Ledger + Vault
 * and uploads the selected PDF without ever clicking final Submit.
 */
export async function actOnForm(workspace, ledger, url, { cvPath, cdpUrl } = {}) {
  const vault = loadVault(workspace);
  const c = { ...ledger.candidate, ...vault };
  const ats = detectAts(url);
  const browser = await connectCdp(cdpUrl);
  try {
    const page = await getPage(browser, url);
    const result = await page.evaluate(({ cand, atsName }) => {
      const filled = [];
      const setVal = (el, val, key) => {
        if (!el || !val || el.disabled || el.readOnly || el.value?.trim()) return;
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (setter) setter.call(el, val);
        else el.value = val;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        filled.push(key);
      };
      for (const el of document.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=button]), textarea')) {
        const vField = el.closest('.v-field, .v-input');
        const vLabel = vField ? vField.querySelector('label, .v-label')?.innerText || '' : '';
        const forLabel = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.innerText || '' : '';
        const hint = `${el.name || ''} ${el.id || ''} ${el.placeholder || ''} ${el.getAttribute('aria-label') || ''} ${forLabel} ${vLabel}`.toLowerCase();

        if (el.type === 'email' || /\be-?mail\b/.test(hint)) setVal(el, cand.email, 'email');
        else if (el.type === 'tel' || /\b(phone|telefone|celular|whatsapp)\b/.test(hint)) setVal(el, cand.phone, 'phone');
        else if (/cpf|document\.value/.test(hint)) setVal(el, cand.taxId, 'taxId');
        else if (/linkedin/.test(hint)) setVal(el, cand.linkedin, 'linkedin');
        else if (/github/.test(hint)) setVal(el, cand.github, 'github');
        else if (/portfolio|website|site pessoal/.test(hint)) setVal(el, cand.website, 'website');
        else if (/first.?name|primeiro.?nome/.test(hint)) setVal(el, cand.firstName, 'firstName');
        else if (/last.?name|sobrenome/.test(hint)) setVal(el, cand.lastName, 'lastName');
        else if (/full.?name|nome completo|\bname\b|\bnome\b/.test(hint)) setVal(el, cand.name, 'name');
        else if (/city|cidade|location|localiza/.test(hint)) setVal(el, cand.location, 'location');
      }
      if (atsName === 'teamtailor') {
        const consent = document.getElementById('candidate_consent_given');
        if (consent && !consent.checked) {
          consent.click();
          filled.push('teamtailor_consent');
        }
      }
      return { filled };
    }, { cand: c, atsName: ats });

    let uploaded = false;
    if (cvPath && existsSync(cvPath)) {
      const sel = ats === 'breezy' ? 'input[name="cResume"]' : 'input[type="file"]';
      const fi = page.locator(sel).first();
      if ((await fi.count()) > 0) {
        await fi.setInputFiles(cvPath).then(() => (uploaded = true)).catch(() => {});
      }
    }
    return { ats, url: page.url(), ...result, uploaded, pausedBeforeSubmit: true };
  } finally {
    await browser.close();
  }
}
