import test from 'node:test';
import assert from 'node:assert/strict';
import { chuanHoaSdt, laSdtDiDong, chuanHoaEmail, loaiLienHeSdt, loaiLienHeEmail, chuanHoaZalo, chuanHoaFacebookTrang, tenChuanHoa, tenMien, chuanHoaUrl } from '../../src/chung/chuan-hoa.mjs';

test('R4 / AC-5: các cách viết một SĐT -> +84900000044', () => {
  for (const s of ['0900 000 044', '+84 900 000 044', '+84900000044', '84900000044', '0084 900 000 044', '(090) 000-0044', '0900.000.044']) {
    assert.equal(chuanHoaSdt(s), '+84900000044', s);
  }
});

test('SĐT cố định, tổng đài, và giá trị sai', () => {
  assert.equal(chuanHoaSdt('028 0000 1234'), '+842800001234');
  assert.equal(chuanHoaSdt('1900 1234'), '19001234');
  for (const s of ['12345', '0123456789', '09000004', '', null, 'abc', '+1 415 555 0100', '0900000044123']) assert.equal(chuanHoaSdt(s), null, String(s));
});

test('R21: SĐT di động -> có thể là cá nhân; cố định -> cơ sở', () => {
  assert.equal(laSdtDiDong('+84900000044'), true);
  assert.equal(loaiLienHeSdt('+84900000044'), 'co_the_ca_nhan');
  assert.equal(loaiLienHeSdt('+842800001234'), 'co_so');
});

test('email: chuẩn hoá + loại theo thư miễn phí', () => {
  assert.equal(chuanHoaEmail('  Info@Nieng-Rang.COM '), 'info@nieng-rang.com');
  assert.equal(chuanHoaEmail('mailto:A@B.vn'), 'a@b.vn');
  assert.equal(chuanHoaEmail('khong-phai-email'), null);
  const mp = ['gmail.com', 'yahoo.com'];
  assert.equal(loaiLienHeEmail('bs.a@gmail.com', mp), 'co_the_ca_nhan');
  assert.equal(loaiLienHeEmail('info@nieng-rang.com', mp), 'co_so');
  // AC-49 (hồi quy): theo nhãn nhà cung cấp, mọi đuôi (danh sách config có hotmail.com/outlook.com/live.com/yahoo.com.vn)
  const mp2 = ['gmail.com', 'yahoo.com', 'yahoo.com.vn', 'outlook.com', 'hotmail.com', 'live.com'];
  for (const e of ['a@hotmail.fr', 'a@yahoo.fr', 'a@yahoo.com.vn', 'a@outlook.com.vn', 'a@outlook.fr', 'a@live.fr', 'a@gmail.com.vn', 'a@mail.gmail.com', 'a@HOTMAIL.CO.UK']) assert.equal(loaiLienHeEmail(e, mp2), 'co_the_ca_nhan', e);
  for (const e of ['a@nhakhoa-gmail.com', 'a@hotmail-nhakhoa.vn', 'a@me.nhakhoa.vn', 'a@crypto-top10.info']) assert.equal(loaiLienHeEmail(e, mp2), 'co_so', e);
});

test('Zalo: gắn SĐT di động -> cá nhân; OA -> cơ sở; link lạ -> null', () => {
  assert.deepEqual(chuanHoaZalo('https://zalo.me/0900000044'), { gia_tri: 'https://zalo.me/0900000044', loai_lien_he: 'co_the_ca_nhan' });
  assert.deepEqual(chuanHoaZalo('https://zalo.me/+84900000044'), { gia_tri: 'https://zalo.me/0900000044', loai_lien_he: 'co_the_ca_nhan' });
  assert.deepEqual(chuanHoaZalo('https://zalo.me/nhakhoaabc'), { gia_tri: 'https://zalo.me/nhakhoaabc', loai_lien_he: 'co_so' });
  assert.equal(chuanHoaZalo('https://example.com/zalo.me/0900000044'), null);
  assert.equal(chuanHoaZalo('https://zalo.me/'), null);
});

test('Facebook: chỉ nhận link Trang chắc chắn; hồ sơ cá nhân / không phân biệt được -> không lưu (R21)', () => {
  assert.equal(chuanHoaFacebookTrang('https://www.facebook.com/pages/Nha-Khoa-ABC/123456789'), 'https://www.facebook.com/pages/Nha-Khoa-ABC/123456789');
  assert.equal(chuanHoaFacebookTrang('https://www.facebook.com/pages/category/Dental-Clinic/'), null);
  assert.equal(chuanHoaFacebookTrang('https://www.facebook.com/pages/category/Dental-Clinic/Nha-Khoa-X-123456789/'), null);
  assert.equal(chuanHoaFacebookTrang('https://facebook.com/pg/nhakhoaabc/posts'), 'https://www.facebook.com/pg/nhakhoaabc');
  assert.equal(chuanHoaFacebookTrang('https://www.facebook.com/p/Nha-Khoa-ABC-100012345678901'), 'https://www.facebook.com/p/Nha-Khoa-ABC-100012345678901');
  assert.equal(chuanHoaFacebookTrang('https://www.facebook.com/plugins/page.php?href=https%3A%2F%2Fwww.facebook.com%2Fpg%2Fnhakhoaabc'), 'https://www.facebook.com/pg/nhakhoaabc');
  assert.equal(chuanHoaFacebookTrang('https://www.facebook.com/nguyen.van.a'), null); // vanity: có thể là hồ sơ cá nhân
  assert.equal(chuanHoaFacebookTrang('https://www.facebook.com/profile.php?id=100001'), null);
  assert.equal(chuanHoaFacebookTrang('https://evil.com/pages/x/1'), null);
});

test('tên chuẩn hoá, tên miền, URL', () => {
  assert.equal(tenChuanHoa('Nha Khoa  Tấm-Dentist, Quận 3'), 'nha khoa tam dentist quan 3');
  assert.equal(tenChuanHoa('ĐỨC'), 'duc');
  assert.equal(tenMien('https://www.Nieng-Rang.com/a?b=1'), 'nieng-rang.com');
  assert.equal(chuanHoaUrl('javascript:alert(1)'), null);
  assert.equal(chuanHoaUrl('https://a.vn/x#frag'), 'https://a.vn/x');
});
