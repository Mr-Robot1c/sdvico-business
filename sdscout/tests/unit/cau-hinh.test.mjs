import test from 'node:test';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { napNganh, napKhuVuc, napScout, napDiemScout, kiemNganh, kiemKhuVuc } from '../../src/chung/cau-hinh.mjs';

test('cấu hình thật nạp được và qua kiểm khuôn', () => {
  assert.equal(napNganh('nha-khoa').khach_la_ca_nhan, true);
  const kv = napKhuVuc('q3-hcm');
  assert.ok(kv.da_giac.length >= 20 && kv.da_giac.length <= 60, 'vài chục đỉnh');
  assert.ok(kv.nguon.ten.includes('OpenStreetMap'));
  assert.equal(napScout().maps.tran_truy_van_moi_gio, 30);
  assert.equal(napDiemScout().tieu_chi.T1.toi_da, 15);
});

test('ngành / khu vực không có trong config -> báo lỗi rõ, không mở lượt (R1)', () => {
  assert.throws(() => napNganh('khong-co'), /chưa có trong cấu hình/);
  assert.throws(() => napKhuVuc('khong-co'), /chưa có trong cấu hình/);
  assert.throws(() => napNganh('../etc/passwd'), /không hợp lệ/);
});

test('kiểm khuôn bắt cấu hình sai', () => {
  assert.throws(() => kiemNganh({ ma: 'x', tu_khoa_maps: [], loai_hinh_chap_nhan: ['a'], khach_la_ca_nhan: true }, 'x'), /tu_khoa_maps/);
  assert.throws(() => kiemNganh({ ma: 'y', tu_khoa_maps: ['a'], loai_hinh_chap_nhan: ['a'], khach_la_ca_nhan: true }, 'x'), /"ma"/);
  assert.throws(() => kiemKhuVuc({ ma: 'k', da_giac: [[1, 2]], khung_bao: {}, nguon: { ten: 'x' } }, 'k'), /da_giac/);
});

test('AC-4: thêm ngành thử chỉ bằng file config, không sửa src/', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'scout-cfg-'));
  cpSync(fileURLToPath(new URL('../../config', import.meta.url)), tmp, { recursive: true });
  writeFileSync(join(tmp, 'nganh', 'thu.json'), JSON.stringify({ ma: 'thu', tu_khoa_maps: ['tiệm thử A', 'tiệm thử B'], loai_hinh_chap_nhan: ['Tiệm thử'], khach_la_ca_nhan: false }));
  const kq = execFileSync(process.execPath, ['--input-type=module', '-e',
    `import {napNganh} from ${JSON.stringify(new URL('../../src/chung/cau-hinh.mjs', import.meta.url).href)}; console.log(JSON.stringify(napNganh('thu').tu_khoa_maps))`],
  { env: { ...process.env, SCOUT_CONFIG_DIR: tmp } }).toString();
  assert.deepEqual(JSON.parse(kq), ['tiệm thử A', 'tiệm thử B']);
});
