import test from 'node:test';
import assert from 'node:assert/strict';
import { phatHienBiChan, BiChanError } from '../../src/tim/bi-chan.mjs';

test('phát hiện trang bị chặn (AC-7)', () => {
  assert.match(phatHienBiChan({ url: 'https://www.google.com/sorry/index?continue=https://www.google.com/maps' }), /sorry/);
  assert.match(phatHienBiChan({ url: 'https://www.google.com.vn/sorry/index' }), /sorry/);
  assert.match(phatHienBiChan({ url: 'https://consent.google.com/m?continue=x' }), /consent/);
  assert.match(phatHienBiChan({ url: 'https://www.google.com/maps', coKhungCaptcha: true }), /reCAPTCHA/);
  assert.match(phatHienBiChan({ url: 'https://www.google.com/maps', vanBan: 'Our systems have detected unusual traffic from your computer network' }), /unusual traffic/);
  assert.match(phatHienBiChan({ url: 'https://www.google.com/maps', vanBan: 'Hệ thống của chúng tôi đã phát hiện lưu lượng truy cập bất thường' }), /bất thường|phát hiện/);
});

test('trang Maps bình thường không bị báo chặn nhầm', () => {
  assert.equal(phatHienBiChan({ url: 'https://www.google.com/maps/search/nha+khoa/@10.77,106.68,17z', tieuDe: 'nha khoa - Google Maps', vanBan: 'Kết quả cho nha khoa' }), null);
  assert.equal(phatHienBiChan({}), null);
  assert.equal(phatHienBiChan({ url: 'https://example.com/sorry' }), null);
});

test('BiChanError mang lý do', () => {
  const e = new BiChanError('trang X', '/a.png');
  assert.equal(e.name, 'BiChanError');
  assert.equal(e.anh, '/a.png');
  assert.match(e.message, /trang X/);
});
