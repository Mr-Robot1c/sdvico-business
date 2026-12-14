// T-027: cổng lọc + nhóm khách (spec 32 §6.1, AC-103…AC-149, AC-155, AC-156). Số liên hệ trong test đều là số/địa chỉ GIẢ.
import test from 'node:test';
import assert from 'node:assert/strict';
import { napDiemScout } from '../../src/chung/cau-hinh.mjs';
import { xetCongLoc, xepNhomKhach, kenhCapDoanhNghiep, nguonLaCongKhai, chiNguoiGoi } from '../../src/soi/cong-loc.mjs';
import { chamT2, chamT8 } from '../../src/soi/diem-scout.mjs';
import { truThang, trongCuaSoThang, congNgay } from '../../src/soi/ngay.mjs';

const cfg = napDiemScout();
const NGAY = '2026-12-11';
const emailCongTy = { loai: 'email', giaTri: 'lienhe@vat-tu-mau.test', loaiLienHe: 'co_so', nguonCongKhai: true };
const hotline = { loai: 'sdt', giaTri: '+842800000001', loaiLienHe: 'co_so', nguonCongKhai: true };
const mapsMo = { doc: true, trangThaiDong: null, link: 'https://www.google.com/maps/place/mau', ngayXem: NGAY };
const hoatDong = (ngay = '2026-10-01') => [{ ngay, link: 'https://vat-tu-mau.test/tin', ngayXem: NGAY, muc: 'thấy trực tiếp' }];
const goc = { ngayXet: NGAY, nhomNganh: 'pho_bien', maps: mapsMo, dauHieuHoatDong: hoatDong(), lienHe: [emailCongTy, hotline], webDocXong: true };

test('ngày: lùi tháng lịch, cửa sổ tính tới ngày xét', () => {
  assert.equal(truThang('2026-12-11', 6), '2026-06-11');
  assert.equal(truThang('2026-08-31', 6), '2026-02-28');
  assert.equal(truThang('2026-03-05', 12), '2025-03-05');
  assert.equal(congNgay('2026-12-31', 1), '2027-01-01');
  assert.equal(trongCuaSoThang('2025-12-11', NGAY, 12), false, 'đúng 12 tháng: ra ngoài cửa sổ');
  assert.equal(trongCuaSoThang('2025-12-12', NGAY, 12), true);
  assert.equal(trongCuaSoThang('2026-12-12', NGAY, 12), false, 'tương lai không tính');
});

test('AC-103: chưa đọc được gì về hoạt động → Chưa đủ dữ liệu (thiếu N1), không loại, không điểm', () => {
  const r = xetCongLoc({ ...goc, maps: { doc: false }, dauHieuHoatDong: [] }, cfg);
  assert.equal(r.trang_thai, 'Chưa đủ dữ liệu');
  assert.deepEqual(r.dieu_kien_thieu, ['N1']);
  assert.equal(r.ly_do_loai, null);
  assert.equal(r.nhom_khach, null);
  assert.equal(r.diem_scout, undefined, 'cổng lọc không chấm điểm');
});

test('AC-106: đã chào dưới 6 tháng → L4; quá 6 tháng → Đã nhận', () => {
  const x = xetCongLoc({ ...goc, daChaoLuc: '2026-06-20' }, cfg);
  const y = xetCongLoc({ ...goc, daChaoLuc: '2026-05-30' }, cfg);
  assert.equal(x.trang_thai, 'Đã loại');
  assert.equal(x.ly_do_loai, 'L4');
  assert.equal(y.trang_thai, 'Đã nhận');
  assert.equal(xetCongLoc({ ...goc, daChaoLuc: '2026-06-11' }, cfg).trang_thai, 'Đã nhận', 'đúng 6 tháng: không còn "dưới 6 tháng"');
});

test('AC-107 (mức hàm thuần): cờ không liên hệ của BẤT KỲ cơ sở nào, hoặc có trong sổ → L4', () => {
  assert.equal(xetCongLoc({ ...goc, coCoSoKhongLienHe: true }, cfg).ly_do_loai, 'L4');
  assert.equal(xetCongLoc({ ...goc, trongSoKhongLienHe: true }, cfg).ly_do_loai, 'L4');
});

