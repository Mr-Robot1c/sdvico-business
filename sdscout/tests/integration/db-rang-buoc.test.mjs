import test from 'node:test';
import assert from 'node:assert/strict';
import { BO_QUA, taoDbTam } from './_db.mjs';
import { migrateLui, migrateLen, dsMigration } from '../../src/chung/migrate.mjs';

const opt = { skip: BO_QUA };
let d;
test.before(async () => { if (!BO_QUA) d = await taoDbTam(); });
test.after(async () => { await d?.bo(); });

async function luot(khuVuc = 'kv-a') {
  const r = await d.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa, ngay_mo) VALUES ('n', $1, '[]', now()::date - (random()*1000)::int) RETURNING id`, [khuVuc + Math.random()]);
  return r.rows[0].id;
}
async function coSo(ma, luotId, extra = {}) {
  const r = await d.admin.query(
    `INSERT INTO scout.co_so (ma_dia_diem_maps, ten, ten_chuan_hoa, link_maps, lat, lng, nganh, khu_vuc, luot_dau_tien_id, trang_thai, ly_do_loai, plus_code)
     VALUES ($1,'T','t','https://x',10.77,106.68,'n','k',$2,$3,$4,$5) RETURNING id`, [ma, luotId, extra.trang_thai ?? 'Đã tìm thấy', extra.ly_do ?? null, extra.plus ?? null]);
  return r.rows[0].id;
}

test('migration: áp đủ, áp lại không đổi, lùi rồi áp lại được (bản lùi)', opt, async () => {
  assert.deepEqual(await migrateLen(d.admin), []);
  const lui = await migrateLui(d.admin, { soBuoc: dsMigration().length });
  assert.equal(lui.length, dsMigration().length);
  assert.equal((await d.admin.query(`SELECT count(*)::int n FROM information_schema.schemata WHERE schema_name = 'scout'`)).rows[0].n, 0);
  assert.equal((await migrateLen(d.admin, { matKhauWorker: d.matKhauWorker })).length, dsMigration().length);
});

test('AC-70: worker không phải quản trị, không tạo role/DB, không xoá được co_so, xoá được liên hệ', opt, async () => {
  const w = (await d.worker.query(`SELECT rolsuper, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname = current_user`)).rows[0];
  assert.deepEqual(w, { rolsuper: false, rolcreaterole: false, rolcreatedb: false });
  await assert.rejects(d.worker.query('CREATE ROLE ke_la'), /permission denied/);
  await assert.rejects(d.worker.query('CREATE DATABASE ke_la'), /permission denied/);
  const l = await luot();
  const id = await coSo('0x1:0x1', l);
  await assert.rejects(d.worker.query('DELETE FROM scout.co_so WHERE id = $1', [id]), /permission denied/);
  await assert.rejects(d.worker.query('TRUNCATE scout.co_so'), /permission denied/);
  await d.worker.query(`INSERT INTO scout.lien_he (co_so_id, loai, gia_tri, loai_lien_he, nguon_url) VALUES ($1,'sdt','+842800000001','co_so','https://x')`, [id]);
  assert.equal((await d.worker.query('DELETE FROM scout.lien_he WHERE co_so_id = $1', [id])).rowCount, 1);
  assert.equal((await d.admin.query('SELECT count(*)::int n FROM scout.co_so WHERE id = $1', [id])).rows[0].n, 1);
});

test('unique mã địa điểm; unique (cơ sở, lượt); khoá dự phòng plus code + tên', opt, async () => {
  const l = await luot();
  const id = await coSo('0xa:0xa', l, { plus: 'AAAA+11' });
  await assert.rejects(coSo('0xa:0xa', l), /co_so_ma_dia_diem_duy_nhat/);
  await assert.rejects(coSo('0xb:0xb', l, { plus: 'AAAA+11' }), /co_so_du_phong_r2/);
  await d.admin.query('INSERT INTO scout.co_so_luot (co_so_id, luot_id, la_moi) VALUES ($1,$2,true)', [id, l]);
  await assert.rejects(d.admin.query('INSERT INTO scout.co_so_luot (co_so_id, luot_id, la_moi) VALUES ($1,$2,false)', [id, l]), /duplicate key/);
});

test('AC-6 / R5: email "dùng được" bắt buộc có URL nguồn; trạng thái; Đã loại phải có lý do; 1 lượt/khu vực/ngày', opt, async () => {
  const l = await luot();
  const id = await coSo('0xc:0xc', l);
  const them = (dung, url) => d.admin.query(`INSERT INTO scout.lien_he (co_so_id, loai, gia_tri, loai_lien_he, dung_duoc, nguon_url) VALUES ($1,'email',$2,'co_so',$3,$4)`, [id, `e${Math.random()}@x.vn`, dung, url]);
  await assert.rejects(them(true, null), /email_dung_duoc_phai_co_nguon/);
  await them(true, 'https://x/lien-he');
  await them(false, null); // email không dùng được thì không bắt buộc
  assert.equal((await d.admin.query(`SELECT count(*)::int n FROM scout.lien_he WHERE loai='email' AND nguon_url IS NULL AND dung_duoc`)).rows[0].n, 0);
  await assert.rejects(coSo('0xd:0xd', l, { trang_thai: 'Bậy bạ' }), /check/);
  await assert.rejects(coSo('0xe:0xe', l, { trang_thai: 'Đã loại' }), /da_loai_phai_co_ly_do/);
  await assert.rejects(d.admin.query(`INSERT INTO scout.lien_he (co_so_id, loai, gia_tri, loai_lien_he, nguon_url) VALUES ($1,'sdt','x','bay','u')`, [id]), /check/);
  await d.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa, ngay_mo) VALUES ('n','q3','[]','2026-12-14')`);
  await assert.rejects(d.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa, ngay_mo) VALUES ('n','q3','[]','2026-12-14')`), /mot_luot_moi_khu_vuc_moi_ngay/);
});

test('AC-51: không có cột ngoài danh mục (tên người, chức danh, ảnh người, người đánh giá, nhân sự, khách)', opt, async () => {
  const { rows } = await d.admin.query(`SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'scout'`);
  const cam = /ten_nguoi|chuc_danh|anh_nguoi|nguoi_danh_gia|ten_nhan_su|ten_khach|ho_ten|reviewer|bac_si/i;
  assert.deepEqual(rows.filter((r) => cam.test(r.column_name)), []);
  const lienHe = rows.filter((r) => r.table_name === 'lien_he').map((r) => r.column_name).sort();
  assert.deepEqual(lienHe, ['chi_nguoi_goi', 'co_so_id', 'dung_duoc', 'gia_tri', 'id', 'lay_luc', 'loai', 'loai_lien_he', 'nguon_url']);
  const ngoai = rows.filter((r) => r.table_name === 'luot_ngoai_khu_vuc').map((r) => r.column_name).sort();
  assert.deepEqual(ngoai, ['luot_id', 'ly_do', 'ma_dia_diem_maps']); // AC-89: chỉ lượt + mã + lý do
});

test('dừng khẩn: một dòng, bật/tắt, agent dừng', opt, async () => {
  const { datDungKhan, laDungKhan, kiemTraDungKhan, DungKhanError } = await import('../../src/chung/dung-khan.mjs');
  assert.equal(await laDungKhan(d.worker), false);
  await datDungKhan(d.worker, true);
  await assert.rejects(kiemTraDungKhan(d.worker), DungKhanError);
  await datDungKhan(d.worker, false);
  await kiemTraDungKhan(d.worker);
  await assert.rejects(d.admin.query('INSERT INTO scout.cau_hinh_chay (id) VALUES (2)'), /check/);
});
