// T-020: cấu hình của bộ scout F-002 (ngành F&B, điểm scout, danh sách nền tảng, khớp loại hình "bắt đầu bằng").
import test from 'node:test';
import assert from 'node:assert/strict';
import { napNganh, napScout, napDiemScout, kiemNganh, kiemDiemScout, dieuThieuDeMoLuotScout } from '../../src/chung/cau-hinh.mjs';
import { loaiHinhTrongNganh } from '../../src/tim/doc-maps.mjs';
import { laLinkMangXaHoi } from '../../src/tim/lien-he-web.mjs';

const fnb = napNganh('fnb');

test('T-020: ngành F&B có 4 phân khúc, từ khoá cấp ngành = hợp từ khoá phân khúc, nhóm/mẫu ngành để null chờ chủ', () => {
  assert.equal(fnb.phan_khuc.length, 4);
  assert.deepEqual(fnb.phan_khuc.map((p) => p.ma), ['nha-hang', 'ca-phe-tra-sua', 'tiem-banh', 'tiec-cuoi-suat-an']);
  assert.equal(fnb.nhom_nganh, null);
  assert.equal(fnb.mau_nganh, null);
  assert.ok(fnb.dau_hieu_so_hoa.every((d) => d.loai === null && d.hang_lon === null), 'phân loại phần mềm chờ chủ');
  assert.ok(fnb.w6_tu_khoa.length && fnb.w7_tu_khoa.length && fnb.tu_bo_khi_so_ten.length && fnb.trang_con_theo_muc_dich.length);
  assert.equal(fnb.trang_con_theo_muc_dich[0].muc_dich, 'tuyen_dung', 'thứ tự = ưu tiên, tuyển dụng trước (ADR D4)');
  assert.equal(fnb.khach_la_ca_nhan, true);
});

test('T-020 hồi quy lượt thử: loại hình con của quán ăn khớp "bắt đầu bằng" khi ngành khai; nhãn lạ vẫn bị loại', () => {
  const ok = fnb.loai_hinh_chap_nhan;
  const bd = fnb.loai_hinh_bat_dau_bang;
  // nhãn KHÔNG có trong danh sách nguyên cụm: trước đây bị loại oan "ngoài ngành"
  for (const l of ['Nhà hàng lẩu dê', 'Quán ăn gia đình Nam Bộ', 'Nhà hàng Cơm Gà Hải Nam', 'Quán cà phê sách', 'Tiệm bánh kem Pháp']) {
    assert.equal(loaiHinhTrongNganh(l, ok), false, `${l}: khớp nguyên cụm vẫn loại`);
    assert.equal(loaiHinhTrongNganh(l, ok, bd), true, `${l}: khớp bắt đầu bằng thì nhận`);
  }
  for (const l of ['Quán ăn nhỏ', 'Nhà hàng cơm', 'Nhà hàng Izakaya']) assert.equal(loaiHinhTrongNganh(l, ok, bd), true);
  // nhà cung cấp thiết bị, hết từ, không có loại hình: không lọt
  assert.equal(loaiHinhTrongNganh('Cửa hàng thiết bị nhà hàng', ok, bd), false);
  assert.equal(loaiHinhTrongNganh('Nhà hàngxyz', ok, bd), false);
  assert.equal(loaiHinhTrongNganh('Nhà thuốc', ok, bd), false);
  assert.equal(loaiHinhTrongNganh(null, ok, bd), null);
});

test('T-020: ngành nha khoa không đổi hành vi (không khai bắt đầu bằng)', () => {
  const nk = napNganh('nha-khoa');
  assert.equal(nk.loai_hinh_bat_dau_bang, undefined);
  assert.equal(loaiHinhTrongNganh('Phòng khám nha khoa tổng quát Q3', nk.loai_hinh_chap_nhan, nk.loai_hinh_bat_dau_bang), false);
  assert.equal(loaiHinhTrongNganh('Phòng khám nha khoa', nk.loai_hinh_chap_nhan, nk.loai_hinh_bat_dau_bang), true);
  assert.equal(loaiHinhTrongNganh('Cửa hàng đồ nha khoa', nk.loai_hinh_chap_nhan), false);
});

