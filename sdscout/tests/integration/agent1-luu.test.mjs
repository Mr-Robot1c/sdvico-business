import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, utimesSync, existsSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BO_QUA, taoDbTam } from './_db.mjs';
import { napNganh, napKhuVuc, napScout } from '../../src/chung/cau-hinh.mjs';
import { moLuot, luuTheDanhSach, themLienHe, chiaOCon, luuChiTiet, khoiPhucCoSo, hangDoiCoSo, thoiDiemSomNhatMoLuot } from '../../src/tim/luu.mjs';
import { dauBam } from '../../src/chung/dau-bam.mjs';
import { xoaLienHe, donTheoHanLuu, danhDauYeuCauXong } from '../../src/chung/xoa-don.mjs';
import { kiemTraTiep } from '../../src/cli/lenh-chay.mjs';
import { chuanHoaSdt, loaiLienHeSdt } from '../../src/chung/chuan-hoa.mjs';

const opt = { skip: BO_QUA };
const nk = napNganh('nha-khoa');
const cfgNganh = { ...nk, nhom_nganh: 'pho_bien', phan_khuc: [{ ma: 'nha-khoa', ten: 'Nha khoa', tu_khoa_maps: nk.tu_khoa_maps }] }; // dữ liệu thẻ nha khoa + khuôn scout (mọi lượt đều là lượt scout, QD-030); chỉ trong test
const cfgKhuVuc = napKhuVuc('q3-hcm');
const cfgScout = napScout();
const KHOA = 'khoa-thu-nghiem';
let d;
test.before(async () => { if (!BO_QUA) d = await taoDbTam(); });
test.after(async () => { await d?.bo(); });

let dem = 0;
const the = (o = {}) => ({ ma: `0x${++dem}:0x${dem}`, placeId: null, lat: 10.7731981, lng: 106.6887174, link: `https://www.google.com/maps/place/x/data=!1s0x${dem}`, ten: `Nha khoa ${dem}`, diemSao: 4.7, soDanhGia: 281, loaiHinh: 'Phòng khám nha khoa', web: null, dongCuaVinhVien: false, ...o });
const ctx = (khuVuc = 'q3-hcm') => ({ cfgNganh, cfgKhuVuc, nganh: 'nha-khoa', khuVuc });
const moLuotMoi = async (kv = 'q3-hcm', lui = 0) => {
  const r = await moLuot(d.worker, { nganh: 'nha-khoa', khuVuc: kv, cfgNganh, cfgKhuVuc, cfgScout });
  if (lui) await d.admin.query(`UPDATE scout.luot_tim SET ngay_mo = ngay_mo - $2::int WHERE id = $1`, [r.luotId, lui]);
  return r;
};
const lh = (coSoId, o = {}) => ({ coSoId, loai: 'sdt', giaTri: '+84900000042', loaiLienHe: 'co_the_ca_nhan', nguon: 'maps', url: 'https://maps/x', khoaHmac: KHOA, ...o });

test('AC-4 + AC-81: mở lượt gieo ô đúng từ khoá của config; lượt thứ hai cùng khu vực cùng ngày bị TỪ CHỐI kèm giờ sớm nhất', opt, async () => {
  const a = await moLuotMoi();
  const { rows } = await d.admin.query('SELECT DISTINCT tu_khoa FROM scout.o_tim WHERE luot_id = $1', [a.luotId]);
  assert.deepEqual(rows.map((r) => r.tu_khoa).sort(), [...cfgNganh.tu_khoa_maps].sort());
  assert.equal((await d.admin.query('SELECT tu_khoa FROM scout.luot_tim WHERE id = $1', [a.luotId])).rows[0].tu_khoa.length, cfgNganh.tu_khoa_maps.length);
  assert.ok(a.soO >= 5 * 10);
  await assert.rejects(moLuotMoi(), /TỪ CHỐI.*sớm nhất \d{4}-\d\d-\d\d 00:00/);
  assert.equal(thoiDiemSomNhatMoLuot(new Date('2026-12-14T13:00:00Z')), '2026-12-15 00:00'); // 20:00 giờ VN ngày 14
  assert.equal((await d.admin.query(`SELECT count(*)::int n FROM scout.luot_tim WHERE khu_vuc = 'q3-hcm' AND ngay_mo = (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`)).rows[0].n, 1);
});

