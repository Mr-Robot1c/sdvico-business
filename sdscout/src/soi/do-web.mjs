// T-025 — ĐỌC web của một doanh nghiệp MỘT lần (R34, R44, ADR 0004 D4): trang chủ + tối đa 4 trang con chọn theo MỤC ĐÍCH (tuyển dụng, liên hệ, tin tức, hệ thống)
// + một lần tải khổ điện thoại. Trần 5 trang tính cả trang đăng nhập W9 (tối đa 1, chỉ GET, cùng tên miền, robots cho, mở bằng URL đã cắt tham số).
// Không đăng nhập, không điền ô nào, không gửi form, không dò đường dẫn không có liên kết hiển thị trỏ tới. Chữ web là DỮ LIỆU: ở đây không có AI.
import { kiemTraDungKhan, DungKhanError } from '../chung/dung-khan.mjs';
import { diDenTrang } from '../chung/mang-an-toan.mjs';
import { chuanHoaUrl, tenMien } from '../chung/chuan-hoa.mjs';
import { k2TruyCap, kiemChungChi, docChiSoTrang, k4DiDong } from './do-k.mjs';
import { robotsCho } from './doc-trang.mjs';
import { docThuongHieuTho } from './thu-thuong-hieu.mjs';
import { catUrl, coTuKhoa, nhanAnToan } from './suy-w.mjs';

const DUOI_BO = /\.(pdf|jpe?g|png|gif|webp|svg|zip|rar|docx?|xlsx?|mp4|mp3)$/i;
const cung = (a, b) => tenMien(a) === tenMien(b);
const duongDan = (u) => { try { return decodeURIComponent(new URL(u).pathname); } catch { return ''; } };

// Chọn tối đa `toiDa` trang con cùng tên miền, MỖI MỤC ĐÍCH một trang, theo thứ tự ưu tiên của cấu hình ngành. Không có từ khoá khớp → không mở (không dò).
export function chonTrangTheoMucDich(lienKet, trangChu, dsMucDich, toiDa, loaiTru = new Set()) {
  const thay = new Set([catUrl(trangChu)]);
  const chon = [];
  for (const md of dsMucDich) {
    if (chon.length >= toiDa) break;
    for (const l of lienKet) {
      const u = catUrl(l.href, trangChu);
      if (!u || !cung(u, trangChu) || DUOI_BO.test(new URL(u).pathname) || thay.has(u) || loaiTru.has(u)) continue;
      if (coTuKhoa(`${l.hienThi ?? ''} ${duongDan(u)}`, md.tu_khoa)) { thay.add(u); chon.push({ url: u, mucDich: md.muc_dich }); break; }
    }
  }
  return chon;
}

// Ứng viên W9 / W7 trên trang chủ: liên kết HIỂN THỊ mà nhãn hoặc đường dẫn mang nhãn đăng nhập (w9_tu_khoa) hoặc nhãn tra cứu đơn hàng / công nợ (w7_tu_khoa).
// Liên kết trang tuyển dụng không phải ứng viên ("tuyển nhân viên"). URL đã cắt tham số + phần sau dấu thăng.
export function layUngVienDangNhap(lienKet, trangChu, cfgNganh, toiDa = 10) {
  const tuyenDung = (cfgNganh.trang_con_theo_muc_dich ?? []).find((m) => m.muc_dich === 'tuyen_dung')?.tu_khoa ?? [];
  const thay = new Map();
  for (const l of lienKet) {
    const u = catUrl(l.href, trangChu);
    const nhan = String(l.hienThi ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!u || thay.has(u)) continue;
    const chu = `${nhan} ${duongDan(u)}`;
    if (coTuKhoa(chu, tuyenDung)) continue;
    const laW7 = !!coTuKhoa(chu, cfgNganh.w7_tu_khoa ?? []);
    if (!laW7 && !coTuKhoa(chu, cfgNganh.w9_tu_khoa ?? [])) continue;
    thay.set(u, { nhan: nhanAnToan(nhan || duongDan(u), u), url: u, cungMien: cung(u, trangChu), laW7, robotsCho: null, daMo: false, coMatKhau: false });
    if (thay.size >= toiDa) break;
  }
  return [...thay.values()];
}

