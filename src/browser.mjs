import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { recordDriverOutcome, routeDriver } from './drivers.mjs';
import { buildHitlDiff, loadPlaybook, pruneAxTree } from './jit.mjs';
import { loadVault, resolveWorkspace } from './ledger.mjs';

const require = createRequire(import.meta.url);

const SENSITIVE_PII_SOURCE = String.raw`(?:^|[^a-z0-9])(?:cpf|cnpj|rg|document(?:o)?|passaporte|tax\s*id|senha|password|cep|endere[cç]o|address|street|rua|avenida|logradouro|bairro|complemento|postal|zip)(?:[^a-z0-9]|$)`;

/**
 * Pure classifier for fields that must never be auto-filled by the engine.
 * Includes CPF/CNPJ/RG/document/address/CEP and password fields.
 */
export function isSensitivePiiField(key = '', hint = '') {
  const text = `${key} ${hint}`
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_\-.]+/g, ' ')
    .toLowerCase()
    .replace(/\bendere[cç]o\s+(?:de\s+)?e\s*mail\b|\be\s*mail\s+address\b|\bemail\s+address\b/g, ' ');
  return new RegExp(SENSITIVE_PII_SOURCE, 'i').test(text);
}

const SUBMIT_TEXT_RE = /\b(?:enviar|submeter|submit|finalizar|concluir|aplicar\s+agora|send\s+application|apply\s+now)\b/i;

/**
 * Pure classifier for submit-like controls. "Continuar" and "Aceitar cookies"
 * are intentionally not submit-like.
 */