test('AC-2 + AC-3 + AC-89: chống trùng qua từ khoá/lượt; ngoài ngành bị loại có lý do; ngoài khu vực chỉ giữ mã', opt, async () => {
  const l1 = (await d.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa, ngay_mo) VALUES ('nha-khoa','q3-hcm','[]','2020-01-01') RETURNING id`)).rows[0].id;
  const l2 = (await d.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa, ngay_mo) VALUES ('nha-khoa','q3-hcm','[]','2020-01-02') RETURNING id`)).rows[0].id;
  const tam = the({ ten: 'Nha Khoa Tấm Dentist Quận 3' });
  assert.equal(await luuTheDanhSach(d.worker, l1, tam, ctx()), 'moi');
  assert.equal(await luuTheDanhSach(d.worker, l1, tam, ctx()), 'cu'); // từ khoá thứ hai, cùng lượt
  assert.equal(await luuTheDanhSach(d.worker, l2, tam, ctx()), 'cu'); // lượt 2: tìm thấy nhưng không "mới"
  const r = (await d.admin.query(`SELECT count(*)::int n FROM scout.co_so WHERE ma_dia_diem_maps = $1`, [tam.ma])).rows[0].n;
  assert.equal(r, 1);
  const cl = (await d.admin.query(`SELECT luot_id, la_moi FROM scout.co_so_luot cl JOIN scout.co_so c ON c.id = cl.co_so_id WHERE c.ma_dia_diem_maps = $1 ORDER BY luot_id`, [tam.ma])).rows;
  assert.deepEqual(cl, [{ luot_id: l1, la_moi: true }, { luot_id: l2, la_moi: false }]);
  assert.equal((await d.admin.query('SELECT so_moi FROM scout.v_luot_dem WHERE luot_id = $1', [l2])).rows[0].so_moi, 0);

  const thuoc = the({ ten: 'Nhà thuốc A', loaiHinh: 'Nhà thuốc' });
  await luuTheDanhSach(d.worker, l1, thuoc, ctx());
  const t = (await d.admin.query(`SELECT trang_thai, ly_do_loai FROM scout.co_so WHERE ma_dia_diem_maps = $1`, [thuoc.ma])).rows;
  assert.deepEqual(t, [{ trang_thai: 'Đã loại', ly_do_loai: 'ngoài ngành' }]); // bản ghi còn nguyên, không xoá
  const dong = the({ dongCuaVinhVien: true });
  await luuTheDanhSach(d.worker, l1, dong, ctx());
  assert.equal((await d.admin.query(`SELECT ly_do_loai FROM scout.co_so WHERE ma_dia_diem_maps = $1`, [dong.ma])).rows[0].ly_do_loai, 'đóng cửa vĩnh viễn');

  // AC-89
  const m2 = the({ lat: 10.7725, lng: 106.6980, ten: 'Chợ Bến Thành Dental' });
  const m3 = the({ lat: null, lng: null, ten: 'Không toạ độ XYZ' });
  assert.equal(await luuTheDanhSach(d.worker, l1, m2, ctx()), 'ngoai_khu_vuc');
  assert.equal(await luuTheDanhSach(d.worker, l1, m2, ctx()), 'ngoai_khu_vuc'); // từ khoá thứ hai
  assert.equal(await luuTheDanhSach(d.worker, l1, m3, ctx()), 'chua_ro_khu_vuc');
  const dm = (await d.admin.query('SELECT so_ngoai_khu_vuc, so_chua_ro_khu_vuc FROM scout.v_luot_dem WHERE luot_id = $1', [l1])).rows[0];
  assert.deepEqual(dm, { so_ngoai_khu_vuc: 1, so_chua_ro_khu_vuc: 1 });
  assert.equal((await d.admin.query('SELECT count(*)::int n FROM scout.co_so WHERE ma_dia_diem_maps = ANY($1)', [[m2.ma, m3.ma]])).rows[0].n, 0);
  const dump = JSON.stringify((await d.admin.query(`SELECT row_to_json(t) FROM (SELECT * FROM scout.luot_ngoai_khu_vuc UNION ALL SELECT NULL, NULL, NULL WHERE false) t`)).rows) + JSON.stringify((await d.admin.query('SELECT noi_dung FROM scout.nhat_ky')).rows);
  assert.ok(!/Bến Thành|XYZ/.test(dump));
});

