// Lưu ý: gom doanh nghiệp xét CẢ DB theo tên máy chủ (≥ 3 tên khác nhau trên một máy chủ → nghi dùng chung, đúng thiết kế), nên mỗi test dùng 127.0.0.1 / localhost có chủ đích; AC-110 dùng 127.0.0.1 trước mọi test khác.
// Lô 4 (verifier + review 33): hồi quy đi qua LUỒNG THẬT — `chayTim` (Maps giả: quetO / xuLyCoSo giả nhưng lưu bằng hàm thật luuTheDanhSach / luuChiTiet / doc-maps)
// rồi `chaySoi` (web giả + Chrome thật không giao diện + AI giả). Không dựng tay kết luận / trạng thái trong test. Số điện thoại / email đều GIẢ.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { chromium } from 'playwright';
import { BO_QUA, taoDbTam } from './_db.mjs';
import { napDiemScout, napKhuVuc, napNganh, napScout } from '../../src/chung/cau-hinh.mjs';
import { NhipTenMien } from '../../src/chung/nhip-ten-mien.mjs';
import { chuanHoaSdt, loaiLienHeSdt } from '../../src/chung/chuan-hoa.mjs';
import { luuTheDanhSach, luuChiTiet, datLaiOLoi } from '../../src/tim/luu.mjs';
import { chayTim } from '../../src/tim/chay-tim.mjs';
import { docChiTiet } from '../../src/tim/doc-maps.mjs';
import { chaySoi } from '../../src/soi/chay-soi.mjs';
import { layBangScout } from '../../src/soi/bang-scout.mjs';
import { donTheoHanLuu } from '../../src/chung/xoa-don.mjs';
import { dungBaoCao } from '../../src/cli/bao-cao-html.mjs';
import { dongThoiGian, dongOLoi, dongPhang } from '../../src/cli/lenh-xem.mjs';

process.env.SCOUT_HMAC_KEY = process.env.SCOUT_HMAC_KEY || 'khoa-thu-lo4-0123456789abcdef0123';
const opt = { skip: BO_QUA };
const cfg = napScout();
const cfgDiem = napDiemScout();
const cfgKhuVuc = napKhuVuc('q3-hcm');
const cfgNganh = { ...napNganh('fnb'), nhom_nganh: 'pho_bien' }; // chủ chưa khai nhóm cho fnb thật; test tự khai
let d; let dem = 0;
test.before(async () => { if (!BO_QUA) d = await taoDbTam(); });
test.after(async () => { await d?.bo(); });
const n_ = async (sql, tham = []) => (await d.admin.query(sql, tham)).rows[0].n;

const trang = (than) => `<html><head><meta name="viewport" content="width=device-width"></head><body>${than}</body></html>`;
function may(cauHinh) {
  const log = [];
  const s = http.createServer((q, r) => { log.push(q.url); const t = cauHinh(q.url); if (t == null) { r.statusCode = 404; return r.end('khong co'); } r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(t); });
  return new Promise((res) => s.listen(0, '127.0.0.1', () => res({ log, port: s.address().port, dong: () => { s.closeAllConnections?.(); s.close(); } })));
}
const taoTrinhDuyet = async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  return {
    async taoNguCanh(loai) {
      const o = loai === 'dien_thoai' ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } };
      return { ctx: await browser.newContext(o), dem: { biChan: 0, chuyenHuong: null } };
    },
    dong: () => browser.close()
  };
};
let soGoiAi = 0;
const aiRong = async () => { soGoiAi++; return { ok: true, doi_tuong: { ket_luan: [] } }; };
const moiSoi = (extra = {}) => ({ cfg, cfgDiem, cfgNganh, kiem: async () => ({ ok: true }), mang: { laIp: () => true, congChoPhep: null }, nhip: new NhipTenMien({ khoangGiay: [0, 0] }), chayAi: aiRong, khoaHmac: 'khoa-thu-lo4', ngayXem: '2026-12-11', taoTrinhDuyet, khongCho: true, ...extra });

