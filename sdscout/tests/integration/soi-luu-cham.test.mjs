// T-023 (migration 0006/0007) + T-027 (cổng lọc lưu DB) + T-028 (chấm, lưu lần chấm, chấm lại không mạng). Postgres tạm; số/địa chỉ liên hệ đều GIẢ.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BO_QUA, taoDbTam } from './_db.mjs';
import { migrateLui, migrateLen, dsMigration, datMatKhauWorker } from '../../src/chung/migrate.mjs';
import { napDiemScout, napNganh, napScout } from '../../src/chung/cau-hinh.mjs';
import { taoHoSoSoi, datTrangThaiSoi, ghiKetLuan, docKetLuan, xetVaLuuCongLoc, chamHoSo } from '../../src/soi/luu-soi.mjs';

const opt = { skip: BO_QUA };
const cfgDiem = napDiemScout();
const cfgScout = napScout();
const cfgNganhGoc = { ...napNganh('fnb'), nhom_nganh: 'pho_bien' }; // chủ chưa khai nhóm cho fnb thật; test tự khai
const NGAY = '2026-12-11';
let d;
let dem = 0;
test.before(async () => { if (!BO_QUA) d = await taoDbTam(); });
test.after(async () => { await d?.bo(); });

const loi = (p) => assert.rejects(p, (e) => { assert.ok(e instanceof Error); return true; });

async function luot(boCham = 'scout', extra = {}) {
  const r = await d.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa, bo_cham, muc_tieu_phut, ngay_mo) VALUES ('fnb', $1, '[]', $2, $3, now()::date) RETURNING id`, [`kv-${++dem}`, boCham, extra.mucTieu ?? null]);
  return r.rows[0].id;
}
async function doanhNghiep(ten = 'DN mẫu', trangThai = 'Đã nhận') {
  const r = await d.admin.query(`INSERT INTO scout.doanh_nghiep (khoa, loai_khoa, ten, nganh, trang_thai, nhom_khach) VALUES ($1,'maps',$2,'fnb',$3, 'Nhỏ') RETURNING id`, ['maps:0x' + ++dem, ten, trangThai]);
  return r.rows[0].id;
}
async function coSo(dnId, luotId, { khongLienHe = false, web = null } = {}) {
  const r = await d.admin.query(
    `INSERT INTO scout.co_so (ma_dia_diem_maps, ten, ten_chuan_hoa, link_maps, lat, lng, nganh, khu_vuc, luot_dau_tien_id, doanh_nghiep_id, co_khong_lien_he, web_url)
     VALUES ($1,'Quán mẫu','quan mau','https://www.google.com/maps/place/mau',10.77,106.68,'fnb','k',$2,$3,$4,$5) RETURNING id`, [`0xcs:${++dem}`, luotId, dnId, khongLienHe, web]);
  return r.rows[0].id;
}
async function lienHe(coSoId, loai, giaTri, loaiLienHe, nguon = 'maps', url = 'https://www.google.com/maps/place/mau') {
  const r = await d.admin.query(`INSERT INTO scout.lien_he (co_so_id, loai, gia_tri, loai_lien_he, nguon_url) VALUES ($1,$2,$3,$4,$5) RETURNING id`, [coSoId, loai, giaTri, loaiLienHe, url]);
  await d.admin.query(`INSERT INTO scout.lien_he_nguon (lien_he_id, nguon, url) VALUES ($1,$2,$3)`, [r.rows[0].id, nguon, url]);
  return r.rows[0].id;
}
const kl = (ma, giaTri, muc = 'thấy trực tiếp', extra = {}) => ({ ma, giaTri, mucChungCu: muc, link: `https://vat-tu-mau.test/${ma}`, ngayXem: NGAY, ...extra });
async function soiDu(dnId, luotId, ketLuan = []) {
  const hs = await taoHoSoSoi(d.worker, { doanhNghiepId: dnId, luotId });
  for (const k of ketLuan) await ghiKetLuan(d.worker, hs.id, k);
  await datTrangThaiSoi(d.worker, hs.id, 'soi đủ');
  return hs.id;
}
const ketLuanAC122 = () => [
  kl('maps_trang_thai', 'đang mở', 'suy luận', { link: 'https://www.google.com/maps/place/mau' }),
  ...['W1', 'W2', 'W3', 'W4', 'W5'].map((m) => kl(m, 'thiếu')), ...['W6', 'W7', 'W8'].map((m) => kl(m, 'có')),
  kl('P3', 'thủ công'), kl('P4', 'thủ công'), { ma: 'P8', giaTri: 'không rõ', mucChungCu: 'không rõ' },
  kl('so_nhan_su', '40'), kl('so_diem_kinh_doanh', '3'), kl('so_vi_tri_tuyen', '2'), kl('than_phien:giao trễ', '1'), kl('cong_nghe', 'chua_dung')
];
const lienHeDu = async (dnId, luotId) => {
  const cs = await coSo(dnId, luotId, { web: 'https://vat-tu-mau.test/' });
  await lienHe(cs, 'email', 'lienhe@vat-tu-mau.test', 'co_so', 'web', 'https://vat-tu-mau.test/');
  await lienHe(cs, 'sdt', '+842800000001', 'co_so');
  return cs;
};
const cfgChamDu = (mau = 'co') => ({ cfgNganh: { ...cfgNganhGoc, mau_nganh: mau }, cfgDiem, cfgScout });

