import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { recordDriverOutcome, routeDriver } from './drivers.mjs';
import { buildHitlDiff, loadPlaybook, pruneAxTree } from './jit.mjs';
import { loadVault, resolveWorkspace } from './ledger.mjs';

const require = createRequire(import.meta.url);

export function detectAts(rawUrl) {
  const routed = routeDriver(rawUrl);
  if (routed.matched) return routed.ats;
  const u = (rawUrl || '').toLowerCase();
  if (u.includes('indeed.com')) return 'indeed';
  if (u.includes('ashbyhq.com')) return 'ashby';
  if (u.includes('jobs.lever.co')) return 'lever';
  if (u.includes('breezy.hr')) return 'breezy';
  if (u.includes('myworkdayjobs.com')) return 'workday';
  if (u.includes('linkedin.com')) return 'linkedin';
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
    await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
    await page.waitForSelector('input, textarea, select, [contenteditable="true"]', { timeout: 3000 }).catch(() => {});
  }
  return { page, owned: !existing };
}

/**
 * 3-Layer Perception (AXTree + DOM controls/gates + optional surgical screenshot).
 */
export async function inspectForm(url, { cdpUrl, screenshotPath } = {}) {
  const browser = await connectCdp(cdpUrl);
  let page;
  let owned = false;
  try {
    ({ page, owned } = await getPage(browser, url));
    let axTree = [];
    if (page.accessibility?.snapshot) {
      const rawAx = await page.accessibility.snapshot({ interestingOnly: true }).catch(() => null);
      if (rawAx) axTree = pruneAxTree(rawAx);
    }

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
      const controls = [...document.querySelectorAll('input, textarea, select, .react-dropdown-select, [contenteditable="true"]')]
        .filter((el) => el.type !== 'hidden' && (el.type === 'file' || vis(el)))
        .map((el, idx) => {
          const vField = el.closest('.v-field, .v-input');
          const vLabel = vField ? vField.querySelector('label, .v-label')?.innerText || '' : '';
          const forLabel = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.innerText || '' : '';
          const isCe = el.getAttribute('contenteditable') === 'true';
          return {
            idx,
            kind: el.classList.contains('react-dropdown-select') ? 'react-select' : isCe ? 'contenteditable' : el.tagName.toLowerCase(),
            type: el.type || '',
            name: el.name || '',
            id: el.id || '',
            label: (forLabel || vLabel || el.getAttribute('aria-label') || el.placeholder || '').replace(/\s+/g, ' ').trim().slice(0, 80),
            value: (isCe ? el.innerText : el.value || '').slice(0, 80),
            required: Boolean(el.required),
          };
        });
      const buttons = [...document.querySelectorAll('button, input[type="submit"], [role="option"]')]
        .filter(vis)
        .map((b) => ({
          text: (b.innerText || b.value || '').replace(/\s+/g, ' ').trim().slice(0, 50),
          disabled: Boolean(b.disabled),
        }));
      return { url: location.href, title: document.title, gates, controls, buttons };
    });

    if (screenshotPath) {
      await page.screenshot({ path: screenshotPath, fullPage: false }).catch(() => {});
    }

    let gateState = 'ready';
    if (snap.gates.expired) gateState = 'expired';
    else if (snap.gates.cloudflare) gateState = 'cloudflare_wait';
    else if (snap.gates.smartapplyStuck) gateState = 'smartapply_stuck_abort';
    else if (snap.gates.captcha) gateState = 'human_gate_captcha';
    else if (snap.gates.loginRequired) gateState = 'login_required';

    return { ats: detectAts(snap.url), gateState, axTree, ...snap, screenshotPath: screenshotPath || null };
  } finally {
    if (owned && page) await page.close().catch(() => {});
    await browser.close();
  }
}

/**
 * JIT Deterministic Batch Execution + Self-Healing Deopt + HITL Diff.
 * Applies cached playbook selectors + heuristic contact fills + optional section plan,
 * returning only inferred/open/broken items for human review.
 */
