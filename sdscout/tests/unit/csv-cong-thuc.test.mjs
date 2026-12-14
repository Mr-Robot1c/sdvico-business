import test from 'node:test';
import assert from 'node:assert/strict';
import { taoCsv, chanCongThuc } from '../../src/cli/lenh-xem.mjs';

test('CSV: ô bắt đầu = + - @ được chặn công thức', () => {
  for (const t of ['=HYPERLINK("x")', '+84900000001', '-1+1', '@SUM(A1)']) assert.equal(chanCongThuc(t), `'${t}`);
  assert.equal(chanCongThuc('Nha khoa A'), 'Nha khoa A');
  const csv = taoCsv([{ hang: 'A', ten: '=cmd|calc', phan_khuc: 'a, b' }]);
  assert.ok(csv.split('\n')[1].startsWith(",A,'=cmd|calc,\"a, b\""));
});