// ---- Agent 1 (luồng thật, Maps giả) ----
const cfgTim = { ...cfg, gio_chay: { tu: '00:00', den: '24:00' }, maps: { ...cfg.maps, nghi_giua_truy_van_giay: [0, 0], nghi_giua_chi_tiet_giay: [0, 0], nghi_truy_van_gom_chi_tiet: false } };
const trinhGia = async () => ({ ctx: { close: async () => {} }, page: { isClosed: () => false } });
async function luotMoi(soO = 1) {
  const { rows: [l] } = await d.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa, bo_cham, muc_tieu_phut, ngay_mo) VALUES ('fnb','q3-hcm','[]','scout',30, current_date - $1::int) RETURNING id`, [++dem]);
  await d.admin.query(`INSERT INTO scout.o_tim (luot_id, tu_khoa, o_ma, do_sau, lat_s, lat_n, lng_w, lng_e, zoom, phan_khuc) SELECT $1, 'nhà hàng', 'o' || g, 0, 10.77, 10.78, 106.68, 106.69, 15, 'nha-hang' FROM generate_series(1, $2) g`, [l.id, soO]);
  return l.id;
}
// coSo: [{ ten, web, sdt, diaChi, tamDong }]. quetO lưu thẻ bằng luuTheDanhSach; xuLyCoSo lưu chi tiết bằng luuChiTiet (+ nhãn "Tạm thời đóng cửa" đọc bằng docChiTiet).
function maps(luotId, coSo, { loiOThu = null } = {}) {
  let k = 0;
  const quetO = async (_c, o) => {
    if (loiOThu != null && o.o_ma === loiOThu) throw new Error('Maps đổi giao diện (giả)');
    if (o.o_ma !== 'o1') { await d.admin.query(`UPDATE scout.o_tim SET trang_thai = 'xong', quet_luc = now(), so_ket_qua = 0, so_trong_khu = 0, so_moi_ca_luot = 1 WHERE id = $1`, [o.id]); return; }
    for (const c of coSo) {
      const id = ++dem;
      c.ma = `0xlo4${id}:0x${id}`;
      await luuTheDanhSach(d.worker, luotId, { ma: c.ma, placeId: null, lat: 10.7731981, lng: 106.6887174, link: `https://www.google.com/maps/place/x/data=!1s${id}`, ten: c.ten, diemSao: 4.1, soDanhGia: 90, loaiHinh: 'nhà hàng', web: c.web ?? null, dongCuaVinhVien: false, tamDongCua: !!c.tamDong }, { cfgNganh, cfgKhuVuc, nganh: 'fnb', khuVuc: 'q3-hcm', phanKhuc: o.phan_khuc });
    }
    await d.admin.query(`UPDATE scout.o_tim SET trang_thai = 'xong', quet_luc = now(), so_ket_qua = $2, so_trong_khu = $2, so_moi_ca_luot = $2 WHERE id = $1`, [o.id, coSo.length]);
  };
  const xuLyCoSo = async (_ctx, cs) => {
    const c = coSo.find((x) => x.ma === cs.ma_dia_diem_maps);
    const ct = { ...docChiTiet(`<h1>${c.ten}</h1>${c.tamDong ? '<div>Tạm thời đóng cửa</div>' : ''}`), sdtTho: c.sdt ?? null, diaChi: c.diaChi ?? null, web: c.web ?? null };
    await luuChiTiet(d.worker, cs.id, ct, { khoaHmac: 'khoa-thu-lo4', chuanHoaSdt, loaiLienHeSdt, linkMaps: cs.link_maps });
    await d.admin.query('UPDATE scout.co_so SET tim_xong_luc = now() WHERE id = $1', [cs.id]);
  };
  return { cfg: cfgTim, moTrinhDuyet: trinhGia, quetO, xuLyCoSo };
}
const coSoTheoTen = async (luotId, ten) => (await d.admin.query(`SELECT c.*, dn.trang_thai AS dn_trang_thai, dn.ly_do_loai AS dn_ly_do FROM scout.co_so c JOIN scout.co_so_luot cl ON cl.co_so_id = c.id LEFT JOIN scout.doanh_nghiep dn ON dn.id = c.doanh_nghiep_id WHERE cl.luot_id = $1 AND c.ten = $2`, [luotId, ten])).rows[0];

