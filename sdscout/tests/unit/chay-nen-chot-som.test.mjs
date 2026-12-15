// F-002 R112–R119 (spec 32, QD-042/045): phần THUẦN, không mạng, không DB — bậc ưu tiên, mục tiêu kết quả, cổng bị chặn (phần luật), chờ của vòng chạy nền, ước lượng, khuôn lô.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { xepTheoBac, bacCoSo, coSdtTheTuThe } from '../../src/tim/bac-uu-tien.mjs';
import { demDat, duMucTieu, chuanMucTieu, mucTieuMacDinh, docSoThap } from '../../src/chung/muc-tieu.mjs';
import { kiemScout, napScout } from '../../src/chung/cau-hinh.mjs';
import { msDenKhungGioKe, msDenNgayKe } from '../../src/chung/gio-vn.mjs';
import { uocLuong, dongTinhTrangQuet } from '../../src/soi/tinh-trang-quet.mjs';
import { cheSoTrongLoi } from '../../src/tim/chay-tim.mjs';
import { mucTieuTuCo } from '../../src/cli/lenh-luot.mjs';
import { kiemLo } from '../../web/chung/khuon-lo.mjs';
import { dungLoMau } from '../fixtures/trang/lo-mau.mjs';
import { napDiemScout } from '../../src/chung/cau-hinh.mjs';

const NEN_TANG = ['facebook.com'];

test('AC-277: bậc ưu tiên từ thẻ danh sách — A có web riêng, B (mạng xã hội + có số / chưa rõ), C (không web, thẻ không có số); không ai bị loại', () => {
  const t = (id) => new Date(2026, 11, 15, 8, 0, id);
  const ds = [
    { id: 1, web_url: 'https://chuoi-mau.test/q3', co_sdt_the: true, thay_luc: t(1) },
    { id: 2, web_url: 'https://chuoi-mau.test/q1', co_sdt_the: false, thay_luc: t(2) },
    { id: 3, web_url: 'https://quan-le-mau.test', co_sdt_the: true, thay_luc: t(3) },
    { id: 4, web_url: 'https://facebook.com/quan-mau', co_sdt_the: true, thay_luc: t(4) },
    { id: 5, web_url: null, co_sdt_the: false, thay_luc: t(5) },
    { id: 6, web_url: null, co_sdt_the: null, thay_luc: t(6) }
  ];
  const xep = xepTheoBac([...ds].reverse(), NEN_TANG);
  assert.deepEqual(Object.fromEntries(xep.map((x) => [x.id, x.bac])), { 1: 'A', 2: 'A', 3: 'A', 4: 'B', 6: 'B', 5: 'C' });
  assert.deepEqual(xep.map((x) => x.id), [1, 2, 3, 4, 6, 5]);
  assert.equal(xep.length, 6);
  assert.equal(bacCoSo({ web_url: 'không phải url', co_sdt_the: null }, NEN_TANG), 'B');
});

test('R112: trong bậc A, tên máy chủ trùng nhiều cơ sở hơn đi trước, dù tìm thấy sau; cùng số trùng thì theo thứ tự tìm thấy rồi mã nhỏ', () => {
  const t = (s) => new Date(2026, 11, 15, 8, 0, s);
  const xep = xepTheoBac([
    { id: 10, web_url: 'https://le.test', co_sdt_the: true, thay_luc: t(1) },
    { id: 11, web_url: 'https://chuoi.test/a', co_sdt_the: true, thay_luc: t(2) },
    { id: 12, web_url: 'https://chuoi.test/b', co_sdt_the: true, thay_luc: t(3) },
    { id: 13, web_url: 'https://chuoi.test/c', co_sdt_the: true, thay_luc: t(3) }
  ], NEN_TANG);
  assert.deepEqual(xep.map((x) => x.id), [11, 12, 13, 10]);
});