test('AC-5 / AC-6 / AC-61: liên hệ hai nguồn một dòng; thiếu nguồn không lưu; cờ không liên hệ + dấu băm chặn thu lại', opt, async () => {
  const { luotId } = await moLuotMoi('kv-lh', 0).catch(async () => ({ luotId: (await d.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa, ngay_mo) VALUES ('nha-khoa','kv-lh','[]','2020-02-01') RETURNING id`)).rows[0].id }));
  await luuTheDanhSach(d.worker, luotId, the(), ctx());
  const x = (await d.admin.query('SELECT max(id) id FROM scout.co_so')).rows[0].id;
  const s = chuanHoaSdt('0900 000 042');
  assert.equal(await themLienHe(d.worker, lh(x, { giaTri: chuanHoaSdt('+84 900 000 042'), url: 'https://maps/x' })), 'da_luu');
  assert.equal(await themLienHe(d.worker, lh(x, { giaTri: s, nguon: 'web', url: 'https://nieng-rang.com/' })), 'da_luu');
  const q = await d.admin.query(`SELECT l.gia_tri, count(n.id)::int nguon FROM scout.lien_he l JOIN scout.lien_he_nguon n ON n.lien_he_id = l.id WHERE l.co_so_id = $1 GROUP BY 1`, [x]);
  assert.deepEqual(q.rows, [{ gia_tri: '+84900000042', nguon: 2 }]);
  assert.equal(await themLienHe(d.worker, lh(x, { loai: 'email', giaTri: 'doan@mien.vn', loaiLienHe: 'co_so', url: null })), 'bo_thieu_nguon');
  assert.equal((await d.admin.query(`SELECT count(*)::int n FROM scout.lien_he WHERE loai='email' AND nguon_url IS NULL AND dung_duoc`)).rows[0].n, 0);

  // yêu cầu xoá -> cờ + dấu băm; lượt sau không thu lại; cơ sở Y khác cùng công bố S: S bị bỏ, E4 được lưu
  await xoaLienHe(d.worker, '0900 000 042', { khoaHmac: KHOA });
  assert.equal((await d.admin.query('SELECT co_khong_lien_he FROM scout.co_so WHERE id = $1', [x])).rows[0].co_khong_lien_he, true);
  assert.equal(await themLienHe(d.worker, lh(x, { giaTri: '+84900000111', url: 'https://maps/x' })), 'bo_co_khong_lien_he');
  await luuTheDanhSach(d.worker, luotId, the({ ten: 'Cơ sở Y' }), ctx());
  const y = (await d.admin.query('SELECT max(id) id FROM scout.co_so')).rows[0].id;
  assert.equal(await themLienHe(d.worker, lh(y)), 'bo_dau_bam');
  assert.equal(await themLienHe(d.worker, lh(y, { loai: 'email', giaTri: 'e4@y.vn', loaiLienHe: 'co_so', nguon: 'web', url: 'https://y.vn/lien-he' })), 'da_luu');
  assert.equal((await d.admin.query(`SELECT count(*)::int n FROM scout.lien_he WHERE gia_tri = '+84900000042'`)).rows[0].n, 0);
});

test('AC-59/60/62/65/63: yêu cầu xoá xoá thật, giữ dữ liệu doanh nghiệp, chỉ còn dấu băm, xoá ảnh + file xuất, không khớp vẫn lưu dấu băm', opt, async () => {
  const { xoaLienHe: _x, soGioXuLy, trangThaiYeuCau, soYeuCauQuaHan } = await import('../../src/chung/xoa-don.mjs');
  const l = (await d.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa, ngay_mo) VALUES ('nha-khoa','kv-xoa','[]','2020-03-01') RETURNING id`)).rows[0].id;
  await luuTheDanhSach(d.worker, l, the({ ten: 'Cơ sở X' }), ctx());
  const x = (await d.admin.query('SELECT max(id) id FROM scout.co_so')).rows[0].id;
  for (const [loai, gt, lhe] of [['sdt', '+84900000001', 'co_the_ca_nhan'], ['sdt', '+842800000001', 'co_so'], ['email', 'bs@gmail.com', 'co_the_ca_nhan'], ['zalo', 'https://zalo.me/0900000001', 'co_the_ca_nhan'], ['facebook', 'https://www.facebook.com/pg/x', 'co_so']]) {
    await themLienHe(d.worker, lh(x, { loai, giaTri: gt, loaiLienHe: lhe }));
  }
  const dir = mkdtempSync(join(tmpdir(), 'sc-'));
  const anh = join(dir, 'anh'); mkdirSync(join(anh, String(x)), { recursive: true }); writeFileSync(join(anh, String(x), 'a.png'), 'x');
  const xuat = join(dir, 'xuat'); mkdirSync(xuat); writeFileSync(join(xuat, 'day-du.csv'), '+84900000001'); writeFileSync(join(xuat, 'rut-gon.csv'), 'x');
  const kq = await xoaLienHe(d.worker, '0900 000 001', { khoaHmac: KHOA, thuMucAnh: anh, thuMucXuat: xuat });
  assert.equal(kq.lienHeDaXoa, 5); assert.equal(kq.soFileXuat, 2);
  assert.equal((await d.admin.query('SELECT count(*)::int n FROM scout.lien_he WHERE co_so_id = $1', [x])).rows[0].n, 0);
  assert.equal(existsSync(join(anh, String(x))), false);
  assert.deepEqual(readdirSync(xuat), []);
  const cs = (await d.admin.query('SELECT ten, diem_sao, co_khong_lien_he FROM scout.co_so WHERE id = $1', [x])).rows[0];
  assert.deepEqual(cs, { ten: 'Cơ sở X', diem_sao: 4.7, co_khong_lien_he: true });
  // chỉ còn dấu băm: không bảng nào chứa SĐT thô ở 3 dạng viết
  const toanBo = JSON.stringify(await Promise.all(['co_so', 'lien_he', 'lien_he_nguon', 'dau_bam_xoa', 'nhat_ky', 'yeu_cau_xoa'].map((t) => d.admin.query(`SELECT row_to_json(t) FROM scout.${t} t`).then((r) => r.rows))));
  assert.ok(!/84900000001|0900000001|0900 000 001/.test(toanBo));
  assert.equal((await d.admin.query('SELECT count(*)::int n FROM scout.dau_bam_xoa WHERE dau_bam = $1', [dauBam('+84900000001', KHOA)])).rows[0].n, 1);
  assert.equal((await d.admin.query('SELECT count(*)::int n FROM scout.dau_bam_xoa WHERE dau_bam = $1', [dauBam('+84900000001', 'khoa-khac')])).rows[0].n, 0);
  // AC-62: không khớp cơ sở nào
  const truoc = (await d.admin.query('SELECT count(*)::int n FROM scout.co_so WHERE co_khong_lien_he')).rows[0].n;
  const k2 = await xoaLienHe(d.worker, '0900 000 333', { khoaHmac: KHOA });
  assert.equal(k2.coSo, 0);
  assert.equal((await d.admin.query('SELECT count(*)::int n FROM scout.co_so WHERE co_khong_lien_he')).rows[0].n, truoc);
  assert.equal((await d.admin.query('SELECT count(*)::int n FROM scout.dau_bam_xoa WHERE dau_bam = $1', [dauBam('+84900000333', KHOA)])).rows[0].n, 1);
  assert.equal(await themLienHe(d.worker, lh(x, { giaTri: '+84900000333' })), 'bo_co_khong_lien_he');
  // yêu cầu có thời điểm nhận + xong (AC-59)
  await danhDauYeuCauXong(d.worker, kq.yeuCauId);
  const yc = (await d.admin.query('SELECT nhan_luc, xong_luc FROM scout.yeu_cau_xoa WHERE id = $1', [kq.yeuCauId])).rows[0];
  assert.ok(yc.nhan_luc && yc.xong_luc);
  // AC-63 (số học thuần)
  const t = (s) => new Date(`${s}+07:00`);
  const y1 = { nhan_luc: t('2026-12-14T09:00:00'), xong_luc: t('2026-12-16T08:00:00') };
  const y2 = { nhan_luc: t('2026-12-14T09:00:00'), xong_luc: null };
  const bay = t('2026-12-17T10:00:00');
  assert.equal(soGioXuLy(y1, bay), 47);
  assert.equal(soGioXuLy(y2, bay), 73);
  assert.match(trangThaiYeuCau(y2, bay), /^đang xử lý/);
  assert.equal(soYeuCauQuaHan([y1, y2], bay), 1);
});

test('AC-56/57/58/91: dọn theo hạn lưu (liên hệ cá nhân 6 tháng ±1 ngày, tìm lại tính lại hạn, ảnh/phiên AI/file xuất 90 ngày)', opt, async () => {
  const L = async (kv, ngay) => (await d.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa, ngay_mo) VALUES ('nha-khoa',$1,'[]',$2) RETURNING id`, [kv, ngay])).rows[0].id;
  const l1 = await L('kv-don-1', '2019-01-01'), l2 = await L('kv-don-2', '2019-01-02');
  const dat = async (id, interval) => d.admin.query(`UPDATE scout.co_so_luot SET thay_luc = now() - $2::interval WHERE co_so_id = $1`, [id, interval]);
  const tao = async (ten, interval) => {
    await luuTheDanhSach(d.worker, l1, the({ ten }), ctx());
    const id = (await d.admin.query('SELECT max(id) id FROM scout.co_so')).rows[0].id;
    await themLienHe(d.worker, lh(id, { giaTri: chuanHoaSdt(`09${String(dem).padStart(8, '1')}`) ?? '+84900000099' }));
    await themLienHe(d.worker, lh(id, { loai: 'sdt', giaTri: `+8428000${String(id).padStart(5, '0')}`, loaiLienHe: 'co_so' }));
    await dat(id, interval);
    return id;
  };
  const A = await tao('A', '6 months 1 day'), B = await tao('B', '6 months - 1 day');
  const C = await tao('C', '7 months');
  await d.admin.query('INSERT INTO scout.co_so_luot (co_so_id, luot_id, la_moi) VALUES ($1,$2,false)', [C, l2]); // tìm lại gần đây (thay_luc = now)
  const dir = mkdtempSync(join(tmpdir(), 'don-'));
  const tuoi = (f, ngay) => { writeFileSync(f, 'x'); const t = new Date(Date.now() - ngay * 86400_000); utimesSync(f, t, t); };
  for (const sub of ['anh', 'anh-loi', 'phien-ai', 'xuat']) mkdirSync(join(dir, sub));
  tuoi(join(dir, 'anh', 'a91.png'), 91); tuoi(join(dir, 'anh-loi', 'chan91.png'), 91); tuoi(join(dir, 'anh', 'a89.png'), 89);
  tuoi(join(dir, 'phien-ai', 'p91'), 91); tuoi(join(dir, 'phien-ai', 'p89'), 89); tuoi(join(dir, 'xuat', 'x91.csv'), 91); tuoi(join(dir, 'xuat', 'x89.csv'), 89);
  writeFileSync(join(dir, 'khong-thuoc-sdscout.txt'), 'x');
  const han = cfgScout.han_luu;
  const thuMuc = { anh: [join(dir, 'anh'), join(dir, 'anh-loi')], phienAi: [join(dir, 'phien-ai')], xuat: [join(dir, 'xuat')] };
  const thu = await donTheoHanLuu(d.worker, han, { thuMuc, thu: true });
  assert.equal(thu.lienHeCaNhan, 1); assert.equal(existsSync(join(dir, 'anh', 'a91.png')), true); // thử: không xoá
  const kq = await donTheoHanLuu(d.worker, han, { thuMuc });
  assert.equal(kq.lienHeCaNhan, 1); assert.equal(kq.anh, 2); assert.equal(kq.phienAi, 1); assert.equal(kq.fileXuat, 1);
  const con = async (id, loai) => (await d.admin.query('SELECT count(*)::int n FROM scout.lien_he WHERE co_so_id = $1 AND loai_lien_he = $2', [id, loai])).rows[0].n;
  assert.equal(await con(A, 'co_the_ca_nhan'), 0); assert.equal(await con(A, 'co_so'), 1);
  assert.equal(await con(B, 'co_the_ca_nhan'), 1); assert.equal(await con(B, 'co_so'), 1);
  assert.equal(await con(C, 'co_the_ca_nhan'), 1); // AC-58: tìm lại thì tính lại hạn
  assert.equal((await d.admin.query('SELECT count(*)::int n FROM scout.co_so WHERE id = ANY($1)', [[A, B, C]])).rows[0].n, 3);
  assert.deepEqual(readdirSync(join(dir, 'anh')), ['a89.png']);
  assert.ok(existsSync(join(dir, 'khong-thuoc-sdscout.txt')));
  assert.deepEqual(readdirSync(join(dir, 'xuat')), ['x89.csv']);
});

test('AC-64: yêu cầu xoá xoá mọi liên hệ của cơ sở và đặt cờ không liên hệ; bản ghi cơ sở vẫn còn', opt, async () => {
  const l = await L2('kv-xem');
  await luuTheDanhSach(d.worker, l, the({ ten: 'Xem 1' }), ctx());
  const id = (await d.admin.query('SELECT max(id) id FROM scout.co_so')).rows[0].id;
  await themLienHe(d.worker, lh(id, { giaTri: '+84900000007' }));
  await themLienHe(d.worker, lh(id, { loai: 'email', giaTri: 'info@xem1.vn', loaiLienHe: 'co_so', url: 'https://xem1.vn/lh' }));
  await xoaLienHe(d.worker, '+84900000007', { khoaHmac: KHOA });
  assert.equal((await d.admin.query('SELECT count(*)::int n FROM scout.lien_he WHERE co_so_id = $1 AND gia_tri = $2', [id, '+84900000007'])).rows[0].n, 0);
  assert.equal((await d.admin.query('SELECT co_khong_lien_he FROM scout.co_so WHERE id = $1', [id])).rows[0].co_khong_lien_he, true);
});
async function L2(kv) { return (await d.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa, ngay_mo) VALUES ('nha-khoa',$1,'[]','2018-01-01') RETURNING id`, [kv])).rows[0].id; }