test('AC-149 + AC-155 + AC-104: qua chay tim → chay soi, doanh nghiệp KHÔNG web (SĐT di động Maps) và doanh nghiệp web KHÔNG có ngày đều được CHẤM; Maps "tạm đóng cửa" → Đã loại L1; không test nào tự chèn kết luận maps_trang_thai', opt, async () => {
  const web = await may(() => trang('<h1>Quán Có Web</h1><p>Chào mừng quý khách. Địa chỉ phục vụ tại quận ba, thực đơn phong phú mỗi ngày.</p>')); // KHÔNG có ngày nào
  try {
    const luotId = await luotMoi();
    const ds = [{ ten: 'Quán Không Web', sdt: '0900000003' }, { ten: 'Quán Web Không Ngày', web: `http://localhost:${web.port}/`, sdt: '0900000004' }, { ten: 'Quán Tạm Đóng', sdt: '0900000005', tamDong: true }];
    const tim = await chayTim(d.worker, { luotId, moi: maps(luotId, ds) });
    assert.match(tim.lyDoDung, /quét xong/);
    // doc-maps → luuTheDanhSach/luuChiTiet đã ghi cờ tạm đóng ở cơ sở thứ ba
    assert.equal((await coSoTheoTen(luotId, 'Quán Tạm Đóng')).truong_ghi_chu.maps_tam_dong, true);
    const soi = await chaySoi(d.worker, { luotId, moi: moiSoi() });
    assert.equal(soi.hoanTat, true, JSON.stringify(soi));
    const a = await coSoTheoTen(luotId, 'Quán Không Web');
    assert.equal(a.dn_trang_thai, 'Đã chấm', 'AC-149/155: không web, hồ sơ Maps đang mở = đang hoạt động (suy luận) → N1 đạt → được chấm');
    assert.equal((await coSoTheoTen(luotId, 'Quán Web Không Ngày')).dn_trang_thai, 'Đã chấm');
    const t = await coSoTheoTen(luotId, 'Quán Tạm Đóng');
    assert.deepEqual([t.dn_trang_thai, t.dn_ly_do], ['Đã loại', 'L1'], 'AC-104');
    const kl = (await d.admin.query(`SELECT k.gia_tri, k.muc_chung_cu, k.link, k.ngay_xem::text FROM scout.ket_luan k JOIN scout.ho_so_soi h ON h.id = k.ho_so_id WHERE h.doanh_nghiep_id = $1 AND k.ma = 'maps_trang_thai'`, [a.doanh_nghiep_id])).rows;
    assert.deepEqual([kl.length, kl[0].gia_tri, kl[0].muc_chung_cu], [1, 'đang mở', 'suy luận']); assert.match(kl[0].link, /google\.com\/maps/);
    const n1 = (await d.admin.query(`SELECT k.muc_chung_cu FROM scout.ket_luan k JOIN scout.ho_so_soi h ON h.id = k.ho_so_id WHERE h.doanh_nghiep_id = $1 AND k.ma = 'N1'`, [a.doanh_nghiep_id])).rows;
    assert.equal(n1[0].muc_chung_cu, 'suy luận');
    // AC-155: số di động công khai = một kênh (được chấm), nhưng chỉ người gọi — view soạn tin không trả
    assert.equal(await n_(`SELECT count(*)::int n FROM scout.v_lien_he_soan_tin v WHERE v.doanh_nghiep_id = $1`, [a.doanh_nghiep_id]), 0);
    // bản đầy đủ in số kèm nhãn "chỉ người gọi"; bản rút gọn không có số
    const day = await layBangScout(d.worker, luotId, { dayDu: true });
    const dnA = day.bang.find((b) => b.ten === 'Quán Không Web');
    assert.ok(dnA.lienHe.some((x) => x.gia_tri === '+84900000003' && x.chiNguoiGoi === true));
    assert.match(dongPhang(dnA, true).lien_he, /\+84900000003 \[chỉ người gọi\]/);
    assert.ok(!JSON.stringify(await layBangScout(d.worker, luotId)).includes('900000003'));
  } finally { web.dong(); }
});

