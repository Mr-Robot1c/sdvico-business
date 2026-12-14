// Agent 1: nhận ra lỗi trình duyệt Maps đã đóng; lệnh luot quet-them. (Hàng đợi web của Agent 1 đã gỡ cùng bộ cũ F-001, QD-030; nhịp theo tên miền nhiều luồng: ai-nhip.test.mjs.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { laLoiTrinhDuyetDong } from '../../src/tim/chay-tim.mjs';
import { lenhLuot } from '../../src/cli/lenh-luot.mjs';

test('nhận ra lỗi trình duyệt/trang Maps đã đóng; lỗi thường thì không', () => {
  assert.equal(laLoiTrinhDuyetDong(new Error('page.goto: Target page, context or browser has been closed')), true);
  assert.equal(laLoiTrinhDuyetDong(new Error('browserContext.newPage: Target closed')), true);
  assert.equal(laLoiTrinhDuyetDong(new Error('Timeout 30000ms exceeded')), false);
  assert.equal(laLoiTrinhDuyetDong(null), false);
});

test('scout luot quet-them: --tu-khoa thiếu giá trị là lỗi cách dùng, không hiểu thành mọi từ khoá', async () => {
  await assert.rejects(lenhLuot({ vitri: ['quet-them', '1'], co: { tu_khoa: true } }), /--tu-khoa cần một giá trị/);
  await assert.rejects(lenhLuot({ vitri: ['quet-them', '1'], co: { tu_khoa: '  ' } }), /--tu-khoa cần một giá trị/);
});