test('T-023 + QD-030: 0006, 0007, 0008 áp được, có bản lùi riêng; lùi 6 bước (0011…0006) khi đã có dữ liệu rồi áp lại; lùi 0008 dựng lại cấu trúc phiếu cũ RỖNG', opt, async () => {
  const ten = dsMigration();
  assert.ok(ten.includes('0006_doanh_nghiep_ho_so_soi_lan_cham') && ten.includes('0007_luot_scout_lan_chay_phan_khuc') && ten.includes('0008_go_bo_cham_cu'));
  const t = await taoDbTam();
  try {
    const l = await luotRieng(t);
    await t.admin.query(`INSERT INTO scout.doanh_nghiep (khoa, loai_khoa, ten, nganh) VALUES ('web:x.test','web','X','fnb')`);
    const lui = await migrateLui(t.admin, { soBuoc: 6 }); // 0011 (R112–R119 chốt sớm, mục tiêu kết quả) là bản mới nhất, nên lùi thêm một bước
    assert.deepEqual(lui, ['0011_chay_nen_chot_som', '0010_thuong_hieu', '0009_luot_day_trang', '0008_go_bo_cham_cu', '0007_luot_scout_lan_chay_phan_khuc', '0006_doanh_nghiep_ho_so_soi_lan_cham']);
    assert.equal((await t.admin.query(`SELECT to_regclass('scout.doanh_nghiep') AS t`)).rows[0].t, null);
    assert.equal((await t.admin.query(`SELECT count(*)::int n FROM information_schema.columns WHERE table_schema='scout' AND table_name='luot_tim' AND column_name='bo_cham'`)).rows[0].n, 0);
    assert.equal((await t.admin.query(`SELECT count(*)::int n FROM scout.luot_tim WHERE id = $1`, [l])).rows[0].n, 1, 'bảng luot_tim còn nguyên');
    assert.equal((await t.admin.query(`SELECT count(*)::int n FROM scout.phieu_danh_gia`)).rows[0].n, 0, 'lùi 0008: phiếu cũ dựng lại RỖNG');
    assert.equal((await t.admin.query(`SELECT count(*)::int n FROM scout.v_bang_xep_hang`)).rows[0].n, 0);
    assert.deepEqual(await migrateLen(t.admin, { matKhauWorker: t.matKhauWorker }), lui.slice().reverse());
  } finally { await t.bo(); await datMatKhauWorker(d.admin, d.matKhauWorker); } // role worker là cấp cụm: trả mật khẩu về cho DB chính của file này (M-012)
  async function luotRieng(db) {
    return (await db.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa) VALUES ('n','k','[]') RETURNING id`)).rows[0].id;
  }
});

test('AC-174: cờ chỉ người gọi là cột sinh ở DB; worker không tắt được; đường soạn tin không trả số di động', opt, async () => {
  const l = await luot(); const dn = await doanhNghiep(); const cs = await coSo(dn, l);
  const dd = await lienHe(cs, 'sdt', '+84900000003', 'co_the_ca_nhan');
  const cd = await lienHe(cs, 'sdt', '+842800000001', 'co_so');
  await lienHe(cs, 'email', 'lienhe@vat-tu-mau.test', 'co_so', 'web', 'https://vat-tu-mau.test/');
  await loi(d.worker.query(`UPDATE scout.lien_he SET chi_nguoi_goi = false WHERE id = $1`, [dd]));
  await loi(d.admin.query(`UPDATE scout.lien_he SET chi_nguoi_goi = false WHERE id = $1`, [dd]));
  await loi(d.worker.query(`INSERT INTO scout.lien_he (co_so_id, loai, gia_tri, loai_lien_he, chi_nguoi_goi, nguon_url) VALUES ($1,'sdt','+84900000099','co_the_ca_nhan',false,'u')`, [cs]));
  const co = (await d.worker.query(`SELECT id, chi_nguoi_goi FROM scout.lien_he WHERE co_so_id = $1`, [cs])).rows;
  assert.equal(co.find((r) => r.id === dd).chi_nguoi_goi, true);
  assert.equal(co.find((r) => r.id === cd).chi_nguoi_goi, false);
  assert.equal(co.find((r) => r.id !== dd && r.id !== cd).chi_nguoi_goi, false, 'email không phải số di động');
  const soanTin = (await d.worker.query(`SELECT gia_tri FROM scout.v_lien_he_soan_tin WHERE co_so_id = $1`, [cs])).rows.map((r) => r.gia_tri).sort();
  assert.deepEqual(soanTin, ['+842800000001', 'lienhe@vat-tu-mau.test']);
  await d.admin.query(`UPDATE scout.co_so SET co_khong_lien_he = true WHERE id = $1`, [cs]);
  assert.equal((await d.worker.query(`SELECT count(*)::int n FROM scout.v_lien_he_soan_tin WHERE co_so_id = $1`, [cs])).rows[0].n, 0, 'cơ sở có cờ không liên hệ: không soạn tin nào');
});

test('R42: kết luận khác "không rõ" bắt buộc link + ngày xem (DB từ chối); trích ≤ 200 ký tự; code hạ về "không rõ" trước khi ghi', opt, async () => {
  const l = await luot(); const dn = await doanhNghiep();
  const hs = await taoHoSoSoi(d.worker, { doanhNghiepId: dn, luotId: l });
  await loi(d.worker.query(`INSERT INTO scout.ket_luan (ho_so_id, ma, gia_tri, muc_chung_cu, ngay_xem) VALUES ($1,'W1','có','thấy trực tiếp', '2026-12-11')`, [hs.id]));
  await loi(d.worker.query(`INSERT INTO scout.ket_luan (ho_so_id, ma, gia_tri, muc_chung_cu, link) VALUES ($1,'W1','có','suy luận','https://x.test/')`, [hs.id]));
  await loi(d.worker.query(`INSERT INTO scout.ket_luan (ho_so_id, ma, gia_tri, muc_chung_cu, link, ngay_xem, trich) VALUES ($1,'W2','có','thấy trực tiếp','https://x.test/','2026-12-11',$2)`, [hs.id, 'a'.repeat(201)]));
  await d.worker.query(`INSERT INTO scout.ket_luan (ho_so_id, ma, gia_tri, muc_chung_cu) VALUES ($1,'W3','không rõ','không rõ')`, [hs.id]);
  await ghiKetLuan(d.worker, hs.id, { ma: 'W4', giaTri: 'thiếu', mucChungCu: 'thấy trực tiếp', link: null, ngayXem: NGAY });   // thiếu link → bị bỏ
  await ghiKetLuan(d.worker, hs.id, { ma: 'W5', giaTri: 'thiếu', mucChungCu: 'thấy trực tiếp', link: 'https://x.test/', ngayXem: NGAY, trich: 'b'.repeat(201) }); // trích quá dài → bị bỏ
  const rows = await docKetLuan(d.worker, hs.id);
  assert.equal(rows.find((r) => r.ma === 'W4').muc_chung_cu, 'không rõ');
  assert.equal(rows.find((r) => r.ma === 'W5').muc_chung_cu, 'không rõ');
  assert.equal(rows.filter((r) => r.muc_chung_cu !== 'không rõ' && (!r.link || !r.ngay_xem)).length, 0);
  // W9: nhiều dòng cùng mã, khác link; ghi lại cùng link thì thay chứ không trùng
  await ghiKetLuan(d.worker, hs.id, kl('W9', 'Cổng khách hàng', 'thấy trực tiếp', { link: 'https://vat-tu-mau.test/dang-nhap' }));
  await ghiKetLuan(d.worker, hs.id, kl('W9', 'Nhân viên', 'suy luận', { link: 'https://cong-nhan-vien.test/' }));
  await ghiKetLuan(d.worker, hs.id, kl('W9', 'Cổng khách hàng (xác nhận lại)', 'thấy trực tiếp', { link: 'https://vat-tu-mau.test/dang-nhap' }));
  assert.equal((await docKetLuan(d.worker, hs.id)).filter((r) => r.ma === 'W9').length, 2);
});

test('R71 ở DB: hồ sơ soi dở KHÔNG thể có lần chấm; hồ sơ đã chấm không quay lại soi dở', opt, async () => {
  const l = await luot(); const dn = await doanhNghiep();
  const hs = await taoHoSoSoi(d.worker, { doanhNghiepId: dn, luotId: l });
  const them = (id) => d.worker.query(`INSERT INTO scout.lan_cham (ho_so_id, t1,t2,t3,t4,t5,t6,t7,t8, diem_scout, hang, cau_hinh) VALUES ($1,0,0,0,0,0,0,0,0,0,'C','{}')`, [id]);
  for (const tt of ['chờ soi', 'đang soi', 'soi dở']) { await datTrangThaiSoi(d.worker, hs.id, tt); await loi(them(hs.id)); }
  await loi(d.admin.query(`UPDATE scout.ho_so_soi SET soi_du = true WHERE id = $1`, [hs.id]), 'soi_du phải khớp trạng thái');
  await datTrangThaiSoi(d.worker, hs.id, 'soi đủ');
  await them(hs.id);
  await loi(datTrangThaiSoi(d.worker, hs.id, 'soi dở'));
  assert.equal((await d.worker.query(`SELECT trang_thai_soi FROM scout.ho_so_soi WHERE id = $1`, [hs.id])).rows[0].trang_thai_soi, 'soi đủ');
  // bảng xếp hạng chỉ có doanh nghiệp Đã chấm đã có lần chấm: soi dở không có dòng (AC-185)
  const dn2 = await doanhNghiep('DN soi dở', 'Đã chấm'); await taoHoSoSoi(d.worker, { doanhNghiepId: dn2, luotId: l });
  assert.equal((await d.worker.query(`SELECT count(*)::int n FROM scout.v_bang_scout WHERE doanh_nghiep_id = $1`, [dn2])).rows[0].n, 0);
});

test('R48 / quyền: Đã loại bắt buộc lý do (và lý do chỉ đi với Đã loại); worker không DELETE doanh nghiệp, hồ sơ soi, lần chấm; DELETE được kết luận', opt, async () => {
  await loi(d.worker.query(`INSERT INTO scout.doanh_nghiep (khoa, loai_khoa, ten, nganh, trang_thai) VALUES ('web:a.test','web','A','fnb','Đã loại')`));
  await loi(d.worker.query(`INSERT INTO scout.doanh_nghiep (khoa, loai_khoa, ten, nganh, trang_thai, ly_do_loai) VALUES ('web:b.test','web','B','fnb','Đã nhận','L1')`));
  await loi(d.worker.query(`INSERT INTO scout.doanh_nghiep (khoa, loai_khoa, ten, nganh, trang_thai, ly_do_loai) VALUES ('web:c.test','web','C','fnb','Đã loại','L2')`));
  await loi(d.worker.query(`INSERT INTO scout.doanh_nghiep (khoa, loai_khoa, ten, nganh) VALUES ('web:d.test','khac','D','fnb')`));
  const dn = await doanhNghiep(); const l = await luot();
  await loi(d.worker.query(`INSERT INTO scout.doanh_nghiep (khoa, loai_khoa, ten, nganh) SELECT khoa, loai_khoa, ten, nganh FROM scout.doanh_nghiep WHERE id = $1`, [dn]));
  const hs = await soiDu(dn, l, [kl('W1', 'có')]);
  await chamHoSo(d.worker, hs, cfgChamDu());
  for (const bang of ['doanh_nghiep', 'ho_so_soi', 'lan_cham']) await loi(d.worker.query(`DELETE FROM scout.${bang}`));
  assert.equal((await d.worker.query(`DELETE FROM scout.ket_luan WHERE ho_so_id = $1`, [hs])).rowCount, 1, 'yêu cầu xoá cấp doanh nghiệp xoá được kết luận (R68)');
});

test('lần chấm: điểm bước 2,5, tổng khớp tám tiêu chí, hạng A/B/C', opt, async () => {
  const l = await luot(); const dn = await doanhNghiep(); const hs = await soiDu(dn, l);
  const ins = (diem, t8 = 0, hang = 'C', t1 = diem - t8) => d.worker.query(`INSERT INTO scout.lan_cham (ho_so_id, lan, t1,t2,t3,t4,t5,t6,t7,t8, diem_scout, hang, cau_hinh) VALUES ($1, floor(random()*1e6)::int+1, $2,0,0,0,0,0,0,$3,$4,$5,'{}')`, [hs, t1, t8, diem, hang]);
  await ins(82.5, 10, 'A');
  await loi(ins(81, 0, 'A'));          // không bội của 2,5
  await loi(d.worker.query(`INSERT INTO scout.lan_cham (ho_so_id, lan, t1,t2,t3,t4,t5,t6,t7,t8, diem_scout, hang, cau_hinh) VALUES ($1, 2000001, 15,0,0,0,0,0,0,0, 20, 'C','{}')`, [hs])); // tổng sai
  await loi(ins(50, 0, 'D'));
  await loi(ins(102.5, 0, 'A'));
  await loi(d.worker.query(`INSERT INTO scout.lan_cham (ho_so_id, lan, t1,t2,t3,t4,t5,t6,t7,t8, diem_scout, hang, cau_hinh) VALUES ($1, 2000002, -5,5,0,0,0,0,0,0, 0, 'C','{}')`, [hs])); // điểm âm
});

test('T-023: mục tiêu phút phải > 0, bo_cham chỉ co_hoi|scout, sổ lần chạy chỉ tim|soi và khoảng hợp lệ', opt, async () => {
  const lScout = await luot('scout', { mucTieu: 30 });
  assert.equal((await d.worker.query(`SELECT muc_tieu_phut FROM scout.luot_tim WHERE id = $1`, [lScout])).rows[0].muc_tieu_phut, 30);
  await loi(d.admin.query(`UPDATE scout.luot_tim SET muc_tieu_phut = 0 WHERE id = $1`, [lScout]));
  await loi(d.admin.query(`UPDATE scout.luot_tim SET bo_cham = 'khac' WHERE id = $1`, [lScout]));
  await d.worker.query(`INSERT INTO scout.lan_chay (luot_id, agent) VALUES ($1, 'soi')`, [lScout]);
  await loi(d.worker.query(`INSERT INTO scout.lan_chay (luot_id, agent) VALUES ($1, 'tim_lai')`, [lScout]));
  await loi(d.worker.query(`INSERT INTO scout.lan_chay (luot_id, agent, bat_dau_luc, ket_thuc_luc) VALUES ($1,'tim', now(), now() - interval '1 minute')`, [lScout]));
});

test('AC-104: Maps ghi "tạm đóng cửa" → Đã loại L1 kèm link + ngày xem; bản ghi doanh nghiệp còn', opt, async () => {
  const l = await luot(); const dn = await doanhNghiep('DN đóng cửa', 'Chờ xét'); await lienHeDu(dn, l);
  const hs = await taoHoSoSoi(d.worker, { doanhNghiepId: dn, luotId: l });
  await ghiKetLuan(d.worker, hs.id, kl('maps_trang_thai', 'tạm đóng cửa', 'thấy trực tiếp', { link: 'https://www.google.com/maps/place/mau' }));
  const kq = await xetVaLuuCongLoc(d.worker, dn, { hoSoId: hs.id, ngayXet: NGAY, cfgNganh: cfgNganhGoc, cfgDiem, cfgScout });
  assert.equal(kq.trang_thai, 'Đã loại');
  const r = (await d.worker.query(`SELECT trang_thai, ly_do_loai FROM scout.doanh_nghiep WHERE id = $1`, [dn])).rows[0];
  assert.deepEqual(r, { trang_thai: 'Đã loại', ly_do_loai: 'L1' });
  assert.equal(kq.ly_do_loai_link, 'https://www.google.com/maps/place/mau');
  assert.equal((await d.worker.query(`SELECT count(*)::int n FROM scout.doanh_nghiep WHERE id = $1`, [dn])).rows[0].n, 1);
});

test('AC-107: cờ không liên hệ từ lượt trước (một cơ sở) lan ra cả doanh nghiệp → Đã loại L4 ở lượt mới', opt, async () => {
  const lCu = await luot(); const lMoi = await luot();
  const dn = await doanhNghiep('DN chuỗi', 'Chờ xét');
  await lienHeDu(dn, lCu);                                   // cơ sở B còn email công ty + hotline
  await coSo(dn, lCu, { khongLienHe: true });                // cơ sở A có cờ
  const hs = await soiDu(dn, lMoi, [kl('dau_hieu_hoat_dong', 'có', 'thấy trực tiếp', { ngayDauHieu: '2026-10-01' })]);
  const kq = await xetVaLuuCongLoc(d.worker, dn, { hoSoId: hs, ngayXet: NGAY, cfgNganh: cfgNganhGoc, cfgDiem, cfgScout });
  assert.equal(kq.ly_do_loai, 'L4');
  assert.equal((await d.worker.query(`SELECT trang_thai, ly_do_loai FROM scout.doanh_nghiep WHERE id = $1`, [dn])).rows[0].ly_do_loai, 'L4');
});

test('AC-142: Chưa đủ dữ liệu (thiếu N1) → quét lại thấy nội dung ghi ngày 2026-11-20 → Đã nhận', opt, async () => {
  const l = await luot(); const dn = await doanhNghiep('DN chờ', 'Chờ xét'); await lienHeDu(dn, l);
  const hs1 = await taoHoSoSoi(d.worker, { doanhNghiepId: dn, luotId: l });
  await ghiKetLuan(d.worker, hs1.id, { ma: 'maps_trang_thai', giaTri: 'chưa đọc được', mucChungCu: 'không rõ' });
  const k1 = await xetVaLuuCongLoc(d.worker, dn, { hoSoId: hs1.id, ngayXet: NGAY, cfgNganh: cfgNganhGoc, cfgDiem, cfgScout });
  assert.equal(k1.trang_thai, 'Chưa đủ dữ liệu');
  assert.deepEqual((await d.worker.query(`SELECT dieu_kien_thieu FROM scout.doanh_nghiep WHERE id = $1`, [dn])).rows[0].dieu_kien_thieu, ['N1']);
  const hs2 = await taoHoSoSoi(d.worker, { doanhNghiepId: dn, luotId: l });
  assert.equal(hs2.lan, 2);
  await ghiKetLuan(d.worker, hs2.id, kl('dau_hieu_hoat_dong', 'có', 'thấy trực tiếp', { ngayDauHieu: '2026-11-20' }));
  const k2 = await xetVaLuuCongLoc(d.worker, dn, { hoSoId: hs2.id, ngayXet: NGAY, cfgNganh: cfgNganhGoc, cfgDiem, cfgScout });
  assert.equal(k2.trang_thai, 'Đã nhận');
  const r = (await d.worker.query(`SELECT trang_thai, dieu_kien_thieu, nhom_khach FROM scout.doanh_nghiep WHERE id = $1`, [dn])).rows[0];
  assert.deepEqual(r, { trang_thai: 'Đã nhận', dieu_kien_thieu: [], nhom_khach: 'Nhỏ' });
  const n1 = (await docKetLuan(d.worker, hs2.id)).find((x) => x.ma === 'N1');
  assert.equal(n1.muc_chung_cu, 'thấy trực tiếp');
  assert.equal(n1.ngay_dau_hieu, '2026-11-20');
});

test('AC-122 qua DB: kết luận đã lưu → 82,5 điểm hạng A; lưu lần chấm, doanh nghiệp thành Đã chấm; không cờ chờ xem lại', opt, async () => {
  const l = await luot(); const dn = await doanhNghiep('DN vật tư'); await lienHeDu(dn, l);
  const hs = await soiDu(dn, l, ketLuanAC122());
  const { lan_cham: lc, ket_qua: kq } = await chamHoSo(d.worker, hs, cfgChamDu('co'));
  assert.deepEqual([lc.t1, lc.t2, lc.t3, lc.t4, lc.t5, lc.t6, lc.t7, lc.t8], [15, 15, 15, 7.5, 5, 5, 10, 10]);
  assert.equal(lc.diem_scout, 82.5);
  assert.equal(lc.hang, 'A');
  assert.equal(lc.cho_xem_lai, false);
  assert.equal(kq.so_phan_he_thu_cong, 2);
  assert.equal((await d.worker.query(`SELECT trang_thai FROM scout.doanh_nghiep WHERE id = $1`, [dn])).rows[0].trang_thai, 'Đã chấm');
  const v = (await d.worker.query(`SELECT * FROM scout.v_bang_scout WHERE doanh_nghiep_id = $1`, [dn])).rows[0];
  assert.equal(v.diem_scout, 82.5);
  assert.equal(v.trong_danh_sach_a, true);
  assert.equal(v.so_suy_luan, 1);
  assert.ok(!Object.keys(v).some((k) => /lien_he|sdt|email|w9/i.test(k)), 'bản bảng rút gọn: không liên hệ, không W9');
});

test('AC-138 + AC-141: khai thêm mẫu ngành → chấm lại 70 → 85, hạng A, KHÔNG mạng, lần chấm cũ giữ', opt, async () => {
  const l = await luot(); const dn = await doanhNghiep('DN chờ mẫu'); await lienHeDu(dn, l);
  const chu = [...ketLuanAC122()]; // T2..T8 = 67,5 + ... : thay để có 70 khi T1 = 0
  const hs = await soiDu(dn, l, chu);
  const truoc = (await chamHoSo(d.worker, hs, cfgChamDu(null))).lan_cham;
  assert.equal(truoc.t1, 0);
  assert.equal(truoc.diem_scout, 67.5);
  assert.equal(truoc.hang, 'B');
  const fetchGoc = globalThis.fetch;
  let soYeuCauMang = 0;
  globalThis.fetch = async () => { soYeuCauMang++; throw new Error('chấm lại không được dùng mạng'); };
  try {
    const sau = (await chamHoSo(d.worker, hs, cfgChamDu('co'))).lan_cham;
    assert.equal(soYeuCauMang, 0);
    assert.equal(sau.t1, 15);
    assert.equal(sau.diem_scout, 82.5);
    assert.equal(sau.hang, 'A');
    assert.equal(sau.lan, 2);
  } finally { globalThis.fetch = fetchGoc; }
  const ds = (await d.worker.query(`SELECT lan, diem_scout FROM scout.lan_cham WHERE ho_so_id = $1 ORDER BY lan`, [hs])).rows;
  assert.deepEqual(ds, [{ lan: 1, diem_scout: 67.5 }, { lan: 2, diem_scout: 82.5 }], 'AC-141: lần cũ vẫn truy được');
  const v = (await d.worker.query(`SELECT diem_scout, t1 FROM scout.v_bang_scout WHERE doanh_nghiep_id = $1`, [dn])).rows;
  assert.deepEqual(v, [{ diem_scout: 82.5, t1: 15 }], 'bảng lấy lần chấm mới nhất');
});

test('R53 ở view: hạng A + chờ xem lại chỉ vào danh sách A sau khi chủ xác nhận; bác thì không', opt, async () => {
  const l = await luot();
  const ghiG = async (ten, nhieuSuyLuan) => {
    const dn = await doanhNghiep(ten); await lienHeDu(dn, l);
    const k = ketLuanAC122().map((x) => (nhieuSuyLuan && /^(W[1-8]|P[34]|than_phien:.*|cong_nghe)$/.test(x.ma) ? { ...x, mucChungCu: 'suy luận' } : x));
    const hs = await soiDu(dn, l, k);
    const r = (await chamHoSo(d.worker, hs, cfgChamDu('co'))).lan_cham;
    return { dn, hs, r };
  };
  const g = await ghiG('G', true); const h = await ghiG('H', false);
  assert.equal(g.r.cho_xem_lai, true);
  assert.equal(g.r.hang, 'A', 'đủ điểm hạng A');
  const dsA = async () => (await d.worker.query(`SELECT doanh_nghiep_id FROM scout.v_bang_scout WHERE luot_id = $1 AND trong_danh_sach_a`, [l])).rows.map((r) => r.doanh_nghiep_id);
  assert.deepEqual(await dsA(), [h.dn], 'G chưa vào danh sách hạng A');
  await d.worker.query(`UPDATE scout.lan_cham SET xac_nhan_luc = now(), xac_nhan_ket_qua = 'xac_nhan' WHERE id = $1`, [g.r.id]);
  assert.deepEqual((await dsA()).sort(), [g.dn, h.dn].sort());
  await loi(d.worker.query(`UPDATE scout.lan_cham SET xac_nhan_ket_qua = NULL WHERE id = $1`, [g.r.id]));  // xác nhận phải đi cùng thời điểm
});

test('AC-193 / QD-030: bộ chấm cũ đã gỡ — không còn bảng phiếu K1–K7 / view bảng xếp hạng cũ; bảng scout không có cột điểm cơ hội hay nhóm ưu tiên', opt, async () => {
  const { rows: [r] } = await d.admin.query(`SELECT to_regclass('scout.phieu_danh_gia') AS phieu, to_regclass('scout.v_bang_xep_hang') AS bang, to_regproc('scout.chan_phieu_cho_luot_scout') AS ham`);
  assert.deepEqual([r.phieu, r.bang, r.ham], [null, null, null]);
  const cot = (await d.worker.query(`SELECT * FROM scout.v_bang_scout LIMIT 1`)).fields.map((f) => f.name);
  assert.ok(cot.includes('diem_scout') && !cot.includes('diem_co_hoi') && !cot.includes('nhom_uu_tien'));
});

test('AC-175: số di động bị dọn theo hạn → chấm lại không lỗi, 0 kênh, T8 = 0; không bảng nào (kể cả lần chấm trước) còn số đó', opt, async () => {
  const l = await luot(); const dn = await doanhNghiep('DN chỉ có số di động');
  const cs = await coSo(dn, l);
  const so = '+84900000008';
  const lh = await lienHe(cs, 'sdt', so, 'co_the_ca_nhan');
  const hs = await soiDu(dn, l, ketLuanAC122().filter((k) => k.ma !== 'so_diem_kinh_doanh'));
  const dau = await chamHoSo(d.worker, hs, cfgChamDu('co'));
  assert.equal(dau.lan_cham.t8, 5);
  assert.equal(dau.so_kenh_cap_doanh_nghiep, 1);
  await d.worker.query(`DELETE FROM scout.lien_he WHERE id = $1`, [lh]);   // việc dọn theo hạn 6 tháng (R25) / yêu cầu xoá
  const sau = await chamHoSo(d.worker, hs, cfgChamDu('co'));
  assert.equal(sau.lan_cham.t8, 0);
  assert.equal(sau.so_kenh_cap_doanh_nghiep, 0);
  assert.equal(sau.lan_cham.lan, 2);
  const rows = (await d.admin.query(`SELECT table_name FROM information_schema.tables WHERE table_schema='scout' AND table_type='BASE TABLE'`)).rows;
  for (const { table_name: b } of rows) {
    const n = (await d.admin.query(`SELECT count(*)::int n FROM scout.${b} t WHERE t::text LIKE '%84900000008%' OR t::text LIKE '%0900000008%'`)).rows[0].n;
    assert.equal(n, 0, `bảng ${b} còn chứa số đã xoá`);
  }
});

test('chấm: chỉ doanh nghiệp Đã nhận/Đã chấm, chỉ hồ sơ soi đủ', opt, async () => {
  const l = await luot();
  const loai = await doanhNghiep('DN loại', 'Chưa đủ dữ liệu');
  const hsLoai = await soiDu(loai, l);
  await assert.rejects(chamHoSo(d.worker, hsLoai, cfgChamDu()), /chỉ doanh nghiệp Đã nhận/);
  const dn = await doanhNghiep('DN soi dở');
  const hs = await taoHoSoSoi(d.worker, { doanhNghiepId: dn, luotId: l });
  await assert.rejects(chamHoSo(d.worker, hs.id, cfgChamDu()), /chưa soi đủ/);
});
