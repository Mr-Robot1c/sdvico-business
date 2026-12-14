// T-024: gom doanh nghiệp (AC-110, 171), cờ không liên hệ lan ra doanh nghiệp (AC-172), xoá theo yêu cầu ở cấp doanh nghiệp (AC-173). Postgres tạm; số / địa chỉ GIẢ; không mạng.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BO_QUA, taoDbTam } from './_db.mjs';
import { napNganh, napScout } from '../../src/chung/cau-hinh.mjs';
import { gomDoanhNghiep, hangQuetLai } from '../../src/tim/gom-doanh-nghiep.mjs';
import { docLienHeDoanhNghiep } from '../../src/soi/luu-soi.mjs';
import { themLienHe } from '../../src/tim/luu.mjs';
import { xoaLienHe } from '../../src/chung/xoa-don.mjs';
import { dauBam } from '../../src/chung/dau-bam.mjs';

const opt = { skip: BO_QUA };
const cfgScout = napScout();
const cfgNganh = napNganh('fnb');
const KHOA = 'khoa-thu-gom';
let d; let luotId; let n = 0;
test.before(async () => {
  if (BO_QUA) return;
  d = await taoDbTam();
  luotId = (await d.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa, bo_cham) VALUES ('fnb','kv-gom','[]','scout') RETURNING id`)).rows[0].id;
});
test.after(async () => { await d?.bo(); });

async function coSo(ten, web, diaChi = null) {
  n++;
  return (await d.admin.query(
    `INSERT INTO scout.co_so (ma_dia_diem_maps, ten, ten_chuan_hoa, dia_chi, link_maps, lat, lng, web_url, nganh, khu_vuc, luot_dau_tien_id)
     VALUES ($1,$2,$2,$3,'https://www.google.com/maps/place/mau',10.77,106.68,$4,'fnb','kv',$5) RETURNING id`, [`0xg${n}`, ten, diaChi, web, luotId])).rows[0].id;
}
const lienHe = (coSoId, loai, giaTri, loaiLienHe, nguon, url) => themLienHe(d.worker, { coSoId, loai, giaTri, loaiLienHe, nguon, url, khoaHmac: KHOA });
const gom = (ids, vanBanWeb) => gomDoanhNghiep(d.worker, ids, { cfgScout, cfgNganh, vanBanWeb });
const dnCua = async (id) => (await d.admin.query('SELECT d.* FROM scout.doanh_nghiep d JOIN scout.co_so c ON c.doanh_nghiep_id = d.id WHERE c.id = $1', [id])).rows[0];

test('AC-110: hai cơ sở cùng tên máy chủ, trang liên hệ liệt kê địa chỉ cả hai → đúng một doanh nghiệp 2 điểm kinh doanh; liên hệ vẫn gắn cơ sở nguồn', opt, async () => {
  const a = await coSo('Kho Alpha', 'https://www.vat-tu-mau.test/', '12 Đường Mẫu Một, Quận 3, TP.HCM');
  const b = await coSo('Cửa hàng Beta', 'https://vat-tu-mau.test/lien-he', '34 Đường Mẫu Hai, Quận 1, TP.HCM');
  await lienHe(a, 'sdt', '+842800000011', 'co_so', 'maps', 'https://www.google.com/maps/place/mau');
  const kq = await gom([a, b], new Map([['vat-tu-mau.test', 'Địa chỉ: 12 Đường Mẫu Một, Quận 3, TP.HCM. Chi nhánh: 34 Đường Mẫu Hai, Quận 1, TP.HCM']]));
  assert.equal(kq.length, 1);
  assert.equal(kq[0].khoa, 'web:vat-tu-mau.test');
  assert.equal(kq[0].soDiemKinhDoanh, 2);
  assert.equal((await d.admin.query(`SELECT count(*)::int n FROM scout.doanh_nghiep WHERE khoa = 'web:vat-tu-mau.test'`)).rows[0].n, 1);
  assert.equal((await d.admin.query('SELECT count(*)::int n FROM scout.co_so WHERE doanh_nghiep_id = $1', [kq[0].id])).rows[0].n, 2);
  const lh = (await d.admin.query('SELECT co_so_id FROM scout.lien_he WHERE gia_tri = $1', ['+842800000011'])).rows;
  assert.deepEqual(lh.map((r) => r.co_so_id), [a]); // liên hệ vẫn ở cơ sở nguồn
  assert.deepEqual((await gom([a, b], new Map([['vat-tu-mau.test', 'Địa chỉ 12 Đường Mẫu Một, Quận 3, TP.HCM 34 Đường Mẫu Hai, Quận 1']])))[0].id, kq[0].id); // chạy lại: không tạo trùng
});

test('AC-171: cơ sở lạ khai tên máy chủ của doanh nghiệp khác đứng riêng "chưa gộp", không lấy số của nó vào kênh; ba cơ sở khác tên trên một tên máy chủ → ba doanh nghiệp riêng', opt, async () => {
  const d1 = await coSo('Chuỗi Mẫu Một', 'https://chuoi-mau.test', '1 Đường Mẫu Ba, Quận 3');
  const d2 = await coSo('Chuỗi Mẫu Hai', 'https://chuoi-mau.test', '2 Đường Mẫu Bốn, Quận 1');
  const l = await coSo('Tiệm Hoa Hồng', 'https://chuoi-mau.test', '9 Đường Hoa, Quận 5');
  await lienHe(d1, 'email', 'lienhe@chuoi-mau.test', 'co_so', 'web', 'https://chuoi-mau.test/');
  await lienHe(l, 'sdt', '+84900000005', 'co_the_ca_nhan', 'maps', 'https://www.google.com/maps/place/mau');
  const web = new Map([['chuoi-mau.test', 'Hệ thống: 1 Đường Mẫu Ba, Quận 3 và 2 Đường Mẫu Bốn, Quận 1']]);
  const k = await gom([d1, d2, l], web);
  const dnD = await dnCua(d1);
  const dnL = await dnCua(l);
  assert.equal((await dnCua(d2)).id, dnD.id);
  assert.notEqual(dnL.id, dnD.id);
  assert.equal(dnL.ghi_chu, 'chưa gộp');
  const kenhD = await docLienHeDoanhNghiep(d.worker, dnD.id);
  assert.equal(kenhD.lienHe.filter((x) => x.giaTri === '+84900000005').length, 0);
  assert.equal(k.find((x) => x.id === dnD.id).soDiemKinhDoanh, 2);
  const nt = [await coSo('Alpha Bistro', 'https://nen-tang-mau.test'), await coSo('Beta Grill', 'https://nen-tang-mau.test'), await coSo('Gamma Sushi', 'https://nen-tang-mau.test')];
  await gom(nt, new Map([['nen-tang-mau.test', 'Danh bạ: Alpha Bistro, Beta Grill, Gamma Sushi']]));
  const dns = new Set((await Promise.all(nt.map(dnCua))).map((x) => x.id));
  assert.equal(dns.size, 3);
  assert.equal((await d.admin.query(`SELECT count(*)::int n FROM scout.ten_mien_nghi WHERE ten_may_chu = 'nen-tang-mau.test'`)).rows[0].n, 1);
});

async function daCham(dnId, hang, chamLuc) {
  const hs = (await d.admin.query(`INSERT INTO scout.ho_so_soi (doanh_nghiep_id, luot_id, trang_thai_soi, soi_du) VALUES ($1,$2,'soi đủ',true) RETURNING id`, [dnId, luotId])).rows[0].id;
  await d.admin.query(`INSERT INTO scout.lan_cham (ho_so_id, t1,t2,t3,t4,t5,t6,t7,t8, diem_scout, hang, cau_hinh, cham_luc) VALUES ($1,15,15,15,10,0,0,0,0,55,$2,'{}'::jsonb,$3)`, [hs, hang, chamLuc]);
  await d.admin.query(`UPDATE scout.doanh_nghiep SET trang_thai = 'Đã chấm' WHERE id = $1`, [dnId]);
  return hs;
}

test('AC-172: cờ không liên hệ của một cơ sở lan ra cả doanh nghiệp → Đã loại L4, rời hàng quét lại và bảng xếp hạng; không mở trang nào', opt, async () => {
  const mang = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('không được dùng mạng'); };
  try {
    const a = await coSo('Bếp Sen Một', 'https://bep-sen.test');
    const b = await coSo('Bếp Sen Hai', 'https://bep-sen.test');
    await lienHe(b, 'sdt', '+84900000012', 'co_the_ca_nhan', 'maps', 'https://www.google.com/maps/place/mau');
    await lienHe(b, 'email', 'lienhe@bep-sen.test', 'co_so', 'web', 'https://bep-sen.test/');
    const [dn] = await gom([a, b], new Map([['bep-sen.test', 'x']]));
    await daCham(dn.id, 'B', new Date(Date.now() - 100 * 86400_000));
    const hang0 = await hangQuetLai(d.worker, { sauNgay: 90 });
    assert.ok(hang0.some((r) => r.doanh_nghiep_id === dn.id), 'trước khi có cờ: doanh nghiệp hạng B đủ 90 ngày nằm trong hàng quét lại');
    assert.equal((await d.admin.query('SELECT count(*)::int n FROM scout.v_bang_scout WHERE doanh_nghiep_id = $1', [dn.id])).rows[0].n, 1);
    await d.admin.query('UPDATE scout.co_so SET co_khong_lien_he = true WHERE id = $1', [a]); // cơ sở A có cờ; B vẫn còn số + email
    assert.equal((await hangQuetLai(d.worker, { sauNgay: 90 })).some((r) => r.doanh_nghiep_id === dn.id), false);
    await gom([a, b], new Map([['bep-sen.test', 'x']])); // lượt mới gặp lại cả hai cơ sở
    const sau = (await d.admin.query('SELECT trang_thai, ly_do_loai FROM scout.doanh_nghiep WHERE id = $1', [dn.id])).rows[0];
    assert.deepEqual(sau, { trang_thai: 'Đã loại', ly_do_loai: 'L4' });
    assert.equal((await hangQuetLai(d.worker, { sauNgay: 90 })).some((r) => r.doanh_nghiep_id === dn.id), false);
    assert.equal((await d.admin.query('SELECT count(*)::int n FROM scout.v_bang_scout WHERE doanh_nghiep_id = $1', [dn.id])).rows[0].n, 0);
  } finally { globalThis.fetch = mang; }
});

test('AC-173: yêu cầu xoá nêu SĐT của một cơ sở → xoá liên hệ + ảnh của cả 3 cơ sở và kết luận (đoạn trích) của doanh nghiệp; còn bản ghi, dấu băm, cờ', opt, async () => {
  const ids = [await coSo('Lẩu Mẫu Một', 'https://lau-mau.test'), await coSo('Lẩu Mẫu Hai', 'https://lau-mau.test'), await coSo('Lẩu Mẫu Ba', 'https://lau-mau.test')];
  const so = ['+84900000021', '+84900000022', '+84900000023'];
  for (const [i, id] of ids.entries()) await lienHe(id, 'sdt', so[i], 'co_the_ca_nhan', 'maps', 'https://www.google.com/maps/place/mau');
  const [dn] = await gom(ids, new Map());
  const hs = (await d.admin.query(`INSERT INTO scout.ho_so_soi (doanh_nghiep_id, luot_id) VALUES ($1,$2) RETURNING id`, [dn.id, luotId])).rows[0].id;
  await d.admin.query(`INSERT INTO scout.ket_luan (ho_so_id, ma, gia_tri, muc_chung_cu, link, ngay_xem, trich) VALUES ($1,'P3','thủ công','thấy trực tiếp','https://lau-mau.test/tuyen-dung','2026-12-11','Thủ kho ghi sổ bằng Excel')`, [hs]);
  const anh = mkdtempSync(join(tmpdir(), 'anh-gom-'));
  for (const id of ids) { mkdirSync(join(anh, String(id))); writeFileSync(join(anh, String(id), 'x.png'), 'x'); }
  const kq = await xoaLienHe(d.worker, so[0], { khoaHmac: KHOA, thuMucAnh: anh });
  assert.equal(kq.coSo, 3);
  assert.equal((await d.admin.query('SELECT count(*)::int n FROM scout.lien_he WHERE co_so_id = ANY($1)', [ids])).rows[0].n, 0);
  assert.ok(ids.every((id) => !existsSync(join(anh, String(id)))));
  assert.equal((await d.admin.query('SELECT count(*)::int n FROM scout.ket_luan WHERE ho_so_id = $1', [hs])).rows[0].n, 0);
  assert.equal((await d.admin.query('SELECT count(*)::int n FROM scout.co_so WHERE doanh_nghiep_id = $1 AND co_khong_lien_he', [dn.id])).rows[0].n, 3);
  assert.equal((await d.admin.query('SELECT count(*)::int n FROM scout.co_so WHERE doanh_nghiep_id = $1', [dn.id])).rows[0].n, 3);
  assert.equal((await d.admin.query('SELECT trang_thai FROM scout.doanh_nghiep WHERE id = $1', [dn.id])).rows[0].trang_thai, 'Đã loại'); // bản ghi còn, bị ẩn
  for (const s of so) assert.equal((await d.admin.query('SELECT count(*)::int n FROM scout.dau_bam_xoa WHERE dau_bam = $1', [dauBam(s, KHOA)])).rows[0].n, 1);
});
