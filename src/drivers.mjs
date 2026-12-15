import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveWorkspace } from './ledger.mjs';

const PACKAGE_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DRIVERS_DIR = join(PACKAGE_ROOT, 'skills');

/**
 * Layer 1 (HAL Kernel Router): load all ats-* driver manifests deterministically
 * without invoking an LLM. Specific drivers always outrank generic fallbacks.
 */
export function listDrivers() {
  if (!existsSync(DRIVERS_DIR)) return [];
  const drivers = [];
  for (const entry of readdirSync(DRIVERS_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith('ats-')) continue;
    const dir = join(DRIVERS_DIR, entry.name);
    const manifestPath = join(dir, 'manifest.json');
    if (!existsSync(manifestPath)) continue;
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    drivers.push({ id: entry.name, dir, manifest });
  }
  return drivers.sort((a, b) => (b.manifest.priority || 0) - (a.manifest.priority || 0));
}

export function routeDriver(rawUrl, domHints = []) {
  const url = (rawUrl || '').toLowerCase();
  const hints = domHints.map((h) => String(h).toLowerCase());
  for (const drv of listDrivers()) {
    const patterns = drv.manifest.urlPatterns || [];
    const domSigs = drv.manifest.domSignatures || [];
    const urlMatch = patterns.some((p) => url.includes(p.toLowerCase()));
    const domMatch = domSigs.some((sig) => hints.some((h) => h.includes(sig.toLowerCase())));
    if (urlMatch || domMatch) {
      return {
        matched: true,
        ats: drv.manifest.ats || drv.id.replace(/^ats-/, ''),
        driverId: drv.id,
        priority: drv.manifest.priority || 0,
        dir: drv.dir,
      };
    }
  }
  return { matched: false, ats: 'generic', driverId: null, priority: 0, dir: null };
}

/**
 * Progressive Disclosure:
 * Layer 2 (SKILL.md) and Layer 3 (selectors.json) are only read on match or deopt.
 */
export function loadDriverBundle(atsOrUrl) {
  const route = /^https?:/i.test(atsOrUrl || '')
    ? routeDriver(atsOrUrl)
    : listDrivers().find((d) => (d.manifest.ats || d.id.replace(/^ats-/, '')) === atsOrUrl) || null;
  const dir = route?.dir;
  if (!dir) return { ats: atsOrUrl || 'generic', driverId: null, skillDoc: '', selectors: {} };

  const skillPath = join(dir, 'SKILL.md');
  const selPath = join(dir, 'selectors.json');
  return {
    ats: route.ats || route.manifest?.ats,
    driverId: route.driverId || route.id,
    skillDoc: existsSync(skillPath) ? readFileSync(skillPath, 'utf8') : '',
    selectors: existsSync(selPath) ? JSON.parse(readFileSync(selPath, 'utf8')) : {},
  };
}

/**
 * Driver Telemetry: tracks hot-path hits vs self-healing deopts per ATS
 * to detect skill rot early.
 */
export function recordDriverOutcome(workspace, ats, { ok, deoptCount = 0 } = {}) {
  const dir = join(resolveWorkspace(workspace), '.coach');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'telemetry.json');
  const data = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const cur = data[ats] || { runs: 0, cleanHits: 0, deopts: 0, lastRun: null };
  cur.runs += 1;
  if (ok && deoptCount === 0) cur.cleanHits += 1;
  cur.deopts += deoptCount;
  cur.lastRun = new Date().toISOString();
  data[ats] = cur;
  writeFileSync(file, JSON.stringify(data, null, 2) + '\n', 'utf8');
  return cur;
}

export function readTelemetry(workspace) {
  const file = join(resolveWorkspace(workspace), '.coach', 'telemetry.json');
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
}
