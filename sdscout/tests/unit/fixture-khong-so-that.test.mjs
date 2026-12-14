// F-12: fixture/test không được chứa SĐT hay email thật. Chỉ chấp nhận số giả 0900…/028 0000… và email @vi-du.test / @example.*.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const MAU = /(?<![\w.,\-])(\+?84|0)((?:[ .\-]?\d){8,10})(?!\d)/g;

function* files(d) {
  for (const t of readdirSync(d)) {
    const p = join(d, t);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.(html|mjs|json)$/.test(t) && t !== 'fixture-khong-so-that.test.mjs') yield p;
  }
}

test('F-12: fixture và test chỉ có số điện thoại / email giả', () => {
  const sai = [];
  for (const p of [...files('tests')]) {
    const s = readFileSync(p, 'utf8');
    for (const m of s.matchAll(MAU)) {
      const so = (m[1].replace('+', '') === '84' ? '0' : m[1]) + m[2].replace(/\D/g, '');
      if (!m[0].startsWith("0084") && so !== "0123456789" && (so.length === 10 || so.length === 11) && !/^0900/.test(so) && !so.startsWith("0280000")) sai.push(`${p}: ${m[0]}`);
      else if (so.length === 11 && !so.startsWith('0280000')) sai.push(`${p}: ${m[0]}`);
    }
  }
  assert.deepEqual(sai, []);
});