export function isSubmitLike(input = {}) {
  const o = typeof input === 'string' ? { text: input } : input || {};
  const text = String(o.text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const meta = `${o.selector || ''} ${o.type || ''} ${o.tag || ''} ${o.attrs || ''}`.toLowerCase();
  if (String(o.type || '').toLowerCase() === 'submit') return true;
  if (/\btype\s*[:=]\s*["']?submit\b/.test(meta)) return true;
  if (/\bsubmit\b/.test(meta)) return true;
  return SUBMIT_TEXT_RE.test(text);
}

export function normalizePageUrl(raw) {
  try {
    const u = new URL(String(raw));
    return { origin: u.origin, path: u.pathname.replace(/\/+$/, '') || '/' };
  } catch {
    const path = String(raw || '').split(/[?#]/)[0].replace(/\/+$/, '') || '/';
    return { origin: '', path };
  }
}

/**
 * Match exact origin+path or a path-segment prefix, never `/apply` -> `/application`.
 */
export function isSamePageUrl(pageUrl, targetUrl) {
  if (!pageUrl || !targetUrl) return false;
  const a = normalizePageUrl(pageUrl);
  const b = normalizePageUrl(targetUrl);
  if (a.origin !== b.origin) return false;
  if (a.path === b.path) return true;
  const prefix = b.path.endsWith('/') ? b.path : `${b.path}/`;
  return a.path.startsWith(prefix);
}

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

export function prepareSessionDir(workspace) {
  const dir = join(resolveWorkspace(workspace), '.coach');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    chmodSync(dir, 0o700);
  } catch {
    // Best effort on non-POSIX platforms.
  }
  const ignore = join(dir, '.gitignore');
  writeFileSync(ignore, '*\n', 'utf8');
  return { dir, file: join(dir, 'session.json'), ignore };
}

export function writeSessionFile(file, data) {
  writeFileSync(file, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  try {
    chmodSync(file, 0o600);
  } catch {
    // Best effort on non-POSIX platforms.
  }
  return file;
}

export async function manageSession(workspace, action, { cdpUrl } = {}) {
  const { dir, file } = prepareSessionDir(workspace);
  const browser = await connectCdp(cdpUrl);
  try {
    const ctx = browser.contexts()[0];
    if (action === 'save') {
      const cookies = await ctx.cookies();
      writeSessionFile(file, { savedAt: new Date().toISOString(), cookies });
      return { action: 'save', count: cookies.length, file, dir };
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
  const existing = ctx.pages().find((p) => isSamePageUrl(p.url(), url));
  const page = existing || (await ctx.newPage());
  if (!existing && url) {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
    await page.waitForSelector('input, textarea, select, [contenteditable="true"]', { timeout: 3000 }).catch(() => {});
  }
  return { page, owned: !existing };
}

function hasConfirmation(low) {
  const re = /candidatura finalizada|candidatura enviada|application submitted|thank you for applying/gi;
  let m;
  while ((m = re.exec(low))) {
    const before = low.slice(Math.max(0, m.index - 35), m.index);
    if (/(?:ap[oó]s|depois de|ao|quando|se|assim que|after|once|when)\s+(?:a\s+|o\s+|the\s+)?$/i.test(before)) continue;
    return true;
  }
  return false;
}

export function detectOutcome(url, bodyText = '') {
  const u = (url || '').toLowerCase();
  const low = (bodyText || '').toLowerCase();
  if (/\/reproved\b/.test(u) || /não avançou nesta etapa|infelizmente não foi possível|candidatura reprovada/.test(low)) {
    return 'rejected_knockout';
  }
  if (hasConfirmation(low)) {
    return 'confirmed_applied';
  }
  return 'in_progress';
}

/**
 * Shared gate detection used by both inspectForm and actOnForm.
 * Text signals are intentionally specific to avoid false positives such as
 * generic "um momento" marketing copy or "entrar com" buttons.
 */
export function detectGates({
  text = '',
  bodyText = '',
  url = '',
  title = '',
  hasPassword = false,
  hasFileInput = false,
  hasCaptcha = false,
  hasChallenge = false,
  outcome = 'in_progress',
} = {}) {
  const low = String(text || bodyText || '').toLowerCase();
  const head = low.slice(0, 2500);
  const titleLow = String(title || '').toLowerCase();
  const urlLow = String(url || '').toLowerCase();
  const gates = {
    expired:
      /vaga expirou|no longer accepting|position has been filled|vaga encerrada|inscri[cç][oõ]es encerradas/.test(low) ||
      /\bencerrada\b/.test(titleLow),
    cloudflare:
      /just a moment|checking your browser|verifica[cç][aã]o de seguran[cç]a|verify you are human|cf-challenge/.test(low) ||
      /just a moment|checking your browser|attention required/.test(titleLow) ||
      urlLow.includes('challenge-platform') ||
      urlLow.includes('/cdn-cgi/challenge') ||
      Boolean(hasChallenge),
    captcha: Boolean(hasCaptcha),
    smartapplyStuck: low.includes('preparando a avaliação'),
    loginRequired:
      Boolean(hasPassword) ||
      /\/login\b|\/signin\b|\/sign-in\b|\/auth\b/.test(urlLow) ||
      /\b(?:login|sign in|entrar)\b/.test(titleLow) ||
      /faça login para continuar|sign in to continue|entre para continuar/.test(head),
  };
  void hasFileInput;
  let gateState = 'ready';
  if (outcome === 'rejected_knockout') gateState = 'rejected_knockout';
  else if (gates.expired) gateState = 'expired';
  else if (gates.cloudflare) gateState = 'cloudflare_wait';
  else if (gates.smartapplyStuck) gateState = 'smartapply_stuck_abort';
  else if (gates.captcha) gateState = 'human_gate_captcha';
  else if (gates.loginRequired) gateState = 'login_required';
  return { gates, gateState };
}

export function normalizeCdpAxNodes(nodes = []) {
  if (!Array.isArray(nodes) || nodes.length === 0) return null;
  const map = new Map();
  for (const node of nodes) {
    if (node && node.nodeId !== undefined) map.set(node.nodeId, node);
  }
  if (map.size === 0) return null;
  const parentIds = new Set();
  for (const node of map.values()) {
    for (const id of node.childIds || []) parentIds.add(id);
  }
  const root =
    [...map.values()].find((n) => n.role?.value === 'RootWebArea' || n.role === 'RootWebArea') ||
    [...map.values()].find((n) => !parentIds.has(n.nodeId)) ||
    nodes[0];
  const seen = new Set();
  const prop = (node, name) => (node.properties || []).find((p) => p.name === name)?.value?.value;

  function normalize(node) {
    if (!node || seen.has(node.nodeId)) return null;
    seen.add(node.nodeId);
    const role = typeof node.role === 'string' ? node.role : node.role?.value || '';
    const name = typeof node.name === 'string' ? node.name : node.name?.value || '';
    const out = { role, name };
    const value = node.value?.value ?? (typeof node.value === 'string' ? node.value : undefined);
    if (value !== undefined && value !== '') out.value = value;
    const checked = prop(node, 'checked');
    if (checked !== undefined) out.checked = checked === true || checked === 'true';
    const disabled = prop(node, 'disabled');
    if (disabled === true || disabled === 'true') out.disabled = true;
    const required = prop(node, 'required');
    if (required === true || required === 'true') out.required = true;
    const children = (node.childIds || [])
      .map((id) => map.get(id))
      .filter(Boolean)
      .map(normalize)
      .filter(Boolean);
    if (children.length) out.children = children;
    return out;
  }
  return normalize(root);
}

export function cdpAxNodesToPruned(nodes = [], maxNodes = 60) {
  const tree = normalizeCdpAxNodes(nodes);
  return tree ? pruneAxTree(tree, maxNodes) : [];
}

async function readGateSnapshot(page) {
  const raw = await page.evaluate(() => {
    const controls = [
      ...document.querySelectorAll('button, input[type="submit"], input[type="button"], [role="button"], [role="option"]'),
    ]
      .map((el) => ({
        tag: el.tagName.toLowerCase(),
        type: String(el.getAttribute('type') || '').toLowerCase(),
        text: (el.innerText || el.value || '').replace(/\s+/g, ' ').trim().slice(0, 120),
      }))
      .filter((x) => x.text || x.type === 'submit');
    return {
      url: location.href,
      title: document.title,
      bodyText: (document.body?.innerText || '').toLowerCase(),
      hasPassword: Boolean(document.querySelector('input[type="password"]')),
      hasFileInput: Boolean(document.querySelector('input[type="file"]')),
      hasCaptcha: Boolean(
        document.querySelector('iframe[src*="captcha"], iframe[src*="turnstile"], .h-captcha, .g-recaptcha')
      ),
      hasChallenge: Boolean(
        document.querySelector('#challenge-form, .cf-turnstile, [id*="cf-challenge"], script[src*="challenge-platform"]')
      ),
      controls,
    };
  });
  const outcome = detectOutcome(raw.url, raw.bodyText);
  const { gates, gateState } = detectGates({ ...raw, outcome });
  return {
    ...raw,
    outcome,
    gates,
    gateState,
    submitDetected: raw.controls.some((control) => isSubmitLike(control)),
  };
}

/**
 * 3-Layer Perception (CDP AXTree + DOM controls/gates + ancestral label fallback + outcome).
 */
export async function inspectForm(url, { cdpUrl, screenshotPath } = {}) {
  const browser = await connectCdp(cdpUrl);
  let page;
  let owned = false;
  try {
    ({ page, owned } = await getPage(browser, url));
    const gateSnap = await readGateSnapshot(page);

    let axTree = [];
    let axTreeError = null;
    try {
      const client = await page.context().newCDPSession(page);
      try {
        const { nodes } = await client.send('Accessibility.getFullAXTree');
        axTree = cdpAxNodesToPruned(nodes);
      } finally {
        await client.detach().catch(() => {});
      }
    } catch (err) {
      axTreeError = err?.message || String(err);
    }

    const snap = await page.evaluate(() => {
      const vis = (el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      };
      const genericPlaceholder = /^(enter|search|select|choose|digite|selecione|escolha|\.{3})?$/i;
      const findAncestralLabel = (el) => {
        let cur = el.parentElement;
        for (let depth = 0; depth < 3 && cur; depth++, cur = cur.parentElement) {
          const lbl = cur.querySelector('label, legend, [class*="label"], [class*="question"]');
          if (lbl && lbl.innerText) {
            const txt = lbl.innerText.replace(/\s+/g, ' ').trim();
            if (txt && txt.length < 140) return txt;
          }
          const prev = cur.previousElementSibling;
          if (prev && prev.innerText) {
            const txt = prev.innerText.replace(/\s+/g, ' ').trim();
            if (txt && txt.length < 140) return txt;
          }
        }
        return '';
      };
      const controls = [...document.querySelectorAll('input, textarea, select, .react-dropdown-select, [contenteditable="true"]')]
        .filter((el) => el.type !== 'hidden' && (el.type === 'file' || vis(el)))
        .map((el, idx) => {
          const vField = el.closest('.v-field, .v-input');
          const vLabel = vField ? vField.querySelector('label, .v-label')?.innerText || '' : '';
          const forLabel = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.innerText || '' : '';
          const isCe = el.getAttribute('contenteditable') === 'true';
          let label = (forLabel || vLabel || el.getAttribute('aria-label') || el.placeholder || '').replace(/\s+/g, ' ').trim();
          if (!label || genericPlaceholder.test(label)) {
            label = findAncestralLabel(el) || label;
          }
          return {
            idx,
            kind: el.classList.contains('react-dropdown-select') ? 'react-select' : isCe ? 'contenteditable' : el.tagName.toLowerCase(),
            type: el.type || '',
            name: el.name || '',
            id: el.id || '',
            label: label.slice(0, 100),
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
      return { controls, buttons };
    });

    if (screenshotPath) {
      await page.screenshot({ path: screenshotPath, fullPage: false }).catch(() => {});
    }

    return {
      ats: detectAts(gateSnap.url),
      gateState: gateSnap.gateState,
      outcome: gateSnap.outcome,
      axTree,
      ...(axTreeError ? { axTreeError } : {}),
      url: gateSnap.url,
      title: gateSnap.title,
      bodySample: gateSnap.bodyText.slice(0, 1500),
      gates: gateSnap.gates,
      ...snap,
      screenshotPath: screenshotPath || null,
    };
  } finally {
    if (owned && page) await page.close().catch(() => {});
    await browser.close();
  }
}

/**
 * JIT Deterministic Batch Execution + Self-Healing Deopt + HITL Diff.
 * Gates abort before mutations/upload, sensitive PII fields and submit clicks
 * are never auto-filled/clicked, and only non-sensitive failures go to self-heal.
 */
export async function actOnForm(workspace, ledger, url, { cvPath, plan = null, cdpUrl } = {}) {
  const vault = loadVault(workspace);
  const { taxId: _taxId, address: _address, ...safeCandidate } = { ...(ledger.candidate || {}), ...vault };
  const ats = detectAts(url);
  const playbook = loadPlaybook(workspace, ats);
  const browser = await connectCdp(cdpUrl);
  try {
    const { page } = await getPage(browser, url);
    const initialGate = await readGateSnapshot(page);
    if (initialGate.gateState !== 'ready') {
      const diff = buildHitlDiff({ gates: [initialGate.gateState], submitBlocked: false });
      return {
        ats,
        url: page.url(),
        gateState: initialGate.gateState,
        outcome: initialGate.outcome,
        uploaded: false,
        autoApplied: [],
        ...diff,
        aborted: true,
        reason: initialGate.gateState,
      };
    }

    const submitDetected = initialGate.submitDetected;
    const execRes = await page.evaluate(
      ({ c, pb, batchPlan, piiPattern }) => {
        const autoApplied = [];
        const inferred = [];
        const selfHealRequired = [];
        const openQuestions = [];
        const piiRe = new RegExp(piiPattern, 'i');

        const isSensitive = (...parts) => {
          const text = parts
            .filter(Boolean)
            .join(' ')
            .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
            .replace(/[_\-.]+/g, ' ')
            .toLowerCase()
            .replace(/\bendere[cç]o\s+(?:de\s+)?e\s*mail\b|\be\s*mail\s+address\b|\bemail\s+address\b/g, ' ');
          return piiRe.test(text);
        };
        const addOpenQuestion = (item) => {
          if (!openQuestions.some((q) => q.key === item.key && q.reason === item.reason)) openQuestions.push(item);
        };

        const setVal = (el, val, key, isInferred = false) => {
          if (!el || val === undefined || val === null || String(val) === '' || el.disabled || el.readOnly) return false;
          const hint = `${el.name || ''} ${el.id || ''} ${el.getAttribute('autocomplete') || ''} ${el.getAttribute('aria-label') || ''} ${el.placeholder || ''}`;
          if (String(el.type || '').toLowerCase() === 'password' || isSensitive(key, hint)) return false;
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
        const fieldVals = {
          name: c.name,
          email: c.email,
          phone: c.phone,
          linkedin: c.linkedin,
          github: c.github,
          website: c.website,
          firstName: c.firstName,
          lastName: c.lastName,
          location: c.location,
        };
        for (const [k, sel] of Object.entries(pb)) {
          if (k === 'file' || k === 'consentCheckbox') continue;
          if (isSensitive(k, sel)) {
            addOpenQuestion({ key: k, selector: sel, reason: 'sensitive_pii_human_only' });
            continue;
          }
          const el = document.querySelector(sel);
          if (!el) {
            selfHealRequired.push({ key: k, selector: sel, reason: 'playbook_selector_miss' });
          } else if (fieldVals[k]) {
            setVal(el, fieldVals[k], k);
          }
        }

        // 2. Heuristic fallback for uncached fields (sensitive fields are handoff human)
        let fieldIndex = 0;
        for (const el of document.querySelectorAll(
          'input:not([type=hidden]):not([type=submit]):not([type=button]), textarea'
        )) {
          fieldIndex++;
          const vField = el.closest('.v-field, .v-input');
          const vLabel = vField ? vField.querySelector('label, .v-label')?.innerText || '' : '';
          const forLabel = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.innerText || '' : '';
          const hint = `${el.name || ''} ${el.id || ''} ${el.placeholder || ''} ${el.getAttribute('aria-label') || ''} ${el.getAttribute('autocomplete') || ''} ${forLabel} ${vLabel}`.toLowerCase();
          if (String(el.type || '').toLowerCase() === 'password' || isSensitive('', hint)) {
            addOpenQuestion({
              key: el.name || el.id || `sensitive_${fieldIndex}`,
              label: (forLabel || vLabel || el.placeholder || '').trim().slice(0, 80),
              reason: 'sensitive_pii_human_only',
            });
            continue;
          }
          if (el.type === 'email' || /\be-?mail\b/.test(hint)) setVal(el, c.email, 'email');
          else if (el.type === 'tel' || /\b(phone|telefone|celular|whatsapp)\b/.test(hint)) setVal(el, c.phone, 'phone');
          else if (/linkedin/.test(hint)) setVal(el, c.linkedin, 'linkedin');
          else if (/github/.test(hint)) setVal(el, c.github, 'github');
          else if (/portfolio|website|site pessoal/.test(hint)) setVal(el, c.website, 'website');
          else if (/first.?name|primeiro.?nome/.test(hint)) setVal(el, c.firstName, 'firstName');
          else if (/last.?name|sobrenome/.test(hint)) setVal(el, c.lastName, 'lastName');
          else if (/full.?name|nome completo|\bname\b|\bnome\b/.test(hint)) setVal(el, c.name, 'name');
          else if (/city|cidade|location|localiza/.test(hint)) setVal(el, c.location, 'location');
        }

        // 3. Optional section-level JSON batch plan (fills, selects, radios)
        for (const item of batchPlan?.fills || []) {
          const el = document.querySelector(item.selector);
          const domHint = el
            ? `${el.name || ''} ${el.id || ''} ${el.getAttribute('aria-label') || ''} ${el.getAttribute('autocomplete') || ''} ${el.placeholder || ''}`
            : '';
          if (isSensitive(item.label || item.key || '', `${item.selector || ''} ${domHint} ${item.value || ''}`)) {
            addOpenQuestion({ key: item.label || item.selector, selector: item.selector, reason: 'sensitive_pii_human_only' });
            continue;
          }
          if (!el) selfHealRequired.push({ key: item.label || item.selector, selector: item.selector, reason: 'plan_selector_miss' });
          else setVal(el, item.value, item.label || item.selector, Boolean(item.inferred));
        }
        for (const selItem of batchPlan?.selects || []) {
          const el = document.querySelector(selItem.selector);
          if (isSensitive(selItem.label || selItem.key || '', `${selItem.selector || ''} ${el ? el.name || '' : ''}`)) {
            addOpenQuestion({ key: selItem.label || selItem.selector, selector: selItem.selector, reason: 'sensitive_pii_human_only' });
            continue;
          }
          if (!el) {
            selfHealRequired.push({ key: selItem.label || selItem.selector, selector: selItem.selector, reason: 'select_miss' });
          } else {
            const opt = [...(el.options || [])].find(
              (o) => o.value === selItem.value || (o.text || '').toLowerCase().includes(String(selItem.value).toLowerCase())
            );
            if (opt) {
              el.value = opt.value;
              el.dispatchEvent(new Event('change', { bubbles: true }));
              autoApplied.push(selItem.label || selItem.selector);
            } else {
              selfHealRequired.push({ key: selItem.label || selItem.selector, selector: selItem.selector, reason: 'select_option_miss' });
            }
          }
        }
        for (const rad of batchPlan?.radios || []) {
          const group = [...document.querySelectorAll(`input[type="radio"][name="${CSS.escape(rad.name)}"]`)];
          const hit = group.find((r) => {
            const lbl = r.closest('label') || (r.id ? document.querySelector(`label[for="${CSS.escape(r.id)}"]`) : null);
            const txt = (lbl?.innerText || r.value || '').toLowerCase();
            return rad.labelContains ? txt.includes(String(rad.labelContains).toLowerCase()) : r.value === rad.value;
          });
          if (!hit) {
            selfHealRequired.push({ key: rad.name, reason: 'radio_miss' });
          } else {
            (hit.closest('label') || hit).click();
            autoApplied.push(`radio:${rad.name}`);
          }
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
        return { autoApplied, inferred, selfHealRequired, openQuestions, activeGates };
      },
      { c: safeCandidate, pb: playbook, batchPlan: plan, piiPattern: SENSITIVE_PII_SOURCE }
    );

    let uploaded = false;
    if (cvPath && existsSync(cvPath)) {
      const sel = playbook.file || 'input[type="file"]';
      const fi = page.locator(sel).first();
      if ((await fi.count()) > 0) {
        await fi.setInputFiles(cvPath).then(() => (uploaded = true)).catch(() => {});
      }
    }
    if (uploaded) execRes.autoApplied.push('cvUpload');

    // 4. Optional non-submit clicks (cookies, "Continuar") with strict 5s timeout
    const blockedSubmitClicks = [];
    for (const clk of plan?.clicks || []) {
      const locator = clk.selector
        ? page.locator(clk.selector).first()
        : page.locator('button, [role="button"], [role="option"]').filter({ hasText: clk.text }).first();
      let meta = { text: clk.text, selector: clk.selector };
      try {
        if ((await locator.count()) > 0) {
          const domMeta = await locator.evaluate((el) => ({
            tag: el.tagName.toLowerCase(),
            type: String(el.getAttribute('type') || '').toLowerCase(),
            text: (el.innerText || el.value || '').trim(),
            attrs: (el.outerHTML || '').slice(0, 200),
          }));
          meta = { ...clk, ...domMeta };
        }
      } catch {
        // Fall back to plan metadata if the locator cannot be evaluated.
      }
      if (isSubmitLike(meta)) {
        const item = { key: clk.text || clk.selector || 'submit', selector: clk.selector, reason: 'submit_requires_human' };
        execRes.openQuestions.push(item);
        blockedSubmitClicks.push(item);
        continue;
      }
      await locator.click({ timeout: clk.timeoutMs || 5000 }).catch(() => {
        execRes.selfHealRequired.push({ key: clk.text || clk.selector, reason: 'click_timeout_or_miss' });
      });
      await page.waitForTimeout(800);
    }

    const finalGate = await readGateSnapshot(page);
    const outcome = finalGate.outcome;
    const gates = [...execRes.activeGates];
    if (finalGate.gateState !== 'ready' && !gates.includes(finalGate.gateState)) gates.push(finalGate.gateState);
    const diff = buildHitlDiff({
      autoApplied: execRes.autoApplied,
      inferred: execRes.inferred,
      openQuestions: [...(plan?.openQuestions || []), ...execRes.openQuestions],
      disclosures: plan?.disclosures || [],
      selfHealRequired: execRes.selfHealRequired,
      gates: outcome === 'rejected_knockout' && !gates.includes('rejected_knockout') ? [...gates, 'rejected_knockout'] : gates,
      submitBlocked: Boolean(submitDetected || blockedSubmitClicks.length > 0),
    });
    recordDriverOutcome(workspace, ats, {
      ok: execRes.selfHealRequired.length === 0,
      deoptCount: execRes.selfHealRequired.length,
    });
    return { ats, url: page.url(), outcome, uploaded, ...diff };
  } finally {
    await browser.close();
  }
}