test('AC-183 (ô lỗi): ô quét lỗi chặn Hoàn tất; xem + báo cáo nêu số ô lỗi và lệnh `luot dat-lai-o-loi`; xử lý xong thì lượt Hoàn tất', opt, async () => {
  const luotId = await luotMoi(2);
  const ds = [{ ten: 'Quán Ô Lỗi', sdt: '0900000006' }];
  const tim = await chayTim(d.worker, { luotId, moi: maps(luotId, ds, { loiOThu: 'o2' }) });
  assert.equal(await n_(`SELECT count(*)::int n FROM scout.o_tim WHERE luot_id = $1 AND trang_thai = 'loi'`, [luotId]), 1, tim.lyDoDung);
  const s1 = await chaySoi(d.worker, { luotId, moi: moiSoi() });
  assert.equal(s1.hoanTat, false); assert.match(s1.lyDoDung, /1 ô quét lỗi.*luot dat-lai-o-loi/);
  assert.equal((await d.admin.query('SELECT trang_thai FROM scout.luot_tim WHERE id = $1', [luotId])).rows[0].trang_thai, 'Đang chạy');
  const du = await layBangScout(d.worker, luotId);
  assert.equal(du.tienDo.nhanhLoi, 1); assert.equal(du.nhan, 'đang chạy, chưa đầy đủ');
  assert.match(dongOLoi(du.tienDo, luotId).join('\n'), new RegExp(`1.*scout luot dat-lai-o-loi ${luotId}`));
  assert.match(dungBaoCao(du), /scout luot dat-lai-o-loi/);
  assert.equal(await datLaiOLoi(d.worker, luotId), 1);
  await chayTim(d.worker, { luotId, moi: maps(luotId, ds) });
  const s2 = await chaySoi(d.worker, { luotId, moi: moiSoi() });
  assert.equal(s2.hoanTat, true, JSON.stringify(s2));
  assert.deepEqual(dongOLoi((await layBangScout(d.worker, luotId)).tienDo, luotId), []);
});

test('AC-110 (luồng thật): hai cơ sở cùng tên máy chủ, tên KHÁC nhau, web liệt kê địa chỉ cả hai → sau chay soi là MỘT doanh nghiệp 2 điểm kinh doanh, được chấm một lần', opt, async () => {
  const web = await may(() => trang('<h1>Vật tư mẫu</h1><p>Cơ sở 1: 12 Đường Mẫu Một, Quận 3. Cơ sở 2: 34 Đường Mẫu Hai, Quận 3. Khai trương kho mới ngày 20/11/2026.</p>'));
  try {
    const luotId = await luotMoi();
    const url = `http://127.0.0.1:${web.port}/`;
    const ds = [{ ten: 'Vật Tư Alpha', web: url, sdt: '0900000007', diaChi: '12 Đường Mẫu Một, Quận 3' }, { ten: 'Kho Beta Sài Gòn', web: url, sdt: '0900000008', diaChi: '34 Đường Mẫu Hai, Quận 3' }];
    await chayTim(d.worker, { luotId, moi: maps(luotId, ds) });
    const soi = await chaySoi(d.worker, { luotId, moi: moiSoi({ soLuong: 2 }) });
    assert.equal(soi.hoanTat, true, JSON.stringify(soi));
    const a = await coSoTheoTen(luotId, 'Vật Tư Alpha'); const b = await coSoTheoTen(luotId, 'Kho Beta Sài Gòn');
    assert.equal(a.doanh_nghiep_id, b.doanh_nghiep_id, 'một doanh nghiệp');
    assert.equal(a.dn_trang_thai, 'Đã chấm');
    assert.equal(await n_('SELECT count(*)::int n FROM scout.co_so WHERE doanh_nghiep_id = $1', [a.doanh_nghiep_id]), 2);
    assert.equal(await n_(`SELECT count(*)::int n FROM scout.lan_cham lc JOIN scout.ho_so_soi h ON h.id = lc.ho_so_id WHERE h.luot_id = $1`, [luotId]), 1, 'chấm đúng một lần cho doanh nghiệp gộp');
    const du = await layBangScout(d.worker, luotId);
    assert.equal(du.bang.length, 1); assert.equal(du.tienDo.soiDo + du.tienDo.choSoi, 0);
  } finally { web.dong(); }
});

