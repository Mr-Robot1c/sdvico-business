// F-6 / AC-79: chuyển hướng 302 tới địa chỉ không cho phép KHÔNG được đi tới; WebSocket bị đóng. Máy chủ giả ở 127.0.0.1, kiểm tiêm (chỉ cho phép "cổng ngoài").
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { chromium } from 'playwright';
import { chanMangNoiBo, diDenTrang } from '../../src/chung/mang-an-toan.mjs';
import { docChiSoTrang } from '../../src/soi/do-k.mjs';

const mk = (h) => new Promise((r) => { const s = http.createServer(h).listen(0, '127.0.0.1', () => r(s)); });
const CFG = null;
// Đường đọc trang của bước soi: đi từng chặng qua kiểm R32, cùng tên miền (R21), rồi đọc chữ HIỂN THỊ qua docChiSoTrang.
async function docTrangWeb(page, url, _cfg, dem, opts = {}) {
  await diDenTrang(page, dem, url, { waitUntil: 'domcontentloaded' }, { cungTenMien: true, ...opts });
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  const c = await docChiSoTrang(page, { toiDaKyTu: 5000 });
  return { vanBan: c.vanBan, lienKet: c.lienKet, urlCuoi: page.url() };
}

async function dung(fn) {
  const trung = [];
  const bi = await mk((q, r) => { trung.push(`bi-mat ${q.url}`); r.end('<h1>BI MAT NOI BO</h1>'); });
  bi.on('upgrade', (q, so) => { trung.push(`bi-mat upgrade ${q.url}`); so.destroy(); });
  const ngoai = await mk((q, r) => {
    trung.push(`ngoai ${q.url}`);
    if (q.url === '/tt') return r.writeHead(302, { location: `http://127.0.0.1:${bi.address().port}/mat` }).end();
    if (q.url === '/hai-chang') return r.writeHead(302, { location: '/tt' }).end();
    if (q.url === '/ok-chuyen') return r.writeHead(302, { location: '/dich' }).end();
    if (q.url === '/sang-mien-khac') return r.writeHead(302, { location: `http://localhost:${ngoai.address().port}/dich-khac` }).end();
    if (q.url === '/dich-khac') return r.end('<html><body>info@crypto-top10.info</body></html>');
    if (q.url === '/tu-chuyen-js') return r.end(`<html><body>trang that<script>setTimeout(()=>{location.href='http://localhost:${ngoai.address().port}/dich-khac'},300)</script></body></html>`);
    if (q.url === '/tu-chuyen-meta') return r.end(`<html><head><meta http-equiv="refresh" content="1;url=http://localhost:${ngoai.address().port}/dich-khac"></head><body>trang that</body></html>`);
    if (q.url === '/dich') return r.end('<html><body>trang dich</body></html>');
    if (q.url === '/ws') return r.end(`<html><body>x<script>try{const w=new WebSocket('ws://127.0.0.1:${bi.address().port}/ws');w.onopen=()=>{document.title='ws-mo'}}catch(e){}</script></body></html>`);
    r.end('<html><body>trang chu</body></html>');
  });
  const portNgoai = String(ngoai.address().port);
  const kiem = async (u) => (new URL(u).port === portNgoai ? { ok: true } : { ok: false, ly_do: 'IP không công cộng' });
  const br = await chromium.launch({ channel: 'chrome', headless: true });
  const ctx = await br.newContext();
  const dem = await chanMangNoiBo(ctx, undefined, { kiem });
  const page = await ctx.newPage();
  try { await fn({ page, dem, kiem, trung, base: `http://127.0.0.1:${portNgoai}`, bi }); } finally { await br.close(); ngoai.close(); bi.close(); }
}

test('AC-79: 302 tới địa chỉ nội bộ -> lỗi, máy chủ nội bộ không nhận yêu cầu nào', async () => {
  await dung(async ({ page, dem, kiem, trung, base }) => {
    await assert.rejects(docTrangWeb(page, `${base}/tt`, CFG, dem, { kiem }), /không cho phép/);
    assert.equal(trung.filter((t) => t.startsWith('bi-mat')).length, 0);
  });
});

test('AC-79: chuỗi 2 chặng (302 -> 302 -> nội bộ) cũng bị chặn ở chặng cuối', async () => {
  await dung(async ({ page, dem, kiem, trung, base }) => {
    await assert.rejects(docTrangWeb(page, `${base}/hai-chang`, CFG, dem, { kiem }), /không cho phép/);
    assert.equal(trung.filter((t) => t.startsWith('bi-mat')).length, 0);
  });
});

test('chuyển hướng hợp lệ vẫn đi được và nội dung đọc từ trang đích', async () => {
  await dung(async ({ page, dem, kiem, base }) => {
    const kq = await docTrangWeb(page, `${base}/ok-chuyen`, CFG, dem, { kiem });
    assert.match(kq.vanBan, /trang dich/);
    assert.equal(kq.urlCuoi, `${base}/dich`);
  });
});

test('WebSocket bị đóng: máy chủ nội bộ không nhận kết nối', async () => {
  await dung(async ({ page, dem, kiem, trung, base }) => {
    await docTrangWeb(page, `${base}/ws`, CFG, dem, { kiem });
    await page.waitForTimeout(500);
    assert.equal(await page.title(), '');
    assert.equal(trung.filter((t) => t.startsWith('bi-mat')).length, 0);
  });
});

test('R21 (hồi quy): web chuyển hướng sang TÊN MIỀN KHÁC tên miền đã khai -> lỗi, không tải và không đọc trang đích; cùng tên miền vẫn đi', async () => {
  await dung(async ({ page, dem, kiem, trung, base }) => {
    const kiemMo = async () => ({ ok: true }); // cả localhost lẫn 127.0.0.1 "công cộng" trong test: chỉ kiểm quy tắc cùng tên miền
    await assert.rejects(docTrangWeb(page, `${base}/sang-mien-khac`, CFG, dem, { kiem: kiemMo }), /tên miền khác/);
    assert.equal(trung.filter((t) => t.includes('dich-khac')).length, 0, 'không được tải trang ở tên miền khác');
    const ok = await docTrangWeb(await page.context().newPage(), `${base}/ok-chuyen`, CFG, dem, { kiem: kiemMo });
    assert.match(ok.vanBan, /trang dich/);
  });
});

test('F-13 (hồi quy): trang tự chuyển bằng script hoặc meta refresh sang tên miền khác -> đọc chữ và chụp ảnh đều bị chặn', async () => {
  const { trongTenMien } = await import('../../src/chung/mang-an-toan.mjs');
  await dung(async ({ page, dem, base }) => {
    const kiemMo = async () => ({ ok: true });
    for (const duong of ['/tu-chuyen-js', '/tu-chuyen-meta']) {
      const p = await page.context().newPage();
      // docTrangWeb có thể tự bắt được chuyển hướng giữa chừng (ném lỗi) hoặc trả về trước khi trang chuyển: cả hai đều phải kết thúc bằng chặn
      await docTrangWeb(p, `${base}${duong}`, CFG, dem, { kiem: kiemMo }).catch((e) => assert.match(e.message, /tên miền khác/));
      await p.waitForURL(/localhost/, { timeout: 5000 }); // chắc chắn trang đã tự chuyển
      await assert.rejects(docChiSoTrang(p), /tên miền khác/);
      await assert.rejects(trongTenMien(p, () => p.screenshot()), /tên miền khác/);
    }
  });
});
