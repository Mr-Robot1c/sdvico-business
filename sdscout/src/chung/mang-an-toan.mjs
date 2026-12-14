// R32: trình duyệt cào web cơ sở chỉ tới địa chỉ IP công cộng, http/https cổng 80/443.
// Kiểm sau khi phân giải tên miền. PHẠM VI THỰC TẾ (review 31 F-6): route của Playwright thấy yêu cầu đầu tiên của mỗi tài nguyên,
// KHÔNG thấy các chặng chuyển hướng HTTP do trình duyệt tự theo và KHÔNG thấy WebSocket. Vì vậy:
//  - điều hướng trang (document): chặn ở đây, KHÔNG để trình duyệt tự theo 3xx — ghi đích vào dem.chuyenHuong và huỷ; hàm diDenTrang() kiểm đích rồi mới đi tiếp từng chặng;
//  - WebSocket: đóng hết;
//  - tài nguyên con (ảnh/script/css/fetch): chỉ kiểm URL gốc; chặng chuyển hướng của tài nguyên con CHƯA kiểm (nợ: chỉ là GET mù, nội dung không đọc được).
import dns from 'node:dns/promises';
import net from 'node:net';

function v4(ip) {
  const [a, b, c] = ip.split('.').map(Number);
  if (a === 0 || a === 10 || a === 127) return false;
  if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT
  if (a === 169 && b === 254) return false; // link-local
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 192 && b === 0 && c === 0) return false;
  if (a === 198 && (b === 18 || b === 19)) return false;
  if (a >= 224) return false; // multicast + dự phòng + broadcast
  return true;
}

export function laIpCongCong(ip) {
  const loai = net.isIP(ip);
  if (loai === 4) return v4(ip);
  if (loai !== 6) return false;
  const s = ip.toLowerCase();
  if (s === '::' || s === '::1') return false;
  // F-6: IPv6 chỉ cho dải unicast toàn cầu 2000::/3. Mọi dạng khác (::1, ::, fc00::/7, fe80::/10, ff00::/8, ::ffff:v4, 64:ff9b::/96…) bị chặn.
  const dau = parseInt(s.split(':')[0] || '0', 16);
  if ((dau & 0xe000) !== 0x2000) return false;
  if (dau === 0x2002 || dau === 0x3fff) return false; // 6to4 (nhúng được IPv4 nội bộ) và 3fff::/20 (tài liệu, RFC 9637)
  if (dau === 0x2001) { // 2001::/16: chặn Teredo (2001:0::/32), tài liệu (2001:db8::/32), ORCHID/benchmarking
    const hai = parseInt(s.split(':')[1] || '0', 16);
    if (hai === 0 || hai === 0xdb8 || (hai >= 0x10 && hai <= 0x2f) || hai === 0x2) return false;
  }
  return true;
}

// Trả { ok, ly_do }. lookup tiêm được để test.
export async function kiemTraUrlCongCong(url, lookup = (h) => dns.lookup(h, { all: true })) {
  let u;
  try { u = new URL(url); } catch { return { ok: false, ly_do: 'URL không hợp lệ' }; }
  if (!/^https?:$/.test(u.protocol)) return { ok: false, ly_do: `giao thức ${u.protocol} không cho phép` };
  const cong = u.port || (u.protocol === 'https:' ? '443' : '80');
  if (cong !== '80' && cong !== '443') return { ok: false, ly_do: `cổng ${cong} không cho phép` };
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) return laIpCongCong(host) ? { ok: true } : { ok: false, ly_do: 'IP không công cộng' };
  let dc;
  try { dc = await lookup(host); } catch { return { ok: false, ly_do: 'không phân giải được tên miền' }; }
  if (!dc.length || !dc.every((d) => laIpCongCong(d.address))) return { ok: false, ly_do: 'tên miền trỏ tới IP không công cộng' };
  return { ok: true };
}

// Gắn vào ngữ cảnh Playwright: huỷ mọi yêu cầu không qua kiểm, không theo chuyển hướng của trang, đóng WebSocket.
// opts.proxyGhim: xem trên. Không có proxy thì giới hạn CÒN LẠI: route.fetch/Chrome phân giải lại tên miền sau lần kiểm (DNS rebinding); dùng proxyGhim để bịt.
// Trả về đối tượng đếm { biChan, chuyenHuong } (chuyenHuong = đích 3xx gần nhất vừa bị giữ lại, null nếu không có).
// opts.kiem (tiêm được để test): (url) => Promise<{ok, ly_do}>.
export async function chanMangNoiBo(context, lookup, { kiem = (u) => kiemTraUrlCongCong(u, lookup), proxyGhim = false } = {}) {
  const dem = { biChan: 0, chuyenHuong: null, wsBiDong: 0 };
  const nho = new Map();
  const kiemCoNho = async (url) => {
    const host = new URL(url).host;
    let kq = nho.get(host);
    if (!kq || kq.het < Date.now()) {
      kq = { ...(await kiem(url)), het: Date.now() + 60_000 };
      nho.set(host, kq);
    }
    return kq;
  };
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = req.url();
    if (/^(data|blob|about):/.test(url)) return route.continue();
    try { new URL(url); } catch { dem.biChan++; return route.abort('blockedbyclient'); }
    if (!(await kiemCoNho(url)).ok) { dem.biChan++; return route.abort('blockedbyclient'); }
    // proxyGhim: Chrome đi qua dungProxyGhim() (mang-ghim.mjs) nên MỌI chặng (3xx, tài nguyên con, iframe, XHR) đã được kiểm lúc nối; không cần tự lấy trang
    if (proxyGhim || !req.isNavigationRequest()) return route.continue();
    // Điều hướng trang: tự lấy với maxRedirects 0 để không có chặng nào đi mà chưa qua kiểm.
    let rs;
    try { rs = await route.fetch({ maxRedirects: 0 }); } catch { return route.abort('failed'); }
    const dich = rs.headers().location;
    if (rs.status() >= 300 && rs.status() < 400 && dich) {
      if (!req.frame().parentFrame()) { // chỉ khung chính; iframe bị huỷ, không điều khiển được bước đi của trang
        try { dem.chuyenHuong = new URL(dich, url).href; } catch { dem.chuyenHuong = 'khong-hop-le:'; }
      }
      return route.abort('blockedbyclient');
    }
    return route.fulfill({ response: rs });
  });
  await context.routeWebSocket(/.*/, (ws) => { dem.wsBiDong++; ws.close(); });
  return dem;
}