test('AC-7/82/83: bị chặn giữ dữ liệu; chạy tiếp < 24 giờ TỪ CHỐI kèm giờ sớm nhất; đủ 24 giờ thì cho', opt, async () => {
  const l = await L2('kv-chan');
  for (let i = 0; i < 12; i++) await luuTheDanhSach(d.worker, l, the(), ctx());
  const chan = new Date('2026-12-14T03:00:00Z'); // 10:00 giờ VN
  await d.admin.query(`UPDATE scout.luot_tim SET trang_thai = 'Bị chặn', bi_chan_luc = $2, ly_do_chan = 'x' WHERE id = $1`, [l, chan]);
  const luot = (await d.admin.query('SELECT * FROM scout.luot_tim WHERE id = $1', [l])).rows[0];
  assert.equal(luot.trang_thai, 'Bị chặn');
  assert.equal((await d.admin.query('SELECT so_tim_thay FROM scout.v_luot_dem WHERE luot_id = $1', [l])).rows[0].so_tim_thay, 12);
  assert.throws(() => kiemTraTiep(luot, cfgScout, new Date('2026-12-15T02:00:00Z').getTime()), /TỪ CHỐI.*2026-12-15 10:00/); // 09:00 VN, 23 giờ sau
  assert.doesNotThrow(() => kiemTraTiep(luot, cfgScout, new Date('2026-12-15T03:00:00Z').getTime()));
  assert.throws(() => kiemTraTiep({ ...luot, trang_thai: 'Đang chạy' }, cfgScout), /không cần chạy tiếp/);
});

