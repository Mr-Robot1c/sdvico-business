import test from 'node:test';
import assert from 'node:assert/strict';
import { traDoanTrichAnToan } from '../../src/soi/cong-kiem.mjs';
import { cheLienHe } from '../../src/soi/che-lien-he.mjs';

test('AC-52: đoạn trích có tên người không được lưu chữ; cổng kiểm theo mục nằm ở buoc-ai.test.mjs', () => {
  assert.equal(traDoanTrichAnToan('Đội ngũ 4 bác sĩ: BS Nguyễn Văn An, BS Lê Thị B'), null);
  assert.equal(traDoanTrichAnToan('Bác sĩ Trần Minh Tuấn phụ trách'), null);
  assert.equal(traDoanTrichAnToan('Đội ngũ 4 bác sĩ chuyên khoa'), 'Đội ngũ 4 bác sĩ chuyên khoa');
});

test('AC-90: che SĐT và email bằng nhãn trước bước AI', () => {
  const kq = cheLienHe('Gọi 0900 000 123 hoặc +84 900 000 456, mail la@vi-du.test; hotline 1900 1234');
  assert.ok(!/0900|456|la@vi-du|1900/.test(kq), kq);
  assert.match(kq, /\[SĐT\]/); assert.match(kq, /\[EMAIL\]/);
  assert.equal(cheLienHe('Có 5 chi nhánh'), 'Có 5 chi nhánh');
});