// Đi tới url, theo chuyển hướng TỪNG CHẶNG: mỗi đích phải qua kiem() trước khi trình duyệt được phép tới. Trả { response, url, chuoi }.
// Ném Error nếu một chặng không qua kiểm (nội dung trang không được dùng).
// cungTenMien (R21): mọi chặng và trang cuối phải cùng tên miền (bỏ "www.") với `url` ban đầu = tên miền cơ sở đã khai trên Maps. Chuyển sang tên miền khác -> ném lỗi, KHÔNG tải và KHÔNG đọc nội dung từ đó.
const mienCua = (u) => { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ''); } catch { return null; } };
// F-13: trang tự chuyển bằng script/meta refresh (không qua route 3xx) cũng phải bị chặn. diDenTrang ghi tên miền được phép lên page; MỌI chỗ đọc chữ / chụp ảnh
// phải đi qua trongTenMien(page, fn): so page.url() với tên miền đã khai ngay TRƯỚC và ngay SAU khi đọc; lệch thì ném lỗi và bỏ kết quả.
const mienDuocPhep = new WeakMap();
export function canhTenMien(page) {
  const mien = mienDuocPhep.get(page);
  if (!mien) return;
  const u = page.url();
  if (/^https?:/.test(u) && mienCua(u) !== mien) throw new Error('trang đã chuyển sang tên miền khác tên miền đã khai (R21)');
}
export async function trongTenMien(page, fn) {
  canhTenMien(page);
  const kq = await fn();
  canhTenMien(page);
  return kq;
}
export async function diDenTrang(page, dem, url, gotoOpts = {}, { toiDaChang = 5, kiem = (u) => kiemTraUrlCongCong(u), cungTenMien = false } = {}) {
  const mienGoc = mienCua(url);
  if (cungTenMien) mienDuocPhep.set(page, mienGoc); else mienDuocPhep.delete(page);
  const khacMien = (u) => cungTenMien && /^https?:/.test(u) && mienCua(u) !== mienGoc;
  const chuoi = [url];
  let hienTai = url;
  for (let i = 0; ; i++) {
    dem.chuyenHuong = null;
    let response = null;
    try {
      response = await page.goto(hienTai, gotoOpts);
    } catch (e) {
      if (!dem.chuyenHuong) throw e; // lỗi thật, không phải chặng chuyển hướng bị giữ
    }
    if (!dem.chuyenHuong) {
      const cuoi = page.url();
      // phòng thủ thêm: URL cuối và mọi chặng trình duyệt đã tự theo (không nên có) đều phải qua kiểm
      for (let r = response?.request(); r; r = r.redirectedFrom()) {
        if (khacMien(r.url())) throw new Error('chuyển hướng sang tên miền khác tên miền đã khai (R21)');
        if (/^https?:/.test(r.url()) && !(await kiem(r.url())).ok) throw new Error('trang cuối hoặc một chặng chuyển hướng nằm ngoài địa chỉ cho phép');
      }
      if (khacMien(cuoi)) throw new Error('trang cuối thuộc tên miền khác tên miền đã khai (R21)');
      if (/^https?:/.test(cuoi) && !(await kiem(cuoi)).ok) throw new Error('trang cuối nằm ngoài địa chỉ cho phép');
      return { response, url: cuoi, chuoi };
    }
    const dich = dem.chuyenHuong;
    if (khacMien(dich)) { dem.biChan++; throw new Error('chuyển hướng sang tên miền khác tên miền đã khai (R21)'); }
    if (i >= toiDaChang) throw new Error(`quá ${toiDaChang} chặng chuyển hướng`);
    const kq = /^https?:/.test(dich) ? await kiem(dich) : { ok: false, ly_do: 'đích không hợp lệ' };
    if (!kq.ok) { dem.biChan++; throw new Error(`chuyển hướng tới địa chỉ không cho phép (${kq.ly_do})`); }
    chuoi.push(dich);
    hienTai = dich;
    // chặng bị giữ làm Chrome dựng trang lỗi; đợi nó xong rồi mới đi tiếp, tránh đua với lần điều hướng kế
    await page.waitForURL(/^chrome-error:/, { timeout: 3000, waitUntil: 'commit' }).catch(() => {});
  }
}