test('chia ô bão hoà thành ô con (chỉ ô giao đa giác), zoom +1; khôi phục cơ sở Đã loại; hàng đợi chi tiết', opt, async () => {
  const { luotId } = await moLuot(d.worker, { nganh: 'nha-khoa', khuVuc: 'q3-hcm', cfgNganh, cfgKhuVuc, cfgScout }).catch(async () => ({ luotId: await L2('kv-chia') }));
  const { rows: [o] } = await d.admin.query(`INSERT INTO scout.o_tim (luot_id, tu_khoa, o_ma, lat_s, lat_n, lng_w, lng_e, zoom) VALUES ($1,'t','r1c1',10.775,10.782,106.675,106.690,17) ON CONFLICT (luot_id, tu_khoa, o_ma) DO UPDATE SET zoom = 17 RETURNING *`, [luotId]);
  const n = await d.admin.query('SELECT 1').then(() => chiaOCon(d.admin, o, cfgKhuVuc, cfgScout));
  assert.ok(n >= 1 && n <= 4);
  const con = (await d.admin.query('SELECT zoom, do_sau, o_ma FROM scout.o_tim WHERE cha_id = $1', [o.id])).rows;
  assert.ok(con.every((c) => c.zoom === 18 && c.do_sau === 1 && c.o_ma.startsWith('r1c1.')));
  // khôi phục
  await luuTheDanhSach(d.worker, luotId, the({ loaiHinh: 'Nhà thuốc' }), ctx());
  const id = (await d.admin.query(`SELECT max(id) id FROM scout.co_so WHERE trang_thai = 'Đã loại'`)).rows[0].id;
  assert.equal(await khoiPhucCoSo(d.worker, id), true);
  assert.equal(await khoiPhucCoSo(d.worker, id), false); // không còn Đã loại
  const c = (await d.admin.query('SELECT trang_thai, ly_do_loai, truong_ghi_chu FROM scout.co_so WHERE id = $1', [id])).rows[0];
  assert.equal(c.trang_thai, 'Đã tìm thấy'); assert.equal(c.ly_do_loai, null); assert.equal(c.truong_ghi_chu.khoi_phuc, true);
  const q = await hangDoiCoSo(d.worker, luotId, 30);
  assert.ok(q.some((r) => r.id === id));
  await d.admin.query('UPDATE scout.co_so SET tim_xong_luc = now(), chi_tiet_luc = now() WHERE id = $1', [id]);
  assert.ok(!(await hangDoiCoSo(d.worker, luotId, 30)).some((r) => r.id === id));
  // chi tiết: ghi trường + SĐT Maps; plus_code trùng khoá dự phòng không làm hỏng
  const ct = { docDuoc: true, diaChi: '298 NTMK', web: 'https://nieng-rang.com/', sdtTho: '0900000043', plusCode: 'QMFQ+7F', diemSao: 4.7, soDanhGia: 281, loaiHinh: 'Phòng khám nha khoa', gioMoCua: null, thieu: { gio_mo_cua: 'khong_co_tren_maps' } };
  await luuChiTiet(d.worker, id, ct, { khoaHmac: KHOA, chuanHoaSdt, loaiLienHeSdt, linkMaps: 'https://maps/x' });
  const r = (await d.admin.query(`SELECT dia_chi, web_url, plus_code, truong_ghi_chu FROM scout.co_so WHERE id = $1`, [id])).rows[0];
  assert.equal(r.dia_chi, '298 NTMK'); assert.equal(r.plus_code, 'QMFQ+7F'); assert.equal(r.truong_ghi_chu.gio_mo_cua, 'khong_co_tren_maps');
  assert.equal((await d.admin.query(`SELECT gia_tri FROM scout.lien_he WHERE co_so_id = $1 AND loai = 'sdt'`, [id])).rows[0].gia_tri, '+84900000043');
});

test('AC-90: nhật ký không chứa liên hệ (mọi thao tác ghi nhật ký chỉ có mã/số đếm)', opt, async () => {
  const { rows } = await d.admin.query('SELECT noi_dung, chi_tiet FROM scout.nhat_ky');
  const s = JSON.stringify(rows);
  assert.ok(!/\+84\d{8,}|\b0\d{9}\b|@[a-z0-9-]+\.[a-z]{2,}/i.test(s), 'nhật ký không chứa SĐT/email');
});