test('T-020: kiểm khuôn bắt khoá scout sai', () => {
  const goc = { ma: 'x', tu_khoa_maps: ['a'], loai_hinh_chap_nhan: ['a'], khach_la_ca_nhan: true };
  assert.throws(() => kiemNganh({ ...goc, nhom_nganh: 'to' }, 'x'), /nhom_nganh/);
  assert.throws(() => kiemNganh({ ...goc, mau_nganh: 'có' }, 'x'), /mau_nganh/);
  assert.throws(() => kiemNganh({ ...goc, loai_hinh_bat_dau_bang: [] }, 'x'), /loai_hinh_bat_dau_bang/);
  assert.throws(() => kiemNganh({ ...goc, phan_khuc: [{ ma: 'p', ten: 'P', tu_khoa_maps: ['b'] }] }, 'x'), /bằng hợp/);
  assert.throws(() => kiemNganh({ ...goc, phan_khuc: [{ ma: 'p', ten: 'P', tu_khoa_maps: ['a'] }, { ma: 'p', ten: 'Q', tu_khoa_maps: ['a'] }] }, 'x'), /không trùng/);
  assert.throws(() => kiemNganh({ ...goc, dau_hieu_so_hoa: [{ phan_mem: 'M', loai: 'khac', mau: ['m'] }] }, 'x'), /loai/);
  assert.doesNotThrow(() => kiemNganh({ ...goc, nhom_nganh: 'pho_bien', mau_nganh: 'gan' }, 'x'));
});

test('T-020 / H25 / AC-191: ngành chưa khai nhóm thì báo thiếu đúng "nhóm ngành" (không mở lượt scout)', () => {
  assert.ok(dieuThieuDeMoLuotScout(fnb).some((t) => t.includes('nhóm ngành')));
  assert.deepEqual(dieuThieuDeMoLuotScout({ ...fnb, nhom_nganh: 'pho_bien' }), []);
  assert.ok(dieuThieuDeMoLuotScout({ nhom_nganh: 'ngach' }).some((t) => t.includes('phân khúc')));
});

test('T-020: config/diem-scout.json qua kiểm khuôn; tổng tối đa 100; chữ tối đa của AC-122', () => {
  const d = napDiemScout();
  const toiDa = Array.from({ length: 8 }, (_, i) => d.tieu_chi[`T${i + 1}`].toi_da);
  assert.deepEqual(toiDa, [15, 15, 15, 15, 10, 10, 10, 10]);
  assert.equal(d.web.w4_nguong_giay, 4);
  assert.equal(d.cong_loc.nhan_su_nho_toi_da, 300);
  assert.deepEqual([d.hang.A_tu, d.hang.B_tu], [70, 50]);
  assert.deepEqual(Object.keys(d.nguon_nuoi_phan_he), ['P3', 'P4', 'P8'], 'QD-028: chỉ 3 phân hệ');
  assert.throws(() => kiemDiemScout({ ...d, tieu_chi: { ...d.tieu_chi, T1: { toi_da: 12 } } }), /bội/);
  assert.throws(() => kiemDiemScout({ ...d, tieu_chi: { ...d.tieu_chi, T1: { toi_da: 20 } } }), /100/);
  assert.throws(() => kiemDiemScout({ ...d, hang: { A_tu: 40, B_tu: 50 } }), /hang/);
});

test('T-020: danh sách nền tảng nằm ở config/scout.json, dùng cho W1/K1 (cả tên miền con)', () => {
  const ds = napScout().ten_mien_nen_tang;
  assert.ok(ds.includes('facebook.com') && ds.includes('shopeefood.vn'));
  assert.equal(laLinkMangXaHoi('https://www.facebook.com/quan-mau'), true);
  assert.equal(laLinkMangXaHoi('https://m.facebook.com/x'), true);
  assert.equal(laLinkMangXaHoi('https://quan-mau.test/'), false);
  assert.equal(laLinkMangXaHoi('https://notfacebook.com/'), false, 'khớp theo ranh tên miền, không theo đuôi chữ');
  assert.equal(laLinkMangXaHoi('https://quan-moi.example/', [...ds, 'quan-moi.example']), true, 'chủ thêm tên miền vào config là đủ');
  assert.equal(laLinkMangXaHoi('không phải url'), true);
});
