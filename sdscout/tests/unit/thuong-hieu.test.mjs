// T-093 — hàm thuần thông tin thương hiệu (37 R106…R111, AC-256…AC-261). Không mạng, không DB. Mọi tên, màu, địa chỉ đều giả.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chuThuongHieu, chuanMau, laMauXam, urlSach, tinhThuongHieu, thuongHieuCuaDoanhNghiep, dongCaVang, cungTrang, CAC_THU } from '../../src/soi/thuong-hieu.mjs';
import { napScout } from '../../src/chung/cau-hinh.mjs';

const cfg = napScout().thuong_hieu;
const NGAY = '2026-12-14';
const WEB = 'https://mau-bay.example/';
const ctx = { web: WEB, trangUrl: `${WEB}?utm=x#top`, ngayXem: NGAY, cfg };
const theo = (ds) => Object.fromEntries(ds.map((d) => [d.thu, d]));

test('AC-256: web tự khai đủ → sáu thứ đều có giá trị, thấy trực tiếp, kèm nguồn + link + ngày xem', () => {
  const tho = {
    siteName: 'Mẫu Bảy Restaurant', themeColor: '#C8102E', bienMau: { '--primary': '#c8102e', '--brand': 'rgb(255, 209, 0)' },
    jsonLd: [{ loai: 'Organization', name: 'Mẫu Bảy', logo: '/logo.png' }], moTa: 'a'.repeat(120), tieuDe: 'x', bieuTuong: []
  };
  const r = theo(tinhThuongHieu(tho, ctx));
  assert.deepEqual(Object.keys(r), CAC_THU);
  assert.equal(r.mau_chu_dao.gia_tri, '#C8102E');
  assert.equal(r.mau_phu.gia_tri, '#FFD100');
  assert.equal(r.logo.gia_tri, 'https://mau-bay.example/logo.png');
  assert.equal(CAC_THU.filter((t) => r[t].gia_tri).length, 6);
  assert.equal(CAC_THU.filter((t) => r[t].muc_chung_cu === 'thấy trực tiếp').length, 6);
  assert.equal(CAC_THU.filter((t) => !r[t].link || !r[t].ngay_xem).length, 0);
  assert.equal(r.ten_hien_thi.link, 'https://mau-bay.example/', 'link nguồn đã bỏ tham số + phần sau dấu thăng');
});

test('AC-257: không tự khai → lấy nguồn sau, suy luận; màu phụ + mô tả "không rõ"', () => {
  const tho = { logoDau: { src: 'https://mau-chin.example/img/l.png', alt: 'Quán Mẫu Chín' }, nenDau: 'rgb(10, 127, 63)', tieuDe: 'Quán Mẫu Chín | Trang chủ', jsonLd: [], bieuTuong: [] };
  const r = theo(tinhThuongHieu(tho, { ...ctx, web: 'https://mau-chin.example/', trangUrl: 'https://mau-chin.example/' }));
  assert.equal(r.ten_hien_thi.gia_tri, 'Quán Mẫu Chín');
  assert.equal(r.ten_hien_thi.nguon_so, 2);
  assert.equal(r.mau_chu_dao.gia_tri, '#0A7F3F');
  assert.equal(r.logo.gia_tri, 'https://mau-chin.example/img/l.png');
  assert.equal(CAC_THU.filter((t) => r[t].muc_chung_cu === 'suy luận').length, 3);
  assert.equal(r.mau_phu.ca_vang, 'không rõ');
  assert.equal(r.mo_ta_ngan.ca_vang, 'không rõ');
});

test('AC-257: tên lấy từ tiêu đề khi không còn nguồn nào, bỏ phần sau dấu ngăn', () => {
  const r = theo(tinhThuongHieu({ tieuDe: 'Tiệm Mẫu – Đặt bàn', jsonLd: [], bieuTuong: [] }, ctx));
  assert.deepEqual([r.ten_hien_thi.gia_tri, r.ten_hien_thi.nguon_so, r.ten_hien_thi.muc_chung_cu], ['Tiệm Mẫu', 3, 'suy luận']);
});

test('AC-258: ba ca vắng không gộp; không có màu / logo do máy tự đặt', () => {
  const P = theo(thuongHieuCuaDoanhNghiep({ coWebRieng: false, truyCap: 'duoc', cfg }));
  const R = theo(thuongHieuCuaDoanhNghiep({ coWebRieng: true, truyCap: 'duoc', tho: { tieuDe: '', jsonLd: [], bieuTuong: [], nenDau: 'rgb(255, 255, 255)', themeColor: '#000', bienMau: { '--primary': '#808080' } }, web: WEB, trangUrl: WEB, ngayXem: NGAY, cfg }));
  const S = theo(thuongHieuCuaDoanhNghiep({ coWebRieng: true, truyCap: 'khong', web: WEB, ngayXem: NGAY, cfg }));
  const T = theo(thuongHieuCuaDoanhNghiep({ coWebRieng: true, truyCap: 'chua_soi', web: WEB, ngayXem: NGAY, cfg }));
  assert.ok(CAC_THU.every((t) => P[t].ca_vang === 'không có web' && P[t].gia_tri === null), 'P và Q: cả sáu "không có web"');
  assert.equal(R.mau_chu_dao.ca_vang, 'không rõ'); assert.equal(R.logo.ca_vang, 'không rõ'); assert.equal(R.mau_phu.ca_vang, 'không rõ');
  assert.equal(R.dia_chi_web.gia_tri, 'https://mau-bay.example/');
  for (const x of [S, T]) {
    assert.ok(CAC_THU.filter((t) => t !== 'dia_chi_web').every((t) => x[t].ca_vang === 'chưa thu'));
    assert.equal(x.dia_chi_web.gia_tri, 'https://mau-bay.example/');
  }
  assert.equal(theo(tinhThuongHieu(null, ctx)).logo.ca_vang, 'chưa thu', 'đọc DOM hỏng → chưa thu, không phải không rõ');
});

