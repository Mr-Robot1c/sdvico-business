// CHẠY TAY (không nằm trong npm test): chụp HTML Maps thật làm fixture cho tests/fixtures/maps/.
// Dùng khi Google đổi giao diện và bộ đọc gãy. Cùng nhịp chậm như Agent 1; gặp chặn thì dừng.
//   node tests/e2e/chup-fixture-maps.mjs [thư-mục-ra] ["tên + địa chỉ cơ sở cần chụp riêng"]
// Chỉ giữ phần danh sách / bảng chi tiết, bỏ script/style và các khối đánh giá của người dùng (tên người đánh giá không lưu, ba-spec §6.1).
import { writeFileSync, mkdirSync } from 'node:fs';
import { napScout } from '../../src/chung/cau-hinh.mjs';
import { napEnv } from '../../src/chung/env.mjs';
import { moChromeMaps, nghiNgauNhien } from '../../src/chung/trinh-duyet.mjs';
import { phatHienBiChan } from '../../src/tim/bi-chan.mjs';

napEnv();
const ra = process.argv[2] || 'tests/fixtures/maps';
const rieng = process.argv[3];
mkdirSync(ra, { recursive: true });
const cfg = napScout();
const { ctx, page } = await moChromeMaps(cfg);

async function kiemBiChan() {
  const ly = phatHienBiChan({
    url: page.url(),
    tieuDe: await page.title(),
    vanBan: await page.evaluate(() => document.body.innerText.slice(0, 3000)),
    coKhungCaptcha: (await page.locator('iframe[src*="recaptcha"], .g-recaptcha').count()) > 0
  });
  if (ly) throw new Error(`Bị chặn khi chụp fixture: ${ly}. Dừng.`);
}

// F-12: fixture KHÔNG được chứa SĐT/email thật -> thay bằng số/email giả cùng định dạng (cùng số thật = cùng số giả). Chạy ở phía Node trên mọi HTML trước khi ghi.
const ban = new Map();
const giaDoi = (s) => s.replace(/(?<![\w.,\-])(\+?84|0)((?:[ .\-]?\d){8,10})(?!\d)/g, (t, a, b) => {
  const so = (a.replace('+', '') === '84' ? '0' : a) + b.replace(/\D/g, '');
  if (so.length !== 10 && so.length !== 11) return t;
  if (!ban.has(so)) ban.set(so, so.length === 11 ? '0280000' + String(10000 + ban.size).slice(1) : '090' + String(1000000 + ban.size).slice(1));
  const gia = ban.get(so);
  const cong = t.startsWith('+84');
  let k = cong ? 1 : 0, out = cong ? '+84' : '';
  for (const ch of cong ? t.slice(3) : t) out += /\d/.test(ch) ? gia[k++] ?? ch : ch;
  return out;
});
const giaEmail = (s) => s.replace(/[A-Za-z0-9._%+\-]+@[A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)+/g, 'mau@vi-du.test');
const lamSachChu = (html) => giaEmail(giaDoi(html));

const lamSach = () => {
  const r = (document.querySelector('div[role="main"]') || document.body).cloneNode(true);
  r.querySelectorAll('script, style, noscript, [data-review-id], img, canvas').forEach((e) => e.remove());
  return r.outerHTML;
};

try {
  const q = encodeURIComponent('nha khoa');
  await page.goto(`https://www.google.com/maps/search/${q}/@10.7790,106.6812,17z?hl=vi`);
  await page.waitForSelector('div[role="feed"]', { timeout: 30000 });
  await kiemBiChan();
  for (let i = 0; i < 3; i++) {
    await nghiNgauNhien(cfg.maps.cuon_buoc_giay);
    await page.evaluate(() => { const f = document.querySelector('div[role="feed"]'); f.scrollTo(0, f.scrollHeight); });
  }
  const danhSach = await page.evaluate(() => {
    const f = document.querySelector('div[role="feed"]').cloneNode(true);
    f.querySelectorAll('script, style, img').forEach((e) => e.remove());
    return f.outerHTML;
  });
  writeFileSync(`${ra}/danh-sach-nha-khoa.html`, `<!-- chụp ${new Date().toISOString()} từ ${page.url()} -->\n${lamSachChu(danhSach)}`);
  const href = await page.evaluate(() => document.querySelector('div[role="feed"] a[href*="/maps/place/"]')?.href);
  console.log('Đã lưu danh-sach-nha-khoa.html; thẻ đầu:', href ? 'có' : 'không có');

  if (href) {
    await nghiNgauNhien([30, 60]);
    await page.goto(href);
    await page.waitForSelector('h1', { timeout: 30000 });
    await kiemBiChan();
    await nghiNgauNhien([3, 5]);
    writeFileSync(`${ra}/chi-tiet-mau.html`, `<!-- chụp ${new Date().toISOString()} từ ${page.url()} -->\n${lamSachChu(await page.evaluate(lamSach))}`);
    console.log('Đã lưu chi-tiet-mau.html');
  }

  if (rieng) {
    await nghiNgauNhien([30, 60]);
    await page.goto(`https://www.google.com/maps/search/${encodeURIComponent(rieng)}/?hl=vi`);
    await page.waitForSelector('h1, div[role="feed"]', { timeout: 30000 });
    await kiemBiChan();
    if (await page.locator('div[role="feed"]').count()) {
      const h = await page.evaluate(() => document.querySelector('div[role="feed"] a[href*="/maps/place/"]')?.href);
      await nghiNgauNhien([5, 10]);
      await page.goto(h);
      await page.waitForSelector('h1');
    }
    await nghiNgauNhien([3, 5]);
    writeFileSync(`${ra}/chi-tiet-rieng.html`, `<!-- chụp ${new Date().toISOString()} từ ${page.url()} -->\n${lamSachChu(await page.evaluate(lamSach))}`);
    console.log('Đã lưu chi-tiet-rieng.html');
  }
} finally {
  await ctx.close();
}