test('F-12: trần số lời gọi claude -p mỗi ngày — chạm trần thì dừng lần chạy có lý do (không đánh lỗi doanh nghiệp), doanh nghiệp còn lại ở "soi dở" / chờ soi, hôm sau chạy tiếp', opt, async () => {
  const web = await may(() => trang('<h1>Quán</h1><p>Khai trương chi nhánh mới ngày 20/11/2026. Thực đơn đa dạng, phục vụ tận nơi mỗi ngày.</p>'));
  try {
    assert.equal(cfg.danh_gia.ai_goi_toi_da_moi_ngay, 800);
    await d.admin.query(`DELETE FROM scout.nhat_ky WHERE loai = 'ai_goi'`);
    const luotId = await luotMoi();
    const ds = ['Quán Một', 'Quán Hai', 'Quán Ba'].map((ten, i) => ({ ten, web: `http://localhost:${web.port}/${i}`, sdt: `090000001${i}` }));
    await chayTim(d.worker, { luotId, moi: maps(luotId, ds) });
    soGoiAi = 0;
    const cfgTran = { ...cfg, danh_gia: { ...cfg.danh_gia, ai_goi_toi_da_moi_ngay: 2 } };
    const s1 = await chaySoi(d.worker, { luotId, moi: moiSoi({ cfg: cfgTran, soLuong: 1 }) });
    assert.match(s1.lyDoDung, /chạm trần 2 lời gọi claude -p mỗi ngày/);
    assert.equal(soGoiAi, 2); assert.equal(s1.loi, 0, 'chạm trần không phải lỗi doanh nghiệp');
    assert.equal(s1.hoanTat, false);
    assert.equal(await n_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE luot_id = $1 AND loai = 'soi_loi'`, [luotId]), 0);
    assert.equal(await n_(`SELECT count(*)::int n FROM scout.doanh_nghiep d WHERE d.trang_thai = 'Đã chấm' AND EXISTS (SELECT 1 FROM scout.co_so c JOIN scout.co_so_luot cl ON cl.co_so_id = c.id WHERE c.doanh_nghiep_id = d.id AND cl.luot_id = $1)`, [luotId]), 2);
    await d.admin.query(`UPDATE scout.nhat_ky SET tao_luc = now() - interval '2 days' WHERE loai = 'ai_goi'`); // sang ngày mới
    const s2 = await chaySoi(d.worker, { luotId, moi: moiSoi({ cfg: cfgTran, soLuong: 1 }) });
    assert.equal(s2.hoanTat, true, JSON.stringify(s2)); assert.equal(soGoiAi, 3);
  } finally { web.dong(); }
});

test('F-11: nhãn liên kết đăng nhập chứa số di động / email → qua bộ che, bỏ nhãn (dùng tên miền); không bảng ket_luan / nhật ký nào chứa số đó', opt, async () => {
  const web = await may((u) => (u === '/' ? trang('<h1>Quán Đại Lý</h1><p>Khai trương ngày 20/11/2026. Thực đơn đa dạng phục vụ mỗi ngày tại quận ba.</p><a href="/dang-nhap">Đăng nhập đại lý, gọi anh An 0900000077 hoặc an.nguyen@dai-ly-mau.test</a>') : trang('<h1>Đăng nhập</h1>')));
  try {
    const luotId = await luotMoi();
    await chayTim(d.worker, { luotId, moi: maps(luotId, [{ ten: 'Quán Đại Lý', web: `http://127.0.0.1:${web.port}/`, sdt: '0900000020' }]) });
    const soi = await chaySoi(d.worker, { luotId, moi: moiSoi() });
    assert.equal(soi.hoanTat, true, JSON.stringify(soi));
    const w9 = (await d.admin.query(`SELECT k.gia_tri FROM scout.ket_luan k JOIN scout.ho_so_soi h ON h.id = k.ho_so_id WHERE h.luot_id = $1 AND k.ma = 'W9'`, [luotId])).rows;
    assert.ok(w9.length >= 1, 'có dòng W9');
    for (const r of w9) assert.ok(!/0900000077|an\.nguyen|\[SĐT\]|\[EMAIL\]|anh An/.test(r.gia_tri), `nhãn W9: ${r.gia_tri}`);
    assert.equal(await n_(`SELECT count(*)::int n FROM scout.ket_luan WHERE gia_tri ~ '0900000077|an\\.nguyen' OR trich ~ '0900000077|an\\.nguyen'`), 0);
    assert.equal(await n_(`SELECT count(*)::int n FROM scout.nhat_ky WHERE noi_dung ~ '0900000077|an\\.nguyen' OR chi_tiet::text ~ '0900000077|an\\.nguyen'`), 0);
  } finally { web.dong(); }
});

test('F-13: view soạn tin loại liên hệ của MỌI cơ sở thuộc doanh nghiệp có cờ không liên hệ (kể cả cơ sở gom vào sau) và doanh nghiệp Đã loại', opt, async () => {
  const luotId = await luotMoi();
  const dn = (await d.admin.query(`INSERT INTO scout.doanh_nghiep (khoa, loai_khoa, ten, nganh) VALUES ($1,'web','Chuỗi mẫu','fnb') RETURNING id`, [`web:chuoi-${++dem}.test`])).rows[0].id;
  const cs = async (co) => { const k = ++dem; const id = (await d.admin.query(`INSERT INTO scout.co_so (ma_dia_diem_maps, ten, ten_chuan_hoa, link_maps, lat, lng, nganh, khu_vuc, luot_dau_tien_id, doanh_nghiep_id, co_khong_lien_he) VALUES ($1,'CS','cs','https://www.google.com/maps/place/y',10.77,106.68,'fnb','q3-hcm',$2,$3,$4) RETURNING id`, [`0xf13${k}`, luotId, dn, co])).rows[0].id; await d.admin.query(`INSERT INTO scout.lien_he (co_so_id, loai, gia_tri, loai_lien_he, nguon_url) VALUES ($1,'email',$2,'co_so','https://x.test/lh')`, [id, `info${k}@chuoi-mau.test`]); return id; };
  const sach = await cs(false);
  const dem_ = () => n_('SELECT count(*)::int n FROM scout.v_lien_he_soan_tin WHERE doanh_nghiep_id = $1', [dn]);
  assert.equal(await dem_(), 1);
  await cs(true); // chi nhánh khác của cùng doanh nghiệp có cờ → cơ sở sạch cũng không được trả
  assert.equal(await dem_(), 0);
  await d.admin.query('UPDATE scout.co_so SET co_khong_lien_he = false WHERE doanh_nghiep_id = $1', [dn]);
  assert.equal(await dem_(), 2);
  await d.admin.query(`UPDATE scout.doanh_nghiep SET trang_thai = 'Đã loại', ly_do_loai = 'L1' WHERE id = $1`, [dn]);
  assert.equal(await dem_(), 0);
  void sach;
});

test('spec §6.8: lượt chưa chạy lần nào in "chưa chạy" (không "0 phút", không chênh)', opt, async () => {
  const luotId = await luotMoi();
  const du = await layBangScout(d.worker, luotId);
  assert.deepEqual(dongThoiGian(du.thoiGian), ['Thời gian chạy thực tế: chưa chạy']);
  assert.match(dungBaoCao(du), /chưa chạy/); assert.ok(!/0 phút|chênh/.test(dungBaoCao(du)));
});

test('AC-195 / R74: hạn lưu tính từ lần soi GẦN NHẤT của doanh nghiệp; không khai hạn → không xoá gì và ghi "chưa đặt hạn lưu hồ sơ soi"; có hạn → kết luận của G bị xoá bằng quyền worker, hồ sơ + lần chấm chỉ xoá khi có quyền DELETE (nhánh chờ quyền), bản ghi doanh nghiệp, khoá, cờ không liên hệ còn', opt, async () => {
  assert.equal(cfg.han_luu.ho_so_soi_thang, null, 'config chưa có số chủ duyệt');
  const web = await may(() => trang('<h1>Quán Hạn</h1><p>Khai trương ngày 20/11/2026. Thực đơn đa dạng phục vụ mỗi ngày tại quận ba.</p>'));
  try {
    const luotId = await luotMoi();
    await chayTim(d.worker, { luotId, moi: maps(luotId, [{ ten: 'Quán G Cũ', web: `http://127.0.0.1:${web.port}/`, sdt: '0900000030' }, { ten: 'Quán H Cờ', web: null, sdt: '0900000031' }]) });
    await chaySoi(d.worker, { luotId, moi: moiSoi() });
    const dnG = (await coSoTheoTen(luotId, 'Quán G Cũ')).doanh_nghiep_id, dnH = (await coSoTheoTen(luotId, 'Quán H Cờ')).doanh_nghiep_id;
    const hsG = (await d.admin.query('SELECT id FROM scout.ho_so_soi WHERE doanh_nghiep_id = $1', [dnG])).rows[0].id;
    const hsH = (await d.admin.query('SELECT id FROM scout.ho_so_soi WHERE doanh_nghiep_id = $1', [dnH])).rows[0].id;
    // G: lần soi gần nhất 13 tháng trước. H: hồ sơ cũ 14 tháng NHƯNG đã quét lại 1 tháng trước (mốc tính lại) và mang cờ không liên hệ.
    await d.admin.query(`UPDATE scout.ho_so_soi SET tao_luc = now() - interval '13 months' WHERE id = $1`, [hsG]);
    await d.admin.query(`UPDATE scout.ho_so_soi SET tao_luc = now() - interval '14 months' WHERE id = $1`, [hsH]);
    await d.admin.query(`INSERT INTO scout.ho_so_soi (doanh_nghiep_id, luot_id, lan, tao_luc) VALUES ($1, $2, 2, now() - interval '1 month')`, [dnH, luotId]);
    await d.admin.query(`UPDATE scout.co_so SET co_khong_lien_he = true WHERE doanh_nghiep_id = $1`, [dnH]);
    const dem = (hs, b) => n_(`SELECT count(*)::int n FROM scout.${b} WHERE ho_so_id = $1`, [hs]);
    const [klG, lcG, klH, lcH] = [await dem(hsG, 'ket_luan'), await dem(hsG, 'lan_cham'), await dem(hsH, 'ket_luan'), await dem(hsH, 'lan_cham')];
    assert.ok(klG > 0 && lcG === 1 && klH > 0 && lcH === 1);
    const han12 = { ...cfg.han_luu, ho_so_soi_thang: 12 };
    // (1) không khai hạn: không xoá gì, báo "chưa đặt hạn lưu hồ sơ soi"
    const khong = await donTheoHanLuu(d.worker, { ...cfg.han_luu }, { thu: false });
    assert.equal(khong.chuaDatHanHoSoSoi, true);
    assert.deepEqual([await dem(hsG, 'ket_luan'), await dem(hsG, 'lan_cham'), await dem(hsH, 'ket_luan')], [klG, lcG, klH]);
    // (2) có hạn 12 tháng, chế độ thử chỉ đếm
    const thu = await donTheoHanLuu(d.worker, han12, { thu: true });
    assert.deepEqual([thu.ketLuanQuaHan, thu.lanChamQuaHan, thu.hoSoSoiQuaHan], [klG, 1, 1]);
    assert.equal(await dem(hsG, 'ket_luan'), klG);
    // (3) worker gọi hàm hẹp (T-050): xoá đủ ba bảng của G; H (quét lại trong hạn) và bản ghi doanh nghiệp / khoá / cờ còn nguyên
    const w = await donTheoHanLuu(d.worker, han12, { thu: false });
    assert.equal(w.hoSoSoiDaXoa, true); assert.deepEqual([w.lanChamDaXoa, w.ketLuanDaXoa, w.hoSoDaXoa], [1, klG, 1]);
    assert.deepEqual([await dem(hsG, 'ket_luan'), await dem(hsG, 'lan_cham'), await n_('SELECT count(*)::int n FROM scout.ho_so_soi WHERE id = $1', [hsG])], [0, 0, 0]);
    assert.equal(await n_('SELECT count(*)::int n FROM scout.doanh_nghiep WHERE id = $1 AND khoa IS NOT NULL', [dnG]), 1, 'bản ghi doanh nghiệp G + khoá còn');
    assert.equal(await n_('SELECT count(*)::int n FROM scout.co_so WHERE doanh_nghiep_id = $1', [dnG]), 1, 'cơ sở của G còn');
    assert.deepEqual([await dem(hsH, 'ket_luan'), await dem(hsH, 'lan_cham')], [klH, lcH], 'H đã quét lại trong hạn: không đổi');
    assert.equal((await d.admin.query('SELECT bool_and(co_khong_lien_he) b FROM scout.co_so WHERE doanh_nghiep_id = $1', [dnH])).rows[0].b, true);
    // (4) chạy lần nữa: không còn gì quá hạn
    assert.deepEqual((await donTheoHanLuu(d.worker, han12, { thu: false })).hoSoDaXoa, 0);
  } finally { web.dong(); }
});

test('T-050: worker DELETE thẳng lan_cham / ho_so_soi vẫn bị từ chối; hàm dọn từ chối null và số dưới sàn 6; hàm không gọi được bởi vai ngoài worker (không PUBLIC); hồ sơ chưa quá hạn còn nguyên', opt, async () => {
  for (const b of ['lan_cham', 'ho_so_soi']) await assert.rejects(d.worker.query(`DELETE FROM scout.${b}`), /permission denied/, b);
  for (const thang of [null, 5, 0, -12]) await assert.rejects(d.worker.query('SELECT * FROM scout.don_ho_so_soi_qua_han($1)', [thang]), /hạn lưu hồ sơ soi phải là số tháng >= 6/, String(thang));
  await assert.rejects(donTheoHanLuu(d.worker, { ...cfg.han_luu, ho_so_soi_thang: 3 }, { thu: false }), /số tháng >= 6/);
  // chưa quá hạn: hồ sơ soi gần đây còn nguyên sau khi hàm chạy với sàn 6 tháng
  const truoc = await n_('SELECT count(*)::int n FROM scout.ho_so_soi');
  const ganDay = () => n_(`SELECT count(*)::int n FROM scout.ho_so_soi WHERE tao_luc > now() - interval '6 months'`);
  const gan0 = await ganDay();
  const ket = (await d.worker.query('SELECT * FROM scout.don_ho_so_soi_qua_han(6)')).rows[0];
  assert.equal(await n_('SELECT count(*)::int n FROM scout.ho_so_soi'), truoc - ket.ho_so_da_xoa);
  assert.equal(await ganDay(), gan0, 'hồ sơ chưa quá hạn còn nguyên');
  const { rows: [q] } = await d.admin.query(`SELECT has_function_privilege('public', 'scout.don_ho_so_soi_qua_han(integer)', 'EXECUTE') AS cho_public, has_function_privilege('scout_worker', 'scout.don_ho_so_soi_qua_han(integer)', 'EXECUTE') AS cho_worker, p.prosecdef, p.proconfig FROM pg_proc p WHERE p.proname = 'don_ho_so_soi_qua_han'`);
  assert.deepEqual([q.cho_public, q.cho_worker, q.prosecdef], [false, true, true]);
  assert.ok(q.proconfig.some((c) => /^search_path=scout, pg_temp$/.test(c)), String(q.proconfig));
});
