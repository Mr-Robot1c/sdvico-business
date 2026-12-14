// Phép đo web còn dùng cho W2–W4 (K2 truy cập, chứng chỉ, khổ điện thoại, đọc chỉ số trang) có test trên trang mẫu cục bộ (máy chủ 127.0.0.1) với Chrome thật không giao diện. KHÔNG đi qua chặn mạng nội bộ (chỉ hàm đo được thử).
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import https from 'node:https';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { phanGiaiCongCong } from '../../src/chung/mang-ghim.mjs';
import { k2TruyCap, kiemChungChi, k4DiDong, docChiSoTrang } from '../../src/soi/do-k.mjs';

const CHO_PHEP = async () => ({ ok: true });
const TRANG = {
  '/tot': '<html><head><meta name="viewport" content="width=device-width"></head><body><p>Hotline 0900 000 123</p><a href="https://zalo.me/0900000999">Chat Zalo</a></body></html>',
  '/tran': '<html><head><meta name="viewport" content="width=device-width"></head><body><div style="width:900px;height:20px;background:#ccc">rộng</div></body></html>',
  '/khong-viewport': '<html><body>Không có viewport</body></html>',
  '/js': '<html><body><div id="x"></div><script>setTimeout(()=>{document.getElementById("x").innerText="Liên hệ: 0900 000 "+"321"},50)</script></body></html>',
  '/an': '<html><body><p>Xin chào</p><div style="display:none">Gọi 0900 000 777 · MISA</div><a style="display:none" href="https://m.me/abc">ẩn</a></body></html>',
  '/dat-lich': '<html><body><a href="/dat-lich-hen">Đặt lịch khám</a></body></html>',
  '/khong-co': '<html><body><a href="/gioi-thieu">Giới thiệu</a></body></html>',
  '/chat-nhung': '<html><body>x<script src="https://embed.tawk.to/abc/default"></script></body></html>',
  '/cham': '<html><body>chậm<script>document.write("<scr"+"ipt src=\'/cham.js\'></scr"+"ipt>")</script></body></html>'
};
function maychu(baoMat) {
  const h = (q, r) => {
    if (q.url === '/cham.js') return setTimeout(() => { r.setHeader('content-type', 'text/javascript'); r.end(''); }, 3500);
    if (q.url === '/loi') { r.statusCode = 500; return r.end('loi'); }
    if (q.url === '/treo') return; // không bao giờ trả lời
    if (q.url === '/chuyen') return r.writeHead(301, { location: '/tot' }).end();
    const t = TRANG[q.url];
    if (!t) { r.statusCode = 404; return r.end('khong co'); }
    r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(t);
  };
  return new Promise((res) => { const s = (baoMat ? https.createServer(baoMat, h) : http.createServer(h)).listen(0, '127.0.0.1', () => res(s)); });
}
const cong = (s) => s.address().port;

let br, sv;
test.before(async () => { br = await chromium.launch({ channel: 'chrome', headless: true }); sv = await maychu(); });
test.after(async () => { await br?.close(); sv?.closeAllConnections?.(); sv?.close(); });
const trang = async (opt = {}) => { const ctx = await br.newContext(opt); return { ctx, page: await ctx.newPage(), dem: { biChan: 0, chuyenHuong: null } }; };
const goc = () => `http://127.0.0.1:${cong(sv)}`;
const DT = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

test('K2: 2xx trong hạn = đạt (theo chuyển hướng); 500, 404, treo quá hạn = không đạt', async () => {
  const { ctx, page, dem } = await trang();
  const ok = await k2TruyCap(page, dem, `${goc()}/chuyen`, { timeoutMs: 5000, kiem: CHO_PHEP });
  assert.equal(ok.ket_qua, 'dat'); assert.equal(ok.status, 200); assert.ok(ok.urlCuoi.endsWith('/tot'));
  assert.equal((await k2TruyCap(page, dem, `${goc()}/loi`, { timeoutMs: 5000, kiem: CHO_PHEP })).ket_qua, 'khong_dat');
  assert.equal((await k2TruyCap(page, dem, `${goc()}/khong-co-trang`, { timeoutMs: 5000, kiem: CHO_PHEP })).ket_qua, 'khong_dat');
  const treo = await k2TruyCap(page, dem, `${goc()}/treo`, { timeoutMs: 800, kiem: CHO_PHEP });
  assert.equal(treo.ket_qua, 'khong_dat'); assert.ok(treo.giay >= 0.7);
  await ctx.close();
});

