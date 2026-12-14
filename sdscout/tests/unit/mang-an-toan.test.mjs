import test from 'node:test';
import assert from 'node:assert/strict';
import { laIpCongCong, kiemTraUrlCongCong } from '../../src/chung/mang-an-toan.mjs';

test('R32: IP không công cộng bị chặn (v4, v6, v4-mapped)', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.1.1', '0.0.0.0', '100.64.0.1', '224.0.0.1', '::1', '::', 'fc00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:8.8.8.8', 'ff02::1', 'khong-phai-ip']) {
    assert.equal(laIpCongCong(ip), false, ip);
  }
  for (const ip of ['8.8.8.8', '172.32.0.1', '1.1.1.1', '2606:4700:4700::1111']) assert.equal(laIpCongCong(ip), true, ip);
});

test('URL: tên miền trỏ 127.0.0.1 -> chặn; cổng lạ, giao thức lạ -> chặn; web công cộng -> cho', async () => {
  const ls = (a) => async () => a.map((address) => ({ address }));
  assert.equal((await kiemTraUrlCongCong('https://evil.example/', ls(['127.0.0.1']))).ok, false);
  assert.equal((await kiemTraUrlCongCong('https://evil.example/', ls(['8.8.8.8', '10.0.0.5']))).ok, false); // một địa chỉ riêng là đủ chặn
  assert.equal((await kiemTraUrlCongCong('https://nieng-rang.com/', ls(['104.21.0.1']))).ok, true);
  assert.equal((await kiemTraUrlCongCong('http://nieng-rang.com:8080/', ls(['104.21.0.1']))).ok, false);
  assert.equal((await kiemTraUrlCongCong('ftp://nieng-rang.com/', ls(['104.21.0.1']))).ok, false);
  assert.equal((await kiemTraUrlCongCong('http://[::1]/')).ok, false);
  assert.equal((await kiemTraUrlCongCong('http://192.168.1.1/')).ok, false);
  assert.equal((await kiemTraUrlCongCong('https://khong-ton-tai.example/', async () => { throw new Error('ENOTFOUND'); })).ok, false);
});