test('AC-108: hệ thống tổng thể chỉ loại khi đủ cả hai vế (than phiền = 0 thật, không phải không rõ)', () => {
  const p = xetCongLoc({ ...goc, phanMemTongThe: true, soThanPhien12t: 0 }, cfg);
  const q = xetCongLoc({ ...goc, phanMemTongThe: true, soThanPhien12t: null }, cfg);
  const r = xetCongLoc({ ...goc, phanMemTongThe: true, soThanPhien12t: 2 }, cfg);
  assert.equal(p.ly_do_loai, 'L5');
  assert.equal(q.ly_do_loai, null);
  assert.equal(q.trang_thai, 'Đã nhận');
  assert.equal(r.ly_do_loai, null);
});

test('AC-109: nhóm Lớn bị bỏ rơi cần > 300 nhân sự + phần mềm hãng lớn + đủ 2 dấu hiệu', () => {
  const m = xetCongLoc({ ...goc, soNhanSu: 350, coPhanMemHangLon: true, dauHieuH: ['H1', 'H3'] }, cfg);
  const n = xetCongLoc({ ...goc, soNhanSu: 350, coPhanMemHangLon: true, dauHieuH: ['H3'] }, cfg);
  assert.equal(m.nhom_khach, 'Lớn bị bỏ rơi');
  assert.equal(m.trang_thai, 'Đã nhận');
  assert.equal(n.nhom_khach, null);
  assert.equal(n.trang_thai, 'Không nhận');
  assert.deepEqual(n.dieu_kien_khong_dat, ['N3']);
  assert.equal(xetCongLoc({ ...goc, soNhanSu: 350, coPhanMemHangLon: false, dauHieuH: ['H1', 'H3'] }, cfg).trang_thai, 'Không nhận', 'thiếu vế hãng lớn');
  assert.equal(xetCongLoc({ ...goc, soNhanSu: 300 }, cfg).nhom_khach, 'Nhỏ', 'đúng 300 vẫn là Nhỏ');
});

test('AC-144: đủ cả ba điều kiện nhận → Đã nhận, nhóm Nhỏ', () => {
  const r = xetCongLoc({ ...goc, soNhanSu: 40 }, cfg);
  assert.equal(r.trang_thai, 'Đã nhận');
  assert.equal(r.nhom_khach, 'Nhỏ');
  assert.deepEqual(r.dieu_kien_thieu, []);
  assert.equal(r.ly_do_loai, null);
});

test('AC-146: 6 nhân sự, một điểm kinh doanh vẫn được nhận; T2 = 0', () => {
  const r = xetCongLoc({ ...goc, soNhanSu: 6, lienHe: [emailCongTy] }, cfg);
  assert.equal(r.trang_thai, 'Đã nhận');
  assert.equal(r.nhom_khach, 'Nhỏ');
  assert.equal(r.ly_do_loai, null);
  assert.equal(chamT2({ soNhanSu: 6, soDiemKinhDoanh: 1 }, cfg).diem, 0);
});

test('AC-147: không rõ số nhân sự không chặn cổng; ghi chú, không thành 0', () => {
  const r = xetCongLoc({ ...goc, soNhanSu: null, lienHe: [emailCongTy] }, cfg);
  assert.equal(r.trang_thai, 'Đã nhận');
  assert.equal(r.nhom_khach, 'Nhỏ');
  assert.ok(r.ghi_chu.includes('nhân sự không rõ'));
  assert.deepEqual(r.dieu_kien_thieu, []);
  assert.equal(chamT2({ soNhanSu: null, soDiemKinhDoanh: 1 }, cfg).diem, 0);
});

test('AC-148: mới mở / không rõ năm thành lập vẫn được nhận (năm thành lập không phải đầu vào của cổng)', () => {
  const dn1 = xetCongLoc({ ...goc, soNhanSu: 6, lienHe: [emailCongTy], namThanhLap: '2026-09-01' }, cfg);
  const dn2 = xetCongLoc({ ...goc, soNhanSu: 6, lienHe: [emailCongTy] }, cfg);
  assert.equal(dn1.trang_thai, 'Đã nhận');
  assert.equal(dn2.trang_thai, 'Đã nhận');
  assert.deepEqual(dn2.dieu_kien_thieu, []);
});

test('AC-149: hồ sơ Maps đang mở = dấu hiệu hoạt động mức suy luận, kèm link + ngày xem', () => {
  const r = xetCongLoc({ ...goc, dauHieuHoatDong: [], lienHe: [emailCongTy] }, cfg);
  assert.equal(r.trang_thai, 'Đã nhận');
  assert.equal(r.n1.muc_chung_cu, 'suy luận');
  assert.ok(r.n1.link);
  assert.equal(r.n1.ngay_xem, NGAY);
  const truc = xetCongLoc(goc, cfg);
  assert.equal(truc.n1.muc_chung_cu, 'thấy trực tiếp');
  assert.equal(truc.n1.ngay_dau_hieu, '2026-10-01');
});