test('W2: chứng chỉ HTTPS hợp lệ; chứng chỉ tự ký / nối tới địa chỉ nội bộ = không hợp lệ', async () => {
  const d = mkdtempSync(join(tmpdir(), 'k3-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(d, 'k.pem'), '-out', join(d, 'c.pem'), '-days', '2', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1'], { stdio: 'ignore' });
  const cert = readFileSync(join(d, 'c.pem')), key = readFileSync(join(d, 'k.pem'));
  const ssl = await maychu({ key, cert });
  const chuyen = await new Promise((r) => { const s = http.createServer((q, res) => res.writeHead(301, { location: 'https://localhost/' }).end()).listen(0, '127.0.0.1', () => r(s)); });
  const khongChuyen = await maychu();
  try {
    const MO = { laIp: () => true }; // test: cho phép 127.0.0.1 (mã thật chặn nội bộ — xem mang-ghim.test.mjs)
    assert.equal((await kiemChungChi('localhost', { cong: cong(ssl), ca: cert, ...MO })).hopLe, true);
    assert.equal((await kiemChungChi('localhost', { cong: cong(ssl), ...MO })).hopLe, false); // không tin chứng chỉ tự ký
    // F-6: mặc định (laIp thật) KHÔNG nối tới nội bộ; tên miền lần 1 công cộng, lần 2 trỏ 127.0.0.1 -> không có kết nối TLS nào tới máy chủ nội bộ giả
    assert.equal((await kiemChungChi('127.0.0.1', { cong: cong(ssl), ca: cert })).hopLe, false);
    let kn = 0; ssl.on('connection', () => { kn++; });
    const lan = [['93.184.216.34'], ['127.0.0.1']]; let i = 0;
    const stub = async () => lan[Math.min(i++, 1)].map((a) => ({ address: a, family: 4 }));
    assert.equal((await phanGiaiCongCong('doi-dns.test', { lookup: stub })).ok, true); // lần 1
    assert.equal((await kiemChungChi('doi-dns.test', { cong: cong(ssl), ca: cert, lookup: stub })).hopLe, false); // lần 2
    assert.equal(kn, 0, 'máy chủ TLS nội bộ không được nhận kết nối');
  } finally { for (const s of [ssl, chuyen, khongChuyen]) { s.closeAllConnections?.(); s.close(); } }
});

test('K4: có viewport và không tràn = đạt; tràn ngang hoặc thiếu viewport = không đạt', async () => {
  const { ctx, page } = await trang(DT);
  const doK4 = async (p) => { await page.goto(`${goc()}${p}`); return k4DiDong(await docChiSoTrang(page)); };
  assert.equal(await doK4('/tot'), 'dat');
  assert.equal(await doK4('/tran'), 'khong_dat');
  assert.equal(await doK4('/khong-viewport'), 'khong_dat');
  await ctx.close();
});

test('AC-9 + AC-74: chữ chỉ xuất hiện sau khi JavaScript dựng trang vẫn được thấy; chữ ẩn và liên kết ẩn không tính', async () => {
  const { ctx, page } = await trang();
  const thoXuat = await (await fetch(`${goc()}/js`)).text();
  assert.ok(!/0900 000 321/.test(thoXuat)); // HTML thô không có số
  await page.goto(`${goc()}/js`);
  await page.waitForFunction(() => document.getElementById('x').innerText.length > 0);
  assert.match((await docChiSoTrang(page)).vanBan, /0900 000 321/);
  await page.goto(`${goc()}/an`);
  const c = await docChiSoTrang(page);
  assert.ok(!/0900 000 777/.test(c.vanBan));
  assert.ok(!/MISA/.test(c.vanBan));
  assert.equal(c.lienKet.length, 0); // liên kết ẩn không tính
  await ctx.close();
});