test('P-77: thẻ chỉ cho ra MỘT cờ true/false — không giữ chuỗi số; lỗi ghi nhật ký bị che chuỗi giống số', () => {
  assert.equal(coSdtTheTuThe('0900 000 007'), true);
  assert.equal(coSdtTheTuThe(null), false);
  assert.equal(coSdtTheTuThe(''), false);
  assert.equal(typeof coSdtTheTuThe('+84900000007'), 'boolean');
  for (const so of ['0900000007', '0900 000 007', '+84900000007', '(028) 3822 1234']) assert.doesNotMatch(cheSoTrongLoi(`lỗi khi lưu thẻ có số ${so} giữa chừng`), /\d{4}/);
});

test('AC-281: đếm doanh nghiệp đạt mục tiêu theo số thật lượt 1 — 127 doanh nghiệp đã chấm, ngưỡng 25 / 20 / 50 / 30; doanh nghiệp không có điểm không được đếm', () => {
  // điểm lần chấm MỚI NHẤT (doanh nghiệp có hai lần chấm chỉ góp một số: lần mới 25,0)
  const diem = [32.5, ...Array(6).fill(25), ...Array(102).fill(20), 17.5, ...Array(3).fill(12.5), ...Array(14).fill(5)];
  assert.equal(diem.length, 127);
  const khongDiem = Array(38).fill(null); // 37 Không nhận + 1 Chưa đủ dữ liệu
  const tat = [...diem, ...khongDiem];
  assert.deepEqual([25, 20, 50, 30].map((n) => demDat(tat, n)), [7, 109, 0, 1]);
  assert.equal(duMucTieu(demDat(tat, 25), 20), false);
  assert.equal(duMucTieu(demDat(tat, 25), 7), true);
});

test('AC-286: mục tiêu đọc từ config (không viết cứng): mặc định theo config, để trống = không mục tiêu, cờ của chủ thắng; ngưỡng 26 bị từ chối', () => {
  const goc = napScout();
  const cfg = (m) => ({ ...goc, muc_tieu_ket_qua: m });
  assert.deepEqual(mucTieuMacDinh(cfg({ so_doanh_nghiep: 20, diem_scout_tu: 25 })), { so: 20, diem: 25 });
  assert.equal(mucTieuMacDinh(cfg({ so_doanh_nghiep: null, diem_scout_tu: 25 })), null);
  assert.deepEqual(chuanMucTieu({ so: '3', diem: '27,5' }, goc), { so: 3, diem: 27.5 });
  assert.deepEqual(chuanMucTieu({ so: 3 }, cfg({ so_doanh_nghiep: null, diem_scout_tu: 30 })), { so: 3, diem: 30 });
  for (const xau of [{ so: 0 }, { so: 1.5 }, { so: 'a' }, { so: 3, diem: 26 }, { so: 3, diem: 101 }, { so: 3, diem: -2.5 }]) assert.throws(() => chuanMucTieu(xau, goc), /TỪ CHỐI/);
  assert.throws(() => kiemScout(structuredClone(cfg({ so_doanh_nghiep: 20, diem_scout_tu: 26 }))), /bội của 2,5/);
  assert.throws(() => kiemScout(structuredClone(cfg({ so_doanh_nghiep: 0, diem_scout_tu: 25 }))), /so_doanh_nghiep/);
  assert.equal(docSoThap('27,5'), 27.5);
  assert.doesNotThrow(() => kiemScout(structuredClone(goc)));
  assert.equal(goc.muc_tieu_ket_qua.so_doanh_nghiep, null, 'mặc định an toàn: chưa có mục tiêu cho tới khi chủ đặt (C12 a)');
});