test('AC-155: số di động trên hồ sơ Maps là MỘT kênh (hotline), chỉ người gọi; không thuộc L3; T8 = 5', () => {
  const diDong = { loai: 'sdt', giaTri: '+84900000003', loaiLienHe: 'co_the_ca_nhan', nguonCongKhai: nguonLaCongKhai([{ nguon: 'maps', url: 'https://www.google.com/maps/place/mau' }], null) };
  const r = xetCongLoc({ ...goc, lienHe: [diDong] }, cfg);
  assert.equal(r.so_kenh_cap_doanh_nghiep, 1);
  assert.equal(chiNguoiGoi('sdt', '+84900000003'), true);
  assert.equal(chiNguoiGoi('sdt', '+842800000001'), false);
  assert.equal(r.ly_do_loai, null);
  assert.equal(r.trang_thai, 'Đã nhận');
  assert.equal(chamT8(kenhCapDoanhNghiep([diDong]), cfg).diem, 5);
});

test('AC-156: chỉ có liên hệ cá nhân (thư miễn phí; số di động không có nguồn công khai) → L3, 0 kênh', () => {
  const x = xetCongLoc({ ...goc, lienHe: [{ loai: 'email', giaTri: 'sdscout-mau-kiem-thu@gmail.com', loaiLienHe: 'co_the_ca_nhan', nguonCongKhai: true }] }, cfg);
  const y = xetCongLoc({ ...goc, lienHe: [{ loai: 'sdt', giaTri: '+84900000002', loaiLienHe: 'co_the_ca_nhan', nguonCongKhai: false }] }, cfg);
  assert.equal(x.ly_do_loai, 'L3');
  assert.equal(y.ly_do_loai, 'L3');
  assert.equal(x.so_kenh_cap_doanh_nghiep, 0);
  assert.equal(y.so_kenh_cap_doanh_nghiep, 0);
});

test('nguồn công khai của số di động: hồ sơ Maps, trang chủ, trang liên hệ của CHÍNH web; không phải tên miền khác hay trang con khác', () => {
  const web = 'https://www.vat-tu-mau.test/';
  const lh = ['liên hệ', 'lien he', 'lien-he', 'contact'];
  assert.equal(nguonLaCongKhai([{ nguon: 'web', url: 'https://vat-tu-mau.test/' }], web, lh), true);
  assert.equal(nguonLaCongKhai([{ nguon: 'web', url: 'https://vat-tu-mau.test/lien-he' }], web, lh), true);
  assert.equal(nguonLaCongKhai([{ nguon: 'web', url: 'https://vat-tu-mau.test/tuyen-dung' }], web, lh), false);
  assert.equal(nguonLaCongKhai([{ nguon: 'web', url: 'https://nguoi-khac.test/lien-he' }], web, lh), false);
  assert.equal(nguonLaCongKhai([{ nguon: 'web', url: 'https://vat-tu-mau.test/' }], null, lh), false, 'không có web hiện có');
});

test('AC-157: email công ty + số di động công khai → T8 = 10; hai số di động = MỘT kênh, T8 = 5', () => {
  const dd = (so) => ({ loai: 'sdt', giaTri: so, loaiLienHe: 'co_the_ca_nhan', nguonCongKhai: true });
  const dn1 = kenhCapDoanhNghiep([{ loai: 'email', giaTri: 'lienhe@vat-tu-mau.test', loaiLienHe: 'co_so' }, dd('+84900000001')]);
  const dn2 = kenhCapDoanhNghiep([dd('+84900000001'), dd('+84900000004')]);
  assert.equal(chamT8(dn1, cfg).diem, 10);
  assert.equal(dn2.size, 1);
  assert.equal(chamT8(dn2, cfg).diem, 5);
});

test('kênh: Zalo gắn số di động và Facebook không phải Trang không tính; Trang Facebook / Zalo chính thức tính "trang"', () => {
  const k = kenhCapDoanhNghiep([
    { loai: 'zalo', giaTri: 'https://zalo.me/0900000001', loaiLienHe: 'co_the_ca_nhan' },
    { loai: 'sdt', giaTri: '+84900000009', loaiLienHe: 'co_the_ca_nhan', nguonCongKhai: false }
  ]);
  assert.equal(k.size, 0);
  assert.deepEqual([...kenhCapDoanhNghiep([{ loai: 'facebook', giaTri: 'https://www.facebook.com/pages/mau/1', loaiLienHe: 'co_so' }])], ['trang']);
});

