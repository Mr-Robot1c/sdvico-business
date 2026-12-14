// Chrome thật qua Playwright (channel chrome, có giao diện). Tiền lệ: sdvico-automation browser-runner.js.
// Maps: hồ sơ bền riêng SCOUT_DATA_DIR/chrome-maps, KHÔNG đăng nhập Google. Web cơ sở: trình duyệt riêng, không dính hồ sơ Maps.
// Không proxy, không giải captcha, không giả dấu vân tay.
import { dungThuMuc, moiTruongSach } from './env.mjs';
import { kiemTraDungKhan } from './dung-khan.mjs';
import { chanMangNoiBo } from './mang-an-toan.mjs';

// Số giây ngẫu nhiên trong [nho, lon] (rnd tiêm được để test)
export function khoangNgauNhien([nho, lon], rnd = Math.random) {
  return nho + rnd() * (lon - nho);
}

export function nghiNgauNhien(khoang) {
  const ms = Math.round(khoangNgauNhien(khoang) * 1000);
  return new Promise((r) => setTimeout(r, ms));
}

export async function moChromeMaps(cfgScout) {
  const { chromium } = await import('playwright');
  const hoSo = dungThuMuc('chrome-maps');
  const m = cfgScout.maps;
  const ctx = await chromium.launchPersistentContext(hoSo, {
    channel: 'chrome',
    headless: false,
    chromiumSandbox: true, // F-11: Playwright mặc định thêm --no-sandbox; bật lại sandbox của Chrome
    env: moiTruongSach(),
    locale: 'vi-VN',
    timezoneId: cfgScout.mui_gio,
    viewport: { width: m.cua_so.rong, height: m.cua_so.cao }
  });
  const page = ctx.pages()[0] || (await ctx.newPage());
  page.setDefaultTimeout(m.cho_trang_giay * 1000);
  return { ctx, page };
}

// Trình duyệt riêng cho web cơ sở, mở khi cần; chặn mạng nội bộ (R32).
export async function moChromeWeb(cfgScout) {
  const { chromium } = await import('playwright');
  // nợ: Chrome tự phân giải tên miền khi nối nên địa chỉ có thể đổi giữa lần kiểm (route/diDenTrang) và lần nối (DNS rebinding, chỉ với kẻ điều khiển DNS của web cơ sở); K3/robots.txt/layRobots ĐÃ ghim IP lúc nối (mang-ghim.mjs), phần Chrome thì chưa;
  //   nâng cấp khi chủ + ba-expert + security-expert sửa AC-84 (đang cấm khai proxy) cho phép proxy loopback dungProxyGhim() của mang-ghim.mjs (đã viết + test, chưa nối): launch({proxy}) + chanMangNoiBo({proxyGhim:true}).
  const browser = await chromium.launch({ channel: 'chrome', headless: false, chromiumSandbox: true, env: moiTruongSach() });
  const ctx = await browser.newContext({ locale: 'vi-VN', timezoneId: cfgScout.mui_gio, viewport: { width: 1280, height: 800 } });
  const dem = await chanMangNoiBo(ctx);
  ctx.setDefaultTimeout(cfgScout.web_co_so.timeout_giay * 1000);
  return { browser, ctx, dem };
}

// Soi web: một trình duyệt Chrome thật riêng (KHÔNG dùng hồ sơ Maps); mỗi doanh nghiệp mở ngữ cảnh mới (không cookie, không bộ nhớ đệm).
export async function moChromeSoi(cfgScout) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ channel: 'chrome', headless: cfgScout.danh_gia.hien_cua_so === false, chromiumSandbox: true, env: moiTruongSach() });
  return { browser };
}

// Mọi thao tác trình duyệt đi qua đây: kiểm dừng khẩn trước.
export async function truocThaoTac(db) {
  await kiemTraDungKhan(db);
}