test('R116: cờ dòng lệnh của mục tiêu — hai kiểu cùng lúc, điểm lẻ không số, thiếu giá trị đều bị từ chối; không cờ = để config quyết', () => {
  const ten = { so: 'muc_tieu_so', diem: 'muc_tieu_diem', khong: 'khong_muc_tieu' };
  assert.equal(mucTieuTuCo({}, ten), undefined);
  assert.equal(mucTieuTuCo({ khong_muc_tieu: true }, ten), null);
  assert.deepEqual(mucTieuTuCo({ muc_tieu_so: '5', muc_tieu_diem: '27,5' }, ten), { so: '5', diem: 27.5 });
  assert.throws(() => mucTieuTuCo({ khong_muc_tieu: true, muc_tieu_so: '5' }, ten), /không đi cùng/);
  assert.throws(() => mucTieuTuCo({ muc_tieu_diem: '25' }, ten), /chỉ đi cùng/);
  assert.throws(() => mucTieuTuCo({ muc_tieu_so: true }, ten), /cần một số nguyên dương/);
});

test('R117: chờ của vòng chạy nền — tới đầu khung giờ kế; chạm trần ngày thì tới khung giờ NGÀY HÔM SAU (giờ VN)', () => {
  const khung = { tu: '08:00', den: '21:00' };
  const vn = (s) => new Date(`${s}+07:00`);
  assert.equal(msDenKhungGioKe(khung, vn('2026-12-15T21:00:00')), 11 * 3600_000);
  assert.equal(msDenKhungGioKe(khung, vn('2026-12-15T05:00:00')), 3 * 3600_000);
  assert.equal(msDenNgayKe(khung, vn('2026-12-15T05:00:00')), 27 * 3600_000);
  assert.equal(msDenNgayKe(khung, vn('2026-12-15T15:30:00')), 16.5 * 3600_000);
});

test('AC-295 (phần thuần): ước lượng tới khi quét xong = 15 + 77 × (186 ÷ 4) = 3.595,5 chi tiết ÷ 400 = 9,0 ngày; chưa quét ô nào thì "chưa đủ dữ liệu", không ghi 0', () => {
  const co = { oDaQuet: 4, oCho: 77, coSoMoiTong: 186, coSoChuaMo: 15, tranChiTietNgay: 400, tranTruyVanGio: 30, soGioKhung: 13, mucTieu: null, soDat: 7, chiTietDaMo: 171 };
  assert.deepEqual(uocLuong(co).tiDayDu, { chiTietCon: 3595.5, ngay: 9 }); // chữ in kiểu Việt ("3595,5") đi qua so1 ở dongTinhTrangQuet
  assert.equal(uocLuong({ ...co, oDaQuet: 0 }).tiDayDu, null);
  assert.equal(uocLuong(co).tiMucTieu, null, 'không mục tiêu → không có ước lượng mục tiêu');
  assert.equal(uocLuong({ ...co, mucTieu: { so: 20, diem: 25 }, soDat: 0 }).tiMucTieu, null, 'chưa ai đạt → chưa đủ dữ liệu, không vô hạn');
  assert.equal(uocLuong({ ...co, mucTieu: { so: 20, diem: 25 } }).tiMucTieu.ngay, 13 / (7 / 171) / 400 > 0 ? Math.round((13 / (7 / 171) / 400) * 10) / 10 : 0);
});

