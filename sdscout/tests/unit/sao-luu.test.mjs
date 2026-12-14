import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chonBanCanXoa, tenFileSaoLuu, saoLuu, SO_BAN_GIU } from '../../src/chung/sao-luu.mjs';

const ten = (i) => `sdscout-202612${String(i).padStart(2, '0')}-023000.dump`;

test('tên file theo giờ VN', () => {
  assert.equal(tenFileSaoLuu(new Date('2026-12-11T19:30:05Z')), 'sdscout-20261212-023005.dump');
});

test('luật giữ 14 bản gần nhất: xoá bản cũ, không đụng file lạ', () => {
  const ds = Array.from({ length: 20 }, (_, i) => ten(i + 1)).concat(['ghi-chu.txt', 'sdscout-20261201-023000.dump.tmp', 'khac-20200101-000000.dump']);
  const xoa = chonBanCanXoa(ds);
  assert.equal(SO_BAN_GIU, 14);
  assert.deepEqual(xoa.sort(), Array.from({ length: 6 }, (_, i) => ten(i + 1)));
  assert.deepEqual(chonBanCanXoa(ds.slice(0, 14)), []); // đúng 14 -> không xoá
  assert.deepEqual(chonBanCanXoa([]), []);
});

test('saoLuu: ghi file quyền 600, thư mục 700, xoá bản cũ; file lạ còn nguyên', async () => {
  const d = join(mkdtempSync(join(tmpdir(), 'sl-')), 'sdscout');
  const gia = async (_c, _u, _d, f) => writeFileSync(f, Buffer.concat([Buffer.from('PGDMP'), Buffer.alloc(300, 1)]));
  for (let i = 1; i <= 16; i++) {
    await saoLuu({ thuMuc: d, now: new Date(Date.UTC(2026, 11, i, 0, 0, 0)), chayLenh: gia });
  }
  const ds = readdirSync(d).sort();
  assert.equal(ds.length, 14);
  assert.equal(ds[0], 'sdscout-20261203-070000.dump');
  assert.equal(statSync(join(d, ds[0])).mode & 0o777, 0o600);
  assert.equal(statSync(d).mode & 0o777, 0o700);
});

test('saoLuu: file rỗng / sai định dạng / lệnh lỗi = lỗi, không để lại file', async () => {
  const d = mkdtempSync(join(tmpdir(), 'sl-'));
  await assert.rejects(saoLuu({ thuMuc: d, chayLenh: async (_c, _u, _d, f) => writeFileSync(f, '') }), /rỗng/);
  await assert.rejects(saoLuu({ thuMuc: d, chayLenh: async (_c, _u, _d, f) => writeFileSync(f, 'x'.repeat(500)) }), /định dạng/);
  await assert.rejects(saoLuu({ thuMuc: d, chayLenh: async () => { throw new Error('pg_dump thoát mã 1'); } }), /mã 1/);
  assert.deepEqual(readdirSync(d), []);
  assert.equal(existsSync(join(d, 'x')), false);
});