test('AC-260: tất định — cùng đầu vào hai lần cho cùng kết quả; nguồn đứng trước thắng, không trộn', () => {
  const tho = { themeColor: 'red; background:url(x)', bienMau: { '--brand': '#0A7F3F', '--primary': '#112233' }, nenDau: '#445566', jsonLd: [], bieuTuong: [], tieuDe: 'A' };
  assert.deepEqual(tinhThuongHieu(tho, ctx), tinhThuongHieu(structuredClone(tho), ctx));
  const r = theo(tinhThuongHieu(tho, ctx));
  assert.equal(r.mau_chu_dao.gia_tri, '#112233', 'theo thứ tự mau_bien_ten của cấu hình');
  assert.equal(r.mau_phu.gia_tri, '#0A7F3F');
});

test('AC-261: chữ và màu từ web là dữ liệu — che SĐT, bỏ màu sai khuôn, bỏ logo javascript:, cắt mô tả 200', () => {
  const tho = {
    siteName: 'Mẫu Mười — gọi 0900000005', themeColor: 'red; background:url(x)', moTa: 'b'.repeat(500),
    jsonLd: [{ loai: 'Organization', name: null, logo: 'javascript:alert(1)' }], logoDau: { src: 'https://mau-muoi.example/l.png', alt: 'x' }, bieuTuong: [], tieuDe: ''
  };
  const r = theo(tinhThuongHieu(tho, { ...ctx, web: 'https://mau-muoi.example/', trangUrl: 'https://mau-muoi.example/' }));
  assert.doesNotMatch(r.ten_hien_thi.gia_tri, /0900000005/);
  assert.match(r.ten_hien_thi.gia_tri, /\[SĐT\]/);
  assert.equal(r.mau_chu_dao.ca_vang, 'không rõ');
  assert.equal(r.logo.gia_tri, 'https://mau-muoi.example/l.png', 'logo javascript: bị bỏ, đi nguồn sau');
  assert.equal([...r.mo_ta_ngan.gia_tri].length, 200);
  for (const d of Object.values(r).filter((x) => x.gia_tri)) assert.doesNotMatch(d.gia_tri, /[\u0000-\u001F\u202A-\u202E\u2066-\u2069]/);
});

test('chuThuongHieu: bỏ ký tự điều khiển và đảo chiều, che email, che TRƯỚC khi cắt', () => {
  assert.equal(chuThuongHieu('Tiệm\u202E Mẫu\u0007\nHai'), 'Tiệm Mẫu Hai');
  assert.equal(chuThuongHieu('lien.he@mau.example'), '[EMAIL]');
  const s = `${'a'.repeat(195)} 0900000005`;
  assert.doesNotMatch(chuThuongHieu(s, 200), /0900|90000/, 'số nằm vắt qua trần không để lọt nửa số');
  assert.equal(chuThuongHieu(42), '');
});

test('chuanMau / laMauXam / urlSach', () => {
  assert.equal(chuanMau('#abc'), '#AABBCC');
  assert.equal(chuanMau('rgb(1 2 3)'), '#010203');
  assert.equal(chuanMau('rgba(1, 2, 3, 1)'), '#010203');
  for (const x of ['rgba(1, 2, 3, 0.5)', 'rgba(0, 0, 0, 0)', 'rgb(300, 0, 0)', '#12345678', 'red', '', null, 'url(x)']) assert.equal(chuanMau(x), null, String(x));
  assert.ok(laMauXam('#FFFFFF') && laMauXam('#000000') && laMauXam('#808080') && laMauXam('#101820'));
  assert.ok(!laMauXam('#C8102E'));
  assert.equal(urlSach('/a.png?x=1#y', 'https://mau.example/p/'), 'https://mau.example/a.png');
  for (const x of ['javascript:alert(1)', 'data:image/png;base64,AA', 'ftp://mau.example/a', 'https://u:p@mau.example/a', `https://mau.example/${'a'.repeat(600)}`, '']) assert.equal(urlSach(x, 'https://mau.example/'), null);
});

test('35 P-66b: web trùng liên hệ mạng xã hội; cungTrang bỏ www, tham số, dấu gạch cuối', () => {
  assert.ok(cungTrang('https://www.facebook.com/quan.mau/', 'facebook.com/quan.mau?ref=1'));
  assert.ok(!cungTrang('https://facebook.com/a', 'https://facebook.com/b'));
  assert.equal(dongCaVang('không có web').length, 6);
});

test('kỷ luật mã: thuong-hieu.mjs không có ký tự ẩn, không IO', () => {
  const m = readFileSync(new URL('../../src/soi/thuong-hieu.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(m, /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/);
  assert.doesNotMatch(m, /\bfetch\(|node:fs|node:http|process\.env|Date\.now|new Date/);
});
