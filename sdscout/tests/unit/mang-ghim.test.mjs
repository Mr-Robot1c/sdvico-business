// F-6: kiểm địa chỉ lúc mở kết nối (không phân giải hai lần). "Công cộng" trong test = 127.0.0.1 (laIp tiêm), "nội bộ" = ::1 hoặc 127.0.0.1 khi dùng laIp thật.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { chromium } from 'playwright';
import { laIpCongCong, kiemTraUrlCongCong } from '../../src/chung/mang-an-toan.mjs';
import { phanGiaiCongCong, layHttp, dungProxyGhim } from '../../src/chung/mang-ghim.mjs';

const dem = () => { const h = { n: 0, log: [] }; return h; };
const mayChu = (host, xuLy) => new Promise((r, j) => { const s = http.createServer(xuLy); s.once('error', j); s.listen(0, host, () => r(s)); });
// lookup giả: theo tên miền, mỗi tên miền một dãy trả lời lần 1, lần 2, ...
const gia = (bang) => { const lan = {}; return async (h) => { const d = bang[h]; const i = (lan[h] = (lan[h] ?? -1) + 1); const a = Array.isArray(d) ? d[Math.min(i, d.length - 1)] : d; return [{ address: a, family: net.isIP(a) }]; }; };
const laIpTest = (ip) => ip === '127.0.0.1'; // "công cộng" của test

test('IPv6 chỉ cho 2000::/3 (và không cho 6to4/Teredo/tài liệu); IPv4-mapped không cho', () => {
  for (const ip of ['2606:4700:4700::1111', '2a00:1450:4001:81b::200e']) assert.equal(laIpCongCong(ip), true, ip);
  for (const ip of ['::1', '::', 'fc00::1', 'fd12::1', 'fe80::1', 'ff02::1', '::ffff:8.8.8.8', '::ffff:127.0.0.1', '64:ff9b::808:808', '2002:7f00:1::', '2001:0:4136:e378::1', '2001:db8::1', '1::1', '3fff::1', '4000::1']) assert.equal(laIpCongCong(ip), false, ip);
});

test('F-6 (a): tên miền lần 1 trỏ IP công cộng, lần 2 trỏ 127.0.0.1 -> không có kết nối nào tới máy chủ nội bộ giả', async () => {
  const h = dem();
  const noiBo = await mayChu('127.0.0.1', (q, r) => { h.n++; r.end('BI MAT'); });
  noiBo.on('connection', () => { h.log.push('ket-noi'); });
  const lookup = gia({ 'doi-dns.test': ['93.184.216.34', '127.0.0.1'] });
  try {
    assert.equal((await kiemTraUrlCongCong('http://doi-dns.test/', lookup)).ok, true); // lần 1: qua kiểm trước
    await assert.rejects(layHttp(`http://doi-dns.test:${noiBo.address().port}/`, { lookup, congChoPhep: null }), (e) => e.code === 'ESCOUTBLOCK'); // lần 2: bị chặn ngay lúc nối
    assert.equal(h.n, 0); assert.deepEqual(h.log, []);
  } finally { noiBo.closeAllConnections?.(); noiBo.close(); }
});

test('layHttp: IP literal nội bộ bị chặn; cho phép (tiêm) thì lấy được, không theo 3xx, cắt theo trần byte', async () => {
  const s = await mayChu('127.0.0.1', (q, r) => { if (q.url === '/to') return r.end('x'.repeat(5000)); if (q.url === '/chuyen') return r.writeHead(302, { location: 'http://127.0.0.1:1/' }).end(); r.end('ok'); });
  const u = `http://127.0.0.1:${s.address().port}`;
  try {
    await assert.rejects(layHttp(`${u}/`, { congChoPhep: null }), (e) => e.code === 'ESCOUTBLOCK');
    const ok = await layHttp(`${u}/`, { laIp: laIpTest, congChoPhep: null });
    assert.equal(ok.status, 200); assert.equal(ok.body.toString(), 'ok');
    assert.equal((await layHttp(`${u}/chuyen`, { laIp: laIpTest, congChoPhep: null })).status, 302); // không theo
    assert.equal((await layHttp(`${u}/to`, { laIp: laIpTest, congChoPhep: null, toiDaByte: 100 })).body.length, 100);
    await assert.rejects(layHttp(`${u}/`, { laIp: laIpTest }), /cổng/); // cổng ngoài 80/443
  } finally { s.closeAllConnections?.(); s.close(); }
});

