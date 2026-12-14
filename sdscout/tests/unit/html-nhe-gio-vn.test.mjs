import test from 'node:test';
import assert from 'node:assert/strict';
import { phanTichHtml, timTatCa, tim, vanBan, giaiMaThucThe } from '../../src/chung/html-nhe.mjs';
import { ngayVn, trongKhungGio, phutTrongNgayVn } from '../../src/chung/gio-vn.mjs';

test('html-nhe: lồng nhau, thẻ không đóng, void, script bị bỏ, thực thể', () => {
  const g = phanTichHtml('<div class="a b" data-x=\'1\'><p>Xin &amp; chào<br>bạn<script>var x="<div>";</script></p><img src=a.png><span>&#272;&#x1ED7;</span></div><!-- c --><b>x');
  assert.equal(vanBan(g), 'Xin & chào bạn Đỗ x');
  assert.equal(tim(g, (n) => n.the === 'div').tt['data-x'], '1');
  assert.equal(timTatCa(g, (n) => n.the === 'script').length, 1);
  assert.equal(timTatCa(g, (n) => n.the === 'div').length, 1);
  assert.equal(giaiMaThucThe('a&nbsp;b &lt;&unknown;'), 'a b <&unknown;');
});

test('giờ VN: ngày + khung giờ tính theo UTC+7, không theo máy', () => {
  const luc = new Date('2026-12-11T17:30:00Z'); // 00:30 ngày 12 giờ VN
  assert.equal(ngayVn(luc), '2026-12-12');
  assert.equal(phutTrongNgayVn(luc), 30);
  const khung = { tu: '08:00', den: '21:00' };
  assert.equal(trongKhungGio(khung, new Date('2026-12-11T01:00:00Z')), true); // 08:00
  assert.equal(trongKhungGio(khung, new Date('2026-12-11T14:00:00Z')), false); // 21:00 (hết khung)
  assert.equal(trongKhungGio(khung, luc), false);
  assert.throws(() => trongKhungGio({ tu: 'x', den: '21:00' }), /HH:MM/);
});
