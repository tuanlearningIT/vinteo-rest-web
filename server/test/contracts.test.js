import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MOSAICS, MOSAIC_LIST, panelCount } from '../dist/shared/mosaics.js';
import { ROLES, can, getRoleLabel } from '../dist/shared/rbac.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..');

function loadLocaleObject(file) {
  const src = fs
    .readFileSync(file, 'utf8')
    .replace(/import .*?;\n/g, '')
    .replace(/export const \w+(?::[^=]+)?\s*=/, 'return')
    .replace(/as const;?\s*$/, ';');
  return new Function(src)();
}

function flatten(obj, prefix = '') {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) Object.assign(out, flatten(v, key));
    else out[key] = v;
  }
  return out;
}

function loadAllTranslations(lang) {
  return {
    ...flatten(loadLocaleObject(path.join(repoRoot, `web/src/i18n/locales/${lang}/common.ts`))),
    ...flatten(loadLocaleObject(path.join(repoRoot, `web/src/i18n/locales/${lang}/admin.ts`)), 'admin'),
    ...flatten(loadLocaleObject(path.join(repoRoot, `web/src/i18n/locales/${lang}/calendar.ts`)), 'calendar'),
  };
}

function walkTsFiles(dir) {
  const res = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) res.push(...walkTsFiles(full));
    else if (/\.(ts|tsx)$/.test(entry.name)) res.push(full);
  }
  return res;
}

test('i18n parity: EN and VI locales share identical keys and cover all static t() calls', () => {
  const enFlat = loadAllTranslations('en');
  const viFlat = loadAllTranslations('vi');

  const missingInVi = Object.keys(enFlat).filter((k) => !(k in viFlat));
  const missingInEn = Object.keys(viFlat).filter((k) => !(k in enFlat));
  assert.deepEqual(missingInVi, [], `Keys missing in VI: ${missingInVi.join(', ')}`);
  assert.deepEqual(missingInEn, [], `Keys missing in EN: ${missingInEn.join(', ')}`);

  const webSrc = path.join(repoRoot, 'web', 'src');
  const usedKeys = new Set();
  for (const file of walkTsFiles(webSrc)) {
    const txt = fs.readFileSync(file, 'utf8');
    for (const m of txt.matchAll(/\bt\(\s*["']([a-zA-Z0-9_.-]+)["']/g)) {
      usedKeys.add(m[1]);
    }
  }
  assert.ok(usedKeys.size > 500, 'Expected substantial static i18n coverage');

  const missingUsedEn = [...usedKeys].filter(
    (k) => !(k in enFlat) && !(`${k}_one` in enFlat) && !(`${k}_other` in enFlat)
  );
  const missingUsedVi = [...usedKeys].filter(
    (k) => !(k in viFlat) && !(`${k}_one` in viFlat) && !(`${k}_other` in viFlat)
  );
  assert.deepEqual(missingUsedEn, [], `Used t() keys missing in EN: ${missingUsedEn.join(', ')}`);
  assert.deepEqual(missingUsedVi, [], `Used t() keys missing in VI: ${missingUsedVi.join(', ')}`);
});

test('shared contracts: mosaics geometry and RBAC role invariants hold', () => {
  assert.ok(MOSAIC_LIST.length >= 25);
  assert.equal(panelCount('105'), 0);
  assert.equal(panelCount('4'), 8);
  assert.equal(MOSAICS['1']?.cells.length, 4);

  for (const def of MOSAIC_LIST) {
    if (def.auto) {
      assert.equal(def.cells.length, 0);
    } else {
      assert.ok(def.cells.length > 0, `Mosaic ${def.code} must define cells`);
      for (const cell of def.cells) {
        assert.ok(cell.x >= 0 && cell.y >= 0 && cell.w > 0 && cell.h > 0);
        assert.ok(cell.x + cell.w <= 1.001 && cell.y + cell.h <= 1.001);
      }
    }
  }

  assert.equal(can('admin', 'admin'), true);
  assert.equal(can('operator', 'admin'), false);
  assert.equal(can('operator', 'console'), true);
  assert.equal(can('auditor', 'audit.view'), true);
  assert.equal(can('user', 'recordings.delete'), false);
  assert.equal(can(null, 'console'), false);
  assert.ok(getRoleLabel('admin') === ROLES.admin.label);
});