test('phanGiaiCongCong: mọi địa chỉ phải công cộng; một địa chỉ nội bộ lẫn vào là chặn', async () => {
  const lk = async () => [{ address: '8.8.8.8', family: 4 }, { address: '10.0.0.1', family: 4 }];
  assert.equal((await phanGiaiCongCong('x.test', { lookup: lk })).ok, false);
  assert.equal((await phanGiaiCongCong('x.test', { lookup: async () => [{ address: '8.8.8.8', family: 4 }] })).ok, true);
  assert.equal((await phanGiaiCongCong('x.test', { lookup: async () => { throw new Error('nx'); } })).ok, false);
});

test('proxy ghim + Chrome thật: tài nguyên con, fetch, chặng 302, tên miền đổi IP lần 2 và HTTPS tới địa chỉ nội bộ đều KHÔNG tới được máy chủ nội bộ', async () => {
  const noiBo = dem();
  const B = await mayChu('::1', (q, r) => { noiBo.n++; noiBo.log.push(q.url); r.setHeader('access-control-allow-origin', '*'); r.end('BI MAT NOI BO'); });
  B.on('connection', () => noiBo.log.push('ket-noi'));
  const pb = B.address().port;
  const A = await mayChu('127.0.0.1', (q, r) => {
    if (q.url === '/redir') return r.writeHead(302, { location: `http://noibo.test:${pb}/secret` }).end();
    if (q.url === '/') return r.setHeader('content-type', 'text/html').end(`<html><body>trang ngoai<img src="http://noibo.test:${pb}/pic.png"><script>fetch("http://noibo.test:${pb}/api").then(r=>r.text()).then(t=>{document.title=t}).catch(()=>{})</script></body></html>`);
    r.end('ok');
  });
  const pa = A.address().port;
  const lookup = gia({ 'ngoai.test': '127.0.0.1', 'noibo.test': '::1', 'doi-dns.test': ['127.0.0.1', '::1'] });
  const proxy = await dungProxyGhim({ lookup, laIp: laIpTest, congChoPhep: null });
  const br = await chromium.launch({ channel: 'chrome', headless: true, proxy: { server: proxy.url, bypass: '<-loopback>' } });
  try {
    const ctx = await br.newContext(); const page = await ctx.newPage();
    // trang ngoài tải được qua proxy; tài nguyên con và fetch tới địa chỉ nội bộ bị chặn
    const r1 = await page.goto(`http://ngoai.test:${pa}/`, { waitUntil: 'load' });
    assert.equal(r1.status(), 200);
    await page.waitForTimeout(500);
    assert.equal(await page.title(), '');
    // chặng 302 tới địa chỉ nội bộ: máy chủ nội bộ không nhận gì
    const r2 = await page.goto(`http://ngoai.test:${pa}/redir`).catch((e) => ({ loi: e.message }));
    assert.ok(r2.loi || r2.status() === 403, 'chặng 302 nội bộ phải bị chặn');
    // tên miền đổi IP ở lần phân giải thứ 2: lần 1 vào được, lần 2 bị chặn
    assert.equal((await page.goto(`http://doi-dns.test:${pa}/ok`)).status(), 200);
    const r3 = await page.goto(`http://doi-dns.test:${pa}/ok2`).catch((e) => ({ loi: e.message }));
    assert.ok(r3.loi || r3.status() === 403);
    // HTTPS (CONNECT) tới tên miền nội bộ
    const r4 = await page.goto(`https://noibo.test:${pb}/`).catch((e) => ({ loi: e.message }));
    assert.ok(r4.loi);
    assert.equal(noiBo.n, 0, `máy chủ nội bộ nhận ${noiBo.log.join(',')}`); assert.deepEqual(noiBo.log, []);
    assert.ok(proxy.thongKe.chan.length >= 4, JSON.stringify(proxy.thongKe.chan));
    assert.ok(proxy.thongKe.chan.some((c) => /noibo\.test/.test(c.dich)) && proxy.thongKe.chan.some((c) => /doi-dns\.test/.test(c.dich)), JSON.stringify(proxy.thongKe.chan));
  } finally { await br.close(); await proxy.dong(); for (const s of [A, B]) { s.closeAllConnections?.(); s.close(); } }
});