test('R119: khối tình trạng quét — lượt chưa chạy ghi "chưa chạy" / "chưa có" / "chưa đủ dữ liệu để ước lượng"; dòng từ khoá chưa quét ghi "chưa quét"; không ghi 0 thay cho "chưa có"', () => {
  const t = {
    o: { tong: 65, daQuet: 0, goc: 65, con: 0, boQuaLoiSuat: 0, loi: 0, cho: 65, phanTram: 0, coSoMoiTong: 0 },
    lanChay: { tong: 0, tim: 0, soi: 0, khongKetThuc: 0, thucTePhut: null }, tocDo: null, tran: { chiTiet: [0, 400], truyVan: [0, 30] }, nguong: 25, mucTieu: null, daCham: 0, soDat: 0,
    tuKhoa: [{ tuKhoa: 'nhà hàng', daQuet: 0, ketQua: 0, trongKhu: 0, moi: 0, boQuaLoiSuat: 0, chuaQuet: true, doanhNghiep: null }], chuaGhiTuKhoa: null, phanKhuc: [],
    uocLuong: { tiDayDu: null, tiMucTieu: null }, lyDoGanNhat: { tim: 'chưa chạy', soi: 'chưa chạy' }, phanBo: { oChuaQuet: 65, oCho: 65, oLoi: 0, coSoChuaMo: { A: 0, B: 0, C: 0 } }
  };
  const chu = dongTinhTrangQuet(t).join('\n');
  assert.match(chu, /0 trên 65 ô/);
  assert.match(chu, /Lần chạy: chưa chạy/);
  assert.match(chu, /Tốc độ mở chi tiết: chưa có/);
  assert.match(chu, /Từ khoá "nhà hàng": chưa quét/);
  assert.match(chu, /chưa đủ dữ liệu để ước lượng/);
  assert.match(chu, /không đặt mục tiêu kết quả/);
  assert.doesNotMatch(chu, /https?:|@|\+84/);
});

test('R119: phan_phu của lô đẩy nhận khoá tinhTrangQuet (bộ kiểm lô giữ nguyên mọi khoá lạ khác bị từ chối)', () => {
  const diemScout = napDiemScout();
  const lo = structuredClone(dungLoMau());
  lo.luot.phan_phu.tinhTrangQuet = { o: { tong: 81, daQuet: 4 }, tuKhoa: [{ tuKhoa: 'nhà hàng', moi: 72 }] };
  assert.deepEqual(kiemLo(lo, { diemScout }), []);
  lo.luot.phan_phu.tenDoanhNghiep = 'x';
  assert.match(kiemLo(lo, { diemScout }).join('|'), /phan_phu: khoá lạ/);
});