async function docMotTrang(page, kq, mucDich) {
  const c = await docChiSoTrang(page);
  const matKhau = await page.locator('input[type=password]').count();
  return { url: kq.url, mucDich, vanBan: c.vanBan, lienKet: c.lienKet, nutHienThi: c.nutHienThi, formAction: c.formAction, scriptSrc: c.scriptSrc, iframeSrc: c.iframeSrc, coMatKhau: matKhau > 0 };
}

/**
 * E: { pool, cfg, cfgNganh, cfgDiem, nhip, kiem, tb, mang, tlsOpts, luotId }. Trả:
 *  { trangThai: 'doc_duoc', doc } | { trangThai: 'khong_truy_cap' } | { trangThai: 'cho_thu_lai', lyDo }  (lanTruoc = số lần đã thử trước, 0 hoặc 1)
 * doc: { webUrl, trangChu, chungChi, diDong, giayTai, trang: [...], dangNhap: { ungVien } }
 */
export async function docWeb(E, { webUrl, lanTruoc = 0, log = async () => {} }) {
  const { pool, cfg, cfgNganh, nhip, kiem, tb } = E;
  const dg = cfg.danh_gia;
  const thoiGian = dg.k2_timeout_giay * 1000;
  const web = chuanHoaUrl(webUrl);
  const boNhoRobots = new Map();
  const ctxs = [];
  const mo = async (loai) => { const c = await tb.taoNguCanh(loai); ctxs.push(c.ctx); return c; };
  const thatBai = async (lyDo) => (lanTruoc < 1 ? { trangThai: 'cho_thu_lai', lyDo } : { trangThai: 'khong_truy_cap' });
  try {
    const an = await kiem(web);
    if (!an.ok) {
      await log('web_bo_qua', `web không cho phép mở (${an.ly_do})`, { url: web }, 'canh_bao');
      return /phân giải/.test(an.ly_do ?? '') ? thatBai(an.ly_do) : { trangThai: 'khong_truy_cap' }; // lý do vĩnh viễn (IP nội bộ, cổng lạ): kết luận ngay
    }
    const d = await mo('may_tinh');
    const page = await d.ctx.newPage();
    page.setDefaultTimeout(thoiGian);
    await kiemTraDungKhan(pool);
    await nhip.cho(web);
    await log('mo_trang', 'trang chủ (máy tính)', { url: web, loai: 'trang_chu' });
    const r2 = await k2TruyCap(page, d.dem, web, { timeoutMs: thoiGian, kiem });
    if (r2.ket_qua !== 'dat') { await log('k2_hong', 'trang chủ không mở được', { url: web, status: r2.status, loi: r2.loi }, 'canh_bao'); return thatBai(r2.loi ?? `HTTP ${r2.status}`); }
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    const goc = r2.urlCuoi;
    const trangChu = await docMotTrang(page, { url: goc }, 'trang_chu');
    const trang = [trangChu];
    const thuongHieuTho = await docThuongHieuTho(page, cfg.thuong_hieu).catch((e) => { if (e instanceof DungKhanError) throw e; return null; }); // F-003: một lần evaluate, không mở thêm trang

    // Ứng viên đăng nhập quyết định trước, để giữ chỗ trong trần 5 trang.
    const ungVien = layUngVienDangNhap(trangChu.lienKet, goc, cfgNganh);
    for (const u of ungVien) u.robotsCho = u.cungMien ? await robotsCho(u.url, { kiem, boNho: boNhoRobots, ...E.mang }) : false;
    const duocMo = ungVien.find((u) => u.cungMien && u.robotsCho);
    const choCon = Math.max(0, dg.tran_trang_con - (duocMo ? 1 : 0));
    for (const { url, mucDich } of chonTrangTheoMucDich(trangChu.lienKet, goc, cfgNganh.trang_con_theo_muc_dich ?? [], choCon, new Set(duocMo ? [duocMo.url] : []))) {
      if (!(await robotsCho(url, { kiem, boNho: boNhoRobots, ...E.mang }))) { await log('robots_cam', 'trang bị robots.txt cấm, không mở', { url }); continue; }
      await kiemTraDungKhan(pool);
      await nhip.cho(url);
      try {
        await log('mo_trang', `trang con (${mucDich})`, { url, loai: mucDich });
        const kq = await diDenTrang(page, d.dem, url, { waitUntil: 'domcontentloaded', timeout: thoiGian }, { kiem, cungTenMien: true });
        if (!(kq.response && kq.response.status() >= 200 && kq.response.status() < 300)) continue;
        await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
        trang.push(await docMotTrang(page, kq, mucDich));
      } catch (e) {
        if (e instanceof DungKhanError) throw e;
        await log('trang_con_loi', `không đọc được trang con (${String(e.message).split('\n')[0].slice(0, 100)})`, { url }, 'canh_bao');
      }
    }
    if (duocMo) { // W9: đúng MỘT trang, chỉ GET, URL đã cắt tham số; không điền, không bấm
      await kiemTraDungKhan(pool);
      await nhip.cho(duocMo.url);
      try {
        await log('mo_trang', 'trang đăng nhập (W9, chỉ GET)', { url: duocMo.url, loai: 'dang_nhap' });
        const kq = await diDenTrang(page, d.dem, duocMo.url, { waitUntil: 'domcontentloaded', timeout: thoiGian }, { kiem, cungTenMien: true });
        await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
        if (kq.response && kq.response.status() < 400) {
          const t = await docMotTrang(page, kq, 'dang_nhap');
          duocMo.daMo = true;
          duocMo.coMatKhau = t.coMatKhau || /\/(login|dang-?nhap|signin)\b/i.test(new URL(kq.url).pathname);
          if (!duocMo.coMatKhau) trang.push({ ...t, vanBan: t.vanBan }); // không phải trang đăng nhập: là trang thường đã mở
        }
      } catch (e) {
        if (e instanceof DungKhanError) throw e;
        await log('dang_nhap_loi', 'không đọc được trang đăng nhập', { url: duocMo.url }, 'canh_bao');
      }
    }
    // Khổ điện thoại: MỘT lần tải, ngữ cảnh mới (chưa có bộ nhớ đệm) → W3 + W4
    let diDong = null, giayTai = null;
    // Khoá riêng cho phép đo W4 (T-031): chỉ MỘT lần tải khổ điện thoại tại một thời điểm trong cả máy, để thời gian tải không bị méo vì các luồng khác. Không khoá thì chạy thẳng.
    await (E.khoaW4 ?? ((f) => f()))(async () => {
    try {
      const m = await mo('dien_thoai');
      const pm = await m.ctx.newPage();
      pm.setDefaultTimeout(thoiGian);
      await nhip.cho(goc);
      await log('mo_trang', 'trang chủ (điện thoại)', { url: goc, loai: 'dien_thoai' });
      await diDenTrang(pm, m.dem, goc, { waitUntil: 'load', timeout: thoiGian }, { kiem, cungTenMien: true });
      await pm.waitForTimeout(400);
      const cm = await docChiSoTrang(pm, { toiDaKyTu: 1000 });
      diDong = { coViewport: cm.coViewport, scrollWidth: cm.scrollWidth };
      if (k4DiDong(cm) === 'chua_do_duoc') diDong = null;
      giayTai = cm.loadEventEnd > 0 ? Math.round(cm.loadEventEnd / 100) / 10 : null;
    } catch (e) {
      if (e instanceof DungKhanError) throw e;
      if (/Timeout/i.test(e.message)) giayTai = dg.k2_timeout_giay; // tải quá thời gian = quá ngưỡng, không phải "không đo được"
      await log('dien_thoai_loi', 'không đo được khổ điện thoại', { loi: String(e.message).split('\n')[0].slice(0, 100) }, 'canh_bao');
    }
    });
    // W2: HTTPS hợp lệ (không đòi http chuyển sang https). Trang cuối là http:// → không có HTTPS.
    let chungChi = null;
    const urlCuoi = new URL(goc);
    if (urlCuoi.protocol === 'https:') { const cc = await kiemChungChi(urlCuoi.hostname, E.tlsOpts?.tls ?? E.mang ?? {}); chungChi = cc.hopLe; }
    else chungChi = false;
    return { trangThai: 'doc_duoc', doc: { webUrl: web, trangChu: goc, chungChi, diDong, giayTai, trang, dangNhap: { ungVien }, thuongHieuTho } };
  } finally {
    for (const c of ctxs) await c.close().catch(() => {});
  }
}
