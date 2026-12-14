// Phép đo web dùng cho W2–W4 (spec 32 §6.2): K2 truy cập, chứng chỉ HTTPS, khổ điện thoại, đọc chỉ số trang đã dựng. Bộ K1–K7 cũ đã gỡ (QD-030).
import tls from 'node:tls';
import net from 'node:net';
import { diDenTrang, trongTenMien, laIpCongCong } from '../chung/mang-an-toan.mjs';
import { lookupGhim } from '../chung/mang-ghim.mjs';

// Đọc mọi chỉ số cần cho K4–K7 từ MỘT trang đã dựng. Chỉ nội dung HIỂN THỊ (innerText, liên kết nhìn thấy): chữ ẩn không tính (AC-74).
export async function docChiSoTrang(page, { toiDaKyTu = 200_000 } = {}) {
  return trongTenMien(page, () => page.evaluate((toiDa) => {
    const hien = (e) => e.checkVisibility?.({ checkVisibilityCSS: true }) ?? true;
    const nav = performance.getEntriesByType('navigation')[0];
    return {
      vanBan: (document.body?.innerText ?? '').slice(0, toiDa),
      lienKet: [...document.querySelectorAll('a[href]')].filter(hien).map((a) => ({ href: a.href, hienThi: (a.innerText || a.getAttribute('aria-label') || '').slice(0, 80) })),
      nutHienThi: [...document.querySelectorAll('button, input[type=submit], input[type=button], [role=button]')].filter(hien).map((e) => (e.innerText || e.value || '').slice(0, 80)),
      formAction: [...document.querySelectorAll('form[action]')].map((f) => f.getAttribute('action')),
      scriptSrc: [...document.querySelectorAll('script[src]')].map((s) => s.src),
      iframeSrc: [...document.querySelectorAll('iframe[src]')].map((s) => s.src),
      coViewport: !!document.querySelector('meta[name="viewport" i]'),
      scrollWidth: document.documentElement.scrollWidth,
      loadEventEnd: nav ? nav.loadEventEnd : 0
    };
  }, toiDaKyTu));
}

// K2: trang chủ trả 2xx sau chuyển hướng (từng chặng qua kiểm R32) trong ≤ timeoutMs. Trả { ket_qua, giay, status, urlCuoi, loi }.
export async function k2TruyCap(page, dem, url, { timeoutMs = 15000, kiem } = {}) {
  const t0 = Date.now();
  try {
    const kq = await diDenTrang(page, dem, url, { waitUntil: 'domcontentloaded', timeout: timeoutMs }, { cungTenMien: true, ...(kiem ? { kiem } : {}) }); // R21
    const status = kq.response?.status() ?? 0;
    const giay = Math.round((Date.now() - t0) / 100) / 10;
    return { ket_qua: status >= 200 && status < 300 && giay <= timeoutMs / 1000 ? 'dat' : 'khong_dat', giay, status, urlCuoi: kq.url, loi: null };
  } catch (e) {
    return { ket_qua: 'khong_dat', giay: Math.round((Date.now() - t0) / 100) / 10, status: 0, urlCuoi: null, loi: String(e.message).split('\n')[0].slice(0, 120) };
  }
}

// Chứng chỉ HTTPS hợp lệ (node:tls, rejectUnauthorized). ca: tiêm để test với chứng chỉ tự ký cục bộ.
// F-6: địa chỉ được kiểm NGAY LÚC NỐI (lookupGhim) và kết nối dùng đúng địa chỉ đó; IP literal kiểm riêng. lookup/laIp tiêm được để test.
export function kiemChungChi(host, { cong = 443, ca, timeoutMs = 10000, lookup, laIp = laIpCongCong } = {}) {
  if (net.isIP(host) && !laIp(host)) return Promise.resolve({ hopLe: false, loi: 'ESCOUTBLOCK' });
  return new Promise((resolve) => {
    const s = tls.connect({ host, port: cong, servername: net.isIP(host) ? undefined : host, rejectUnauthorized: true, ca, timeout: timeoutMs, lookup: lookupGhim({ lookup, laIp }) }, () => {
      const ok = s.authorized;
      s.end();
      resolve({ hopLe: ok, loi: ok ? null : String(s.authorizationError) });
    });
    s.on('timeout', () => { s.destroy(); resolve({ hopLe: null, loi: 'timeout' }); });
    s.on('error', (e) => resolve({ hopLe: false, loi: e.code ?? e.message }));
  });
}

// K4 (khổ 390 px): có khai báo viewport VÀ không tràn ngang.
export function k4DiDong(chiSo, rong = 390) {
  if (chiSo == null || chiSo.scrollWidth == null) return 'chua_do_duoc';
  return chiSo.coViewport && chiSo.scrollWidth <= rong ? 'dat' : 'khong_dat';
}