test('R117 / P-79: tiến trình `chay nen` KHÔNG nạp biến SCOUT_TRANG_* — danh sách lệnh nạp env của scout.mjs vẫn chỉ là day-trang, xoa-lien-he, don; điểm móc tự đẩy mặc định không làm gì', () => {
  const nguon = readFileSync(new URL('../../src/cli/scout.mjs', import.meta.url), 'utf8');
  assert.match(nguon, /trang: \['day-trang', 'xoa-lien-he', 'don'\]\.includes\(lenh\)/);
  const nen = readFileSync(new URL('../../src/soi/chay-nen.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(nen.replace(/\/\/.*$/gm, ''), /SCOUT_TRANG|day-trang|dayTrang|lenh-day-trang/);
  assert.match(nen, /moi\.tuDay \?\? \(async \(\) => \{\}\)/);
});

test('R117 / R114 / P-73: kiemScout kiểm khuôn khối chay_nen, muc_tieu_ket_qua và khoá tuỳ chọn maps.tran_truy_van_moi_ngay (không có khoá = không áp)', () => {
  const goc = napScout();
  const sua = (f) => { const c = structuredClone(goc); f(c); return c; };
  assert.doesNotThrow(() => kiemScout(sua((c) => { c.maps.tran_truy_van_moi_ngay = 500; })));
  assert.equal(goc.maps.tran_truy_van_moi_ngay, undefined, 'config thật chưa đặt trần theo ngày (chủ chưa duyệt)');
  for (const x of [0, -1, 1.5, '500']) assert.throws(() => kiemScout(sua((c) => { c.maps.tran_truy_van_moi_ngay = x; })), /tran_truy_van_moi_ngay/);
  assert.equal(goc.chay_nen.lat_loi_lien_tiep_toi_da, 3); assert.equal(goc.chay_nen.buoc_cho_toi_da_giay, 300);
  assert.equal(goc.chay_nen.so_lat_loi_lien_tiep, undefined, 'tên cũ đã đổi theo spec');
  for (const x of [0, 1.5, 'a', undefined]) assert.throws(() => kiemScout(sua((c) => { c.chay_nen.lat_loi_lien_tiep_toi_da = x; })), /chay_nen/);
  for (const x of [0, -5, 'a', undefined]) assert.throws(() => kiemScout(sua((c) => { c.chay_nen.buoc_cho_toi_da_giay = x; })), /chay_nen/);
  assert.throws(() => kiemScout(sua((c) => { delete c.chay_nen; })), /chay_nen/);
  for (const x of [26, 101, -2.5, 'a']) assert.throws(() => kiemScout(sua((c) => { c.muc_tieu_ket_qua.diem_scout_tu = x; })), /muc_tieu_ket_qua/);
  for (const x of [0, 1.5, 'a']) assert.throws(() => kiemScout(sua((c) => { c.muc_tieu_ket_qua.so_doanh_nghiep = x; })), /muc_tieu_ket_qua/);
  assert.equal(goc.maps.nghi_truy_van_gom_chi_tiet, false, 'P-73: config thật không bật nghỉ gộp chi tiết');
});

test('R116: số thập phân của mục tiêu in kiểu Việt ("27,5", không "27.5") ở chữ chủ đọc', async () => {
  const { soVn } = await import('../../src/chung/muc-tieu.mjs');
  assert.equal(soVn(27.5), '27,5'); assert.equal(soVn(25), '25');
  const t = { o: { tong: 1, daQuet: 0, goc: 1, con: 0, boQuaLoiSuat: 0, loi: 0, cho: 1, phanTram: 0, coSoMoiTong: 0 }, lanChay: { tong: 0 }, tran: { chiTiet: [0, 400], truyVan: [0, 30] }, nguong: 27.5, mucTieu: { so: 3, diem: 27.5 }, daCham: 1, soDat: 1,
    tuKhoa: [], chuaGhiTuKhoa: null, phanKhuc: [], uocLuong: { tiDayDu: null, tiMucTieu: null }, lyDoGanNhat: { tim: 'a', soi: 'b' }, phanBo: { oChuaQuet: 1, oCho: 1, oLoi: 0, coSoChuaMo: { A: 0, B: 0, C: 0 } } };
  const chu = dongTinhTrangQuet(t).join('\n');
  assert.match(chu, /từ 27,5 điểm/); assert.doesNotMatch(chu, /27\.5/);
});

test('R119: ô lỗi / ô bỏ qua vì hết lợi suất chỉ in khi số > 0; lượt Chốt sớm không nói "để quét xong mọi ô"', () => {
  const co = (o, chotSom = false) => dongTinhTrangQuet({ chotSom, o: { tong: 9, daQuet: 4, goc: 9, con: 0, boQuaLoiSuat: 0, loi: 0, cho: 5, phanTram: 44.4, coSoMoiTong: 40, ...o }, lanChay: { tong: 0 }, tran: { chiTiet: [0, 400], truyVan: [0, 30] }, nguong: 25, mucTieu: null, daCham: 0, soDat: 0,
    tuKhoa: [], chuaGhiTuKhoa: null, phanKhuc: [], uocLuong: { tiDayDu: { ngay: 1, chiTietCon: 10 }, tiMucTieu: null }, lyDoGanNhat: { tim: 'a', soi: 'b' }, phanBo: { oChuaQuet: 5, oCho: 5, oLoi: 0, coSoChuaMo: { A: 0, B: 0, C: 0 } } }).join('\n');
  assert.doesNotMatch(co({}), /ô lỗi|lợi suất/);
  assert.match(co({ loi: 2 }), /ô lỗi: 2/); assert.match(co({ boQuaLoiSuat: 3 }), /ô bỏ qua vì hết lợi suất: 3/);
  assert.doesNotMatch(co({}, true), /để quét xong mọi ô/); assert.match(co({}), /để quét xong mọi ô/);
});