export async function actOnForm(workspace, ledger, url, { cvPath, plan = null, cdpUrl } = {}) {
  const vault = loadVault(workspace);
  const cand = { ...ledger.candidate, ...vault };
  const ats = detectAts(url);
  const playbook = loadPlaybook(workspace, ats);
  const browser = await connectCdp(cdpUrl);
  try {
    const { page } = await getPage(browser, url);
    const execRes = await page.evaluate(({ c, pb, batchPlan }) => {
      const autoApplied = [];
      const inferred = [];
      const selfHealRequired = [];

      const setVal = (el, val, key, isInferred = false) => {
        if (!el || !val || el.disabled || el.readOnly) return false;
        const isCe = el.getAttribute('contenteditable') === 'true';
        const cur = (isCe ? el.innerText : el.value) || '';
        if (cur.trim()) return true;
        if (isCe) {
          el.focus();
          el.textContent = String(val);
          el.dispatchEvent(new Event('input', { bubbles: true }));
        } else {
          const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
          const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
          if (setter) setter.call(el, val);
          else el.value = val;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
        const after = (isCe ? el.innerText : el.value) || '';
        if (after.trim() !== String(val).trim()) {
          selfHealRequired.push({ key, reason: 'value_did_not_stick' });
          return false;
        }
        if (isInferred) inferred.push({ key, value: String(val).slice(0, 80) });
        else autoApplied.push(key);
        return true;
      };

      // 1. Playbook-cached deterministic selectors first (zero-token hot path)
      const fieldVals = { name: c.name, taxId: c.taxId, email: c.email, phone: c.phone, linkedin: c.linkedin };
      for (const [k, sel] of Object.entries(pb)) {
        if (k === 'file' || k === 'consentCheckbox') continue;
        const el = document.querySelector(sel);
        if (!el) {
          selfHealRequired.push({ key: k, selector: sel, reason: 'playbook_selector_miss' });
        } else if (fieldVals[k]) {
          setVal(el, fieldVals[k], k);
        }
      }

      // 2. Heuristic fallback for uncached fields
      for (const el of document.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=button]), textarea')) {
        const vField = el.closest('.v-field, .v-input');
        const vLabel = vField ? vField.querySelector('label, .v-label')?.innerText || '' : '';
        const forLabel = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.innerText || '' : '';
        const hint = `${el.name || ''} ${el.id || ''} ${el.placeholder || ''} ${el.getAttribute('aria-label') || ''} ${forLabel} ${vLabel}`.toLowerCase();

        if (el.type === 'email' || /\be-?mail\b/.test(hint)) setVal(el, c.email, 'email');
        else if (el.type === 'tel' || /\b(phone|telefone|celular|whatsapp)\b/.test(hint)) setVal(el, c.phone, 'phone');
        else if (/cpf|document\.value/.test(hint)) setVal(el, c.taxId, 'taxId');
        else if (/linkedin/.test(hint)) setVal(el, c.linkedin, 'linkedin');
        else if (/github/.test(hint)) setVal(el, c.github, 'github');
        else if (/portfolio|website|site pessoal/.test(hint)) setVal(el, c.website, 'website');
        else if (/first.?name|primeiro.?nome/.test(hint)) setVal(el, c.firstName, 'firstName');
        else if (/last.?name|sobrenome/.test(hint)) setVal(el, c.lastName, 'lastName');
        else if (/full.?name|nome completo|\bname\b|\bnome\b/.test(hint)) setVal(el, c.name, 'name');
        else if (/city|cidade|location|localiza/.test(hint)) setVal(el, c.location, 'location');
      }

      // 3. Optional section-level JSON batch plan
      for (const item of batchPlan?.fills || []) {
        const el = document.querySelector(item.selector);
        if (!el) selfHealRequired.push({ key: item.label || item.selector, selector: item.selector, reason: 'plan_selector_miss' });
        else setVal(el, item.value, item.label || item.selector, Boolean(item.inferred));
      }

      if (pb.consentCheckbox) {
        const consent = document.querySelector(pb.consentCheckbox);
        if (consent && !consent.checked) {
          consent.click();
          autoApplied.push('consentCheckbox');
        }
      }

      const activeGates = [];
      if (document.querySelector('iframe[src*="captcha"], iframe[src*="turnstile"], .h-captcha, .g-recaptcha')) {
        activeGates.push('human_gate_captcha');
      }
      return { autoApplied, inferred, selfHealRequired, activeGates };
    }, { c: cand, pb: playbook, batchPlan: plan });

    let uploaded = false;
    if (cvPath && existsSync(cvPath)) {
      const sel = playbook.file || 'input[type="file"]';
      const fi = page.locator(sel).first();
      if ((await fi.count()) > 0) {
        await fi.setInputFiles(cvPath).then(() => (uploaded = true)).catch(() => {});
      }
    }
    if (uploaded) execRes.autoApplied.push('cvUpload');

    const diff = buildHitlDiff({
      autoApplied: execRes.autoApplied,
      inferred: execRes.inferred,
      openQuestions: plan?.openQuestions || [],
      disclosures: plan?.disclosures || [],
      selfHealRequired: execRes.selfHealRequired,
      gates: execRes.activeGates,
    });
    recordDriverOutcome(workspace, ats, {
      ok: execRes.selfHealRequired.length === 0,
      deoptCount: execRes.selfHealRequired.length,
    });
    return { ats, url: page.url(), uploaded, ...diff };
  } finally {
    await browser.close();
  }
}