test('R48: thiếu bằng chứng không bao giờ thành Đã loại; chưa đọc xong web → Chưa đủ dữ liệu (thiếu N4); đọc xong mà không có liên hệ → Không nhận N4', () => {
  const chuaDoc = xetCongLoc({ ...goc, lienHe: [], webDocXong: false }, cfg);
  assert.equal(chuaDoc.trang_thai, 'Chưa đủ dữ liệu');
  assert.deepEqual(chuaDoc.dieu_kien_thieu, ['N4']);
  const docXong = xetCongLoc({ ...goc, lienHe: [], webDocXong: true }, cfg);
  assert.equal(docXong.trang_thai, 'Không nhận');
  assert.deepEqual(docXong.dieu_kien_khong_dat, ['N4']);
  const chiGmailChuaDocWeb = xetCongLoc({ ...goc, lienHe: [{ loai: 'email', giaTri: 'a@gmail.com', loaiLienHe: 'co_the_ca_nhan' }], webDocXong: false }, cfg);
  assert.equal(chiGmailChuaDocWeb.trang_thai, 'Chưa đủ dữ liệu', 'chưa đọc xong web thì chưa kết luận L3');
  assert.equal(xetCongLoc({ ...goc, nhomNganh: null }, cfg).trang_thai, 'Chưa đủ dữ liệu', 'ngành chưa khai nhóm (AC-191)');
  assert.deepEqual(xetCongLoc({ ...goc, nhomNganh: null }, cfg).dieu_kien_thieu, ['N3']);
});

test('L1: Maps đóng cửa vĩnh viễn / tạm đóng, cổng đăng ký giải thể → Đã loại kèm link; AC-104 mức hàm thuần', () => {
  const tam = xetCongLoc({ ...goc, maps: { ...mapsMo, trangThaiDong: 'tam' } }, cfg);
  assert.equal(tam.trang_thai, 'Đã loại');
  assert.equal(tam.ly_do_loai, 'L1');
  assert.equal(tam.ly_do_loai_link, mapsMo.link);
  assert.equal(tam.ly_do_loai_ngay_xem, NGAY);
  assert.equal(xetCongLoc({ ...goc, dangKy: { tinhTrang: 'giai_the', link: 'https://dang-ky-mau.test/x', ngayXem: NGAY } }, cfg).ly_do_loai, 'L1');
  // đã đủ nguồn, dấu hiệu mới nhất > 12 tháng; thiếu một trong hai thì không loại
  const cu = { ...goc, dauHieuHoatDong: [], maps: { doc: false }, dauHieuMoiNhat: '2025-06-01', moiNguonDaTra: true };
  assert.equal(xetCongLoc(cu, cfg).ly_do_loai, 'L1');
  assert.equal(xetCongLoc({ ...cu, moiNguonDaTra: false }, cfg).ly_do_loai, null);
});

test('thứ tự loại: L4 (cờ không liên hệ) thắng L1 khi cùng có; ly_do_loai_tat_ca liệt kê đủ', () => {
  const r = xetCongLoc({ ...goc, coCoSoKhongLienHe: true, maps: { ...mapsMo, trangThaiDong: 'vinh_vien' } }, cfg);
  assert.equal(r.ly_do_loai, 'L4');
  assert.deepEqual(r.ly_do_loai_tat_ca, ['L4', 'L1']);
});

test('nhóm Ngách: ngành ngách VÀ web thiếu >= 1 mục; web đủ 8 mục → không đạt N3; chưa đo web → thiếu N3', () => {
  assert.equal(xepNhomKhach({ nhomNganh: 'ngach', soNhanSu: 20, soMucThieu: 1 }, cfg).nhom, 'Ngách');
  assert.equal(xepNhomKhach({ nhomNganh: 'ngach', soNhanSu: 20, soMucThieu: 0 }, cfg).khongDat, true);
  assert.equal(xepNhomKhach({ nhomNganh: 'ngach', soNhanSu: 20, soMucThieu: null }, cfg).thieu, true);
  assert.equal(xepNhomKhach({ nhomNganh: null }, cfg).thieu, true);
});
