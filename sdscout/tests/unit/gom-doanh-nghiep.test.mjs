// T-024: phần THUẦN của gom doanh nghiệp (R41). Số điện thoại / địa chỉ đều GIẢ.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chiaNhomDoanhNghiep, tuCuaTen, webLietKeCoSo } from '../../src/tim/gom-doanh-nghiep.mjs';
import { napNganh, napScout } from '../../src/chung/cau-hinh.mjs';

const cfg = { tenMienNenTang: napScout().ten_mien_nen_tang, tuBoKhiSoTen: napNganh('fnb').tu_bo_khi_so_ten };
const cs = (id, ten, web, extra = {}) => ({ id, ma: `0x${id}`, ten, diaChi: null, webUrl: web, sdt: [], dangGiuKhoaWeb: false, ...extra });

test('AC-110: cùng tên máy chủ + tên chuẩn hoá chung một từ (sau khi bỏ từ bỏ-khi-so-tên) → một doanh nghiệp', () => {
  const r = chiaNhomDoanhNghiep([cs(1, 'Nhà hàng Hoa Sen Quận 3', 'https://www.hoasen.test/'), cs(2, 'Quán Hoa Sen Thủ Đức', 'https://hoasen.test/lien-he')], cfg);
  assert.deepEqual(r.nhom.map((n) => [n.khoa, n.coSoIds]), [['web:hoasen.test', [1, 2]]]);
  assert.equal(tuCuaTen('Nhà hàng Hoa Sen Quận 3', cfg.tuBoKhiSoTen).has('quan'), false); // từ chỉ địa danh / loại hình không làm dấu hiệu khớp
});

test('AC-171: cơ sở lạ cùng tên máy chủ, tên khác và web không liệt kê → đứng riêng "chưa gộp"; từ 3 cơ sở khác tên → tên máy chủ nghi dùng chung', () => {
  const r = chiaNhomDoanhNghiep([cs(1, 'Chuỗi Mẫu A', 'https://chuoi-mau.test'), cs(2, 'Chuỗi Mẫu B', 'https://chuoi-mau.test'), cs(3, 'Tiệm Hoa Hồng', 'https://chuoi-mau.test')], cfg);
  assert.deepEqual(r.nhom.find((n) => n.khoa === 'web:chuoi-mau.test').coSoIds, [1, 2]);
  assert.deepEqual(r.nhom.find((n) => n.coSoIds[0] === 3), { khoa: 'maps:0x3', loaiKhoa: 'maps', coSoIds: [3], chuaGop: true });
  const nt = chiaNhomDoanhNghiep([cs(4, 'Alpha Bistro', 'https://nen-tang.test'), cs(5, 'Beta Grill', 'https://nen-tang.test'), cs(6, 'Gamma Sushi', 'https://nen-tang.test')], cfg);
  assert.deepEqual(nt.tenMienNghiMoi.map((m) => m.tenMayChu), ['nen-tang.test']);
  assert.ok(nt.nhom.every((n) => n.loaiKhoa === 'maps' && n.coSoIds.length === 1 && !n.chuaGop));
});

test('R41: danh sách nền tảng (mạng xã hội, sàn giao đồ ăn) và tên máy chủ nghi thôi làm khoá; web riêng một cơ sở vẫn là khoá web', () => {
  const r = chiaNhomDoanhNghiep([cs(1, 'A', 'https://www.facebook.com/quan-a'), cs(2, 'B', 'https://shopeefood.vn/b'), cs(3, 'C', 'https://c.test'), cs(4, 'D', null), cs(5, 'E', 'https://nghi.test')], { ...cfg, tenMienNghi: new Set(['nghi.test']) });
  assert.deepEqual(r.nhom.map((n) => n.khoa).sort(), ['maps:0x1', 'maps:0x2', 'maps:0x4', 'maps:0x5', 'web:c.test']);
});

test('R41 dấu hiệu thứ hai (b): SĐT hoặc địa chỉ của cơ sở có trên chính web đó; cơ sở đang giữ khoá web được giữ', () => {
  const vb = 'Liên hệ 0900 000 011. Cơ sở 2: 34 Đường Mẫu Hai, Quận 1';
  assert.equal(webLietKeCoSo({ sdt: ['+84900000011'] }, vb), true);
  assert.equal(webLietKeCoSo({ sdt: ['+84900000099'], diaChi: '34 Đường Mẫu Hai, Quận 1, HCM' }, vb), true);
  assert.equal(webLietKeCoSo({ sdt: ['+84900000099'], diaChi: '99 Đường Khác, Quận 1' }, vb), false);
  assert.equal(webLietKeCoSo({ sdt: ['+84900000011'] }, null), false);
  const r = chiaNhomDoanhNghiep([cs(1, 'Kho Alpha', 'https://x.test', { dangGiuKhoaWeb: true }), cs(2, 'Cửa hàng Beta', 'https://x.test')], cfg);
  assert.deepEqual(r.nhom.map((n) => [n.khoa, n.chuaGop]).sort(), [['maps:0x2', true], ['web:x.test', false]]);
});
