// Agent 1: điều phối một lần chạy `scout chay tim` (≤ toiDaPhut). Trạng thái ô / cơ sở trong DB là hàng đợi (ADR 0001 mục 4).
import { mkdirSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { giaoDich } from '../chung/db.mjs';
import { napScout, napNganh, napKhuVuc } from '../chung/cau-hinh.mjs';
import { canBiMat, thuMucDuLieu } from '../chung/env.mjs';
import { ghiNhatKy } from '../chung/nhat-ky.mjs';
import { DungKhanError, kiemTraDungKhan } from '../chung/dung-khan.mjs';
import { trongKhungGio } from '../chung/gio-vn.mjs';
import { moChromeMaps, nghiNgauNhien, khoangNgauNhien } from '../chung/trinh-duyet.mjs';
import { dungTheoLoiSuat, nenChiaO } from './loi-suat.mjs';
import { chuanHoaSdt, loaiLienHeSdt } from '../chung/chuan-hoa.mjs';
import { tamO } from '../chung/hinh-hoc.mjs';
import { BiChanError, phatHienBiChan } from './bi-chan.mjs';
import { docTheDanhSach, docChiTiet, thayCuoiDanhSach, docLinkMaps } from './doc-maps.mjs';
import { chiaOCon, luuTheDanhSach, luuChiTiet, demNhatKy, loaiNeuNgoaiNganh, demCoSoCuaLuot, dungNhomNeuHetLoiSuat, oKeTiep, khepQuetLuotScout } from './luu.mjs';
import { moLanChay, dongLanChay, ghiLanNghiNgay } from '../chung/lan-chay.mjs';
import { coSoChoChiTiet } from './bac-uu-tien.mjs';
import { congBiChan } from './cong-bi-chan.mjs';

const GUI = 'tim';
const ngu = (ms) => new Promise((r) => setTimeout(r, ms));

export function urlTimKiem(tuKhoa, o, hl, zoom) {
  const { lat, lng } = tamO({ latS: o.lat_s, latN: o.lat_n, lngW: o.lng_w, lngE: o.lng_e });
  return `https://www.google.com/maps/search/${encodeURIComponent(tuKhoa)}/@${lat.toFixed(6)},${lng.toFixed(6)},${zoom}z?hl=${hl}`;
}

async function kiemBiChan(page, luotId, db) {
  const ly = phatHienBiChan({
    url: page.url(),
    tieuDe: await page.title().catch(() => ''),
    vanBan: await page.evaluate(() => document.body?.innerText.slice(0, 3000) ?? '').catch(() => ''),
    coKhungCaptcha: (await page.locator('iframe[src*="recaptcha"], .g-recaptcha').count().catch(() => 0)) > 0
  });
  if (!ly) return;
  let anh = null;
  try {
    const thu = join(thuMucDuLieu(), 'anh-loi');
    mkdirSync(thu, { recursive: true, mode: 0o700 });
    chmodSync(thu, 0o700);
    anh = join(thu, `bi-chan-luot${luotId}-${Date.now()}.png`);
    await page.screenshot({ path: anh });
  } catch { anh = null; }
  throw new BiChanError(ly, anh);
}

// Cuộn khung kết quả tới cuối / đủ bước; trả về html khung + cờ.
async function cuonVaDoc(page, cfg, db, luotId) {
  const m = cfg.maps;
  let truoc = -1, dungYen = 0, cuoi = false, n = 0;
  for (let b = 0; b < m.cuon_toi_da_buoc; b++) {
    await kiemTraDungKhan(db);
    const t = await page.evaluate(() => {
      const f = document.querySelector('div[role="feed"]');
      if (!f) return { n: 0, cuoi: false };
      f.scrollTo(0, f.scrollHeight);
      return { n: f.querySelectorAll('a.hfpxzc').length, cuoi: /Bạn đã xem hết danh sách này|You['’]ve reached the end of the list/i.test(f.textContent) };
    });
    n = t.n; cuoi = t.cuoi;
    if (cuoi) break;
    dungYen = n === truoc ? dungYen + 1 : 0;
    if (dungYen >= m.cuon_khong_tang_toi_da) break;
    truoc = n;
    await nghiNgauNhien(m.cuon_buoc_giay);
    await kiemBiChan(page, luotId, db);
  }
  const html = await page.evaluate(() => document.querySelector('div[role="feed"]')?.outerHTML ?? '');
  return { html, cuoi: cuoi || thayCuoiDanhSach(html) };
}

async function quetO(ctxChay, o) {
  const { pool, page, cfg, cfgNganh, cfgKhuVuc, luot } = ctxChay;
  const m = cfg.maps;
  await kiemTraDungKhan(pool);
  const url = urlTimKiem(o.tu_khoa, o, m.hl, o.zoom);
  await ghiNhatKy(pool, { luotId: luot.id, agent: GUI, loai: 'truy_van', noiDung: `ô ${o.o_ma} (id ${o.id}) zoom ${o.zoom}` });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  let coFeed = true;
  try {
    await page.waitForSelector('div[role="feed"], h1.DUwDvf', { timeout: m.cho_trang_giay * 1000 });
  } catch { coFeed = false; }
  await kiemBiChan(page, luot.id, pool);
  let theDS = [];
  let cuoi = true;
  if (await page.locator('div[role="feed"]').count()) {
    const r = await cuonVaDoc(page, cfg, pool, luot.id);
    theDS = docTheDanhSach(r.html);
    cuoi = r.cuoi;
  } else if (/\/maps\/place\//.test(page.url())) { // chỉ một kết quả: Maps vào thẳng trang địa điểm
    const lk = docLinkMaps(page.url());
    const ct = docChiTiet(await page.content());
    if (lk.ma && ct.docDuoc) theDS = [{ ma: lk.ma, placeId: lk.placeId, lat: lk.lat, lng: lk.lng, link: page.url(), ten: ct.ten, diemSao: ct.diemSao, soDanhGia: ct.soDanhGia, loaiHinh: ct.loaiHinh, web: ct.web, dongCuaVinhVien: ct.dongCuaVinhVien, tamDongCua: ct.tamDongCua }];
  } else if (!coFeed) {
    throw new Error('Trang tìm kiếm không có khung kết quả cũng không có trang địa điểm (giao diện đổi?)');
  }
  const dem = { moi: 0, cu: 0, ngoai_khu_vuc: 0, chua_ro_khu_vuc: 0 };
  const truocLuot = await demCoSoCuaLuot(pool, luot.id);
  for (const the of theDS) dem[await luuTheDanhSach(pool, luot.id, the, { cfgNganh, cfgKhuVuc, nganh: luot.nganh, khuVuc: luot.khu_vuc, phanKhuc: o.phan_khuc ?? null, tuKhoa: o.tu_khoa })]++;
  const trongKhu = dem.moi + dem.cu;
  const baoHoa = theDS.length >= m.bao_hoa_so_ket_qua || (!cuoi && theDS.length >= m.bao_hoa_neu_khong_thay_cuoi_tu);
  const soMoiCaLuot = (await demCoSoCuaLuot(pool, luot.id)) - truocLuot; // lợi suất: cơ sở MỚI so với cả lượt
  const quyet = nenChiaO({ baoHoa, gain: soMoiCaLuot, zoom: o.zoom, zoomToiDa: m.zoom_toi_da }, m.loi_suat);
  await giaoDich(pool, async (c) => {
    let trangThai = 'xong';
    let con = 0;
    if (quyet.chia) { con = await chiaOCon(c, o, cfgKhuVuc, cfg); trangThai = 'da_chia'; }
    else if (quyet.lyDo === 'toi_da_zoom') trangThai = 'xong_bao_hoa_toi_da';
    await c.query(`UPDATE scout.o_tim SET trang_thai=$2, so_ket_qua=$3, so_trong_khu=$4, so_moi_ca_luot=$5, quet_luc=now() WHERE id=$1`, [o.id, trangThai, theDS.length, trongKhu, soMoiCaLuot]);
    const boQua = await dungNhomNeuHetLoiSuat(c, o, m.loi_suat, dungTheoLoiSuat);
    if (boQua) await ghiNhatKy(c, { luotId: luot.id, agent: GUI, loai: 'dung_loi_suat', noiDung: `từ khoá "${o.tu_khoa}" tầng ${o.do_sau}: ${m.loi_suat.so_lien_tiep} truy vấn liên tiếp dưới ${m.loi_suat.nguong_moi} cơ sở mới -> bỏ qua ${boQua} ô` });
    await ghiNhatKy(c, { luotId: luot.id, agent: GUI, loai: 'o_xong', muc: trangThai === 'xong_bao_hoa_toi_da' ? 'canh_bao' : 'info',
      noiDung: `ô ${o.id}: ${theDS.length} kết quả, ${trongKhu} trong khu, ${soMoiCaLuot} mới so với cả lượt (mới ${dem.moi}, cũ ${dem.cu}, ngoài khu ${dem.ngoai_khu_vuc}, chưa rõ ${dem.chua_ro_khu_vuc}); ${trangThai}${quyet.lyDo === 'loi_suat_thap' ? ' (không chia: lợi suất thấp)' : ''}${con ? `, chia ${con} ô con` : ''}` });
  });
}

export async function xuLyCoSo(ctxChay, cs) {
  const { pool, page, cfg, cfgNganh, luot, khoaHmac } = ctxChay;
  const m = cfg.maps;
  const cu = !cs.chi_tiet_luc || (Date.now() - cs.chi_tiet_luc.getTime()) > m.chi_tiet_cu_hon_ngay * 86400_000;
  if (cu) {
    await kiemTraDungKhan(pool);
    await ghiNhatKy(pool, { luotId: luot.id, agent: GUI, loai: 'mo_chi_tiet', noiDung: `cơ sở ${cs.id}` });
    await page.goto(cs.link_maps, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('h1', { timeout: m.cho_trang_giay * 1000 }).catch(() => {});
    await kiemBiChan(page, luot.id, pool);
    await nghiNgauNhien([2, 3.5]); // chờ các khối chi tiết dựng xong
    const ct = docChiTiet(await page.content());
    if (!ct.docDuoc) await ghiNhatKy(pool, { luotId: luot.id, agent: GUI, loai: 'chi_tiet_chua_doc', muc: 'canh_bao', noiDung: `cơ sở ${cs.id}: không đọc được trang chi tiết (giao diện đổi?)` });
    await luuChiTiet(pool, cs.id, ct, { khoaHmac, chuanHoaSdt, loaiLienHeSdt, linkMaps: cs.link_maps });
    if (ct.docDuoc && await loaiNeuNgoaiNganh(pool, cs.id, ct.loaiHinh, cfgNganh)) {
      await pool.query('UPDATE scout.co_so SET tim_xong_luc = now() WHERE id = $1', [cs.id]);
      return;
    }
    cs.web_url = ct.web ?? cs.web_url;
  }
  // R70 / T-030: Agent 1 KHÔNG mở web của cơ sở — web được đọc MỘT lần ở bước soi (`scout chay soi`; liên hệ lấy từ trang chủ/liên hệ, không từ trang tuyển dụng, AC-180).
  await pool.query('UPDATE scout.co_so SET tim_xong_luc = now() WHERE id = $1', [cs.id]);
}

// Playwright báo trình duyệt/trang Maps đã đóng (chủ đóng cửa sổ Chrome, Chrome chết): dừng lượt chạy, KHÔNG tính lỗi vào ô/cơ sở.
export const laLoiTrinhDuyetDong = (e) => /has been closed|Target closed|Browser closed|browser has disconnected/i.test(String(e?.message ?? ''));
class TrinhDuyetDongError extends Error {}

// Đóng phiên Maps; lỗi đóng không làm hỏng kết quả lần chạy.
export async function dongPhienChay(ctx) {
  await ctx.close().catch(() => {});
}

// P-77: thông báo lỗi lên nhật ký không được mang chuỗi giống số điện thoại (số của thẻ danh sách không đi vào đâu cả).
export const cheSoTrongLoi = (t) => String(t ?? '').replace(/\+?\d[\d\s.\-()]{7,}\d/g, '[đã che số]');

// Lượt đã ngừng việc trên Maps (R114, R115): đủ mục tiêu kết quả hoặc chủ chốt — dù trạng thái vẫn là Đang chạy (còn doanh nghiệp chờ soi) thì KHÔNG mở Maps.
export const daNgungMaps = (luot) => ['du_muc_tieu', 'chu_chot'].includes(luot.ly_do_dung);

// Trả về { lyDoDung, maLyDo, oDaQuet, coSoDaXuLy, oLoi, coSoLoi, ... } để CLI và vòng chạy nền (R117) dùng.
// maLyDo: 'het_viec' | 'het_gio' | 'tran_chi_tiet_ngay' | 'tran_truy_van_gio' | 'tran_truy_van_ngay' | 'ngoai_khung_gio' | 'bi_chan' | 'bi_chan_may' | 'dung_khan' | 'trinh_duyet_dong' | 'da_ngung_maps' | 'khoa_ban' | 'khong_viec'
// moi: tiêm để test { cfg, moTrinhDuyet, quetO, xuLyCoSo, ngu, dongHo } — mặc định là cấu hình, Chrome Maps, quetO thật, đồng hồ thật.
export async function chayTim(pool, { luotId = null, toiDaPhut = null, moi = {} } = {}) {
  const cfg = moi.cfg ?? napScout();
  const khoaHmac = canBiMat('SCOUT_HMAC_KEY');
  const khoa = await pool.connect(); // khoá advisory giữ trên kết nối riêng suốt lần chạy
  try {
    const { rows: [k] } = await khoa.query(`SELECT pg_try_advisory_lock(hashtext('scout.chay.tim')) AS ok`);
    if (!k.ok) return { lyDoDung: 'đang có một lần chạy tim khác (khoá advisory)', maLyDo: 'khoa_ban' };

    const { rows } = await pool.query(
      luotId ? 'SELECT * FROM scout.luot_tim WHERE id = $1' : `SELECT * FROM scout.luot_tim WHERE trang_thai = 'Đang chạy' ORDER BY id LIMIT 1`,
      luotId ? [luotId] : []
    );
    const luot = rows[0];
    if (!luot) return { lyDoDung: luotId ? `không có lượt ${luotId}` : 'không có lượt nào đang chạy', maLyDo: 'khong_viec' };
    if (luot.trang_thai !== 'Đang chạy') return { lyDoDung: `lượt ${luot.id} đang "${luot.trang_thai}" — dùng "scout tiep ${luot.id}" (chỉ sau khi đủ thời gian chờ)`, maLyDo: luot.trang_thai === 'Bị chặn' ? 'bi_chan' : 'khong_viec' };
    if (luot.bo_cham !== 'scout') return { lyDoDung: `lượt ${luot.id} không phải lượt scout (bo_cham = ${luot.bo_cham}): bộ cũ F-001 đã gỡ (QD-030)`, maLyDo: 'khong_viec' };
    const dongHo = moi.dongHo ?? Date.now;
    const lucNay = () => (moi.dongHo ? new Date(dongHo()) : null); // đồng hồ giả: nhật ký + trần tính theo nó; mặc định giờ DB
    if (daNgungMaps(luot)) return { lyDoDung: `lượt ${luot.id} đã ngừng việc trên Maps (${luot.ly_do_dung === 'du_muc_tieu' ? 'đủ mục tiêu kết quả' : 'chủ chốt'}): chỉ còn soi doanh nghiệp đã gom`, maLyDo: 'da_ngung_maps' };
    // P-75: cổng bị chặn THEO MÁY, trước khi mở trình duyệt, không nhìn trạng thái lượt (chốt lượt Bị chặn / đổi lượt không phải đường vòng)
    const cong = await congBiChan(pool, cfg, new Date(dongHo()));
    if (cong.dong) return { lyDoDung: `cổng bị chặn: ${cong.lyDo}`, maLyDo: 'bi_chan_may' };
    await kiemTraDungKhan(pool); // dừng khẩn → ném lỗi TRƯỚC khi ghi lần nghỉ ngay (R119: không ghi)
    // R119: nghỉ ngay vì trần / ngoài khung giờ vẫn là một lần chạy quét: ghi sổ lần chạy (lúc kết thúc + đúng lý do), KHÔNG mở trình duyệt
    const nghiNgay = async (kq) => { await ghiLanNghiNgay(pool, luot.id, 'tim', kq.lyDoDung); return kq; };
    if (!trongKhungGio(cfg.gio_chay, new Date(dongHo()))) return nghiNgay({ lyDoDung: `ngoài khung giờ chạy ${cfg.gio_chay.tu}–${cfg.gio_chay.den} (giờ VN)`, maLyDo: 'ngoai_khung_gio' });

    const cfgNganh = napNganh(luot.nganh);
    const cfgKhuVuc = napKhuVuc(luot.khu_vuc);
    const hanChot = dongHo() + (toiDaPhut ?? cfg.maps.toi_da_phut_moi_lan) * 60_000;
    const conGio = () => dongHo() < hanChot;
    const nghi = moi.ngu ?? ngu; // tiêm được để test đo khoảng nghỉ bằng đồng hồ giả (AC-187)
    const dem = { o: 0, coSo: 0, oLoi: 0, coSoLoi: 0 };
    const loi = new Set(); // cơ sở lỗi trong lần chạy này: không thử lại ngay, lần chạy sau sẽ thử
    const ctxChay = { pool, cfg, cfgNganh, cfgKhuVuc, luot, khoaHmac, page: null, loi, truyVanSau: 0 };
    // P-73 (d): biết TRƯỚC là không có việc Maps nào làm được thì KHÔNG mở trình duyệt (nghỉ thật, không mở rồi đóng)
    if (await demNhatKy(pool, 'mo_chi_tiet', { gan: 'ngay', luc: lucNay() }) >= cfg.maps.tran_chi_tiet_moi_ngay) return nghiNgay({lyDoDung: `chạm trần ${cfg.maps.tran_chi_tiet_moi_ngay} lần mở chi tiết/ngày`, maLyDo: 'tran_chi_tiet_ngay', oDaQuet: 0, coSoDaXuLy: 0, oLoi: 0, coSoLoi: 0});
    if (cfg.maps.tran_truy_van_moi_ngay != null && await demNhatKy(pool, 'truy_van', { gan: 'ngay', luc: lucNay() }) >= cfg.maps.tran_truy_van_moi_ngay) return nghiNgay({lyDoDung: `chạm trần ${cfg.maps.tran_truy_van_moi_ngay} truy vấn/ngày`, maLyDo: 'tran_truy_van_ngay', oDaQuet: 0, coSoDaXuLy: 0, oLoi: 0, coSoLoi: 0});
    if (await demNhatKy(pool, 'truy_van', { gan: 'gio', luc: lucNay() }) >= cfg.maps.tran_truy_van_moi_gio && await oKeTiep(pool, luot.id)
      && (await coSoChoChiTiet(pool, luot.id, { ngayCu: cfg.maps.chi_tiet_cu_hon_ngay, nenTang: cfg.ten_mien_nen_tang, bac: ['A', 'B', 'C'], gioiHan: 1 })).length === 0) return nghiNgay({lyDoDung: `chạm trần ${cfg.maps.tran_truy_van_moi_gio} truy vấn/giờ`, maLyDo: 'tran_truy_van_gio', oDaQuet: 0, coSoDaXuLy: 0, oLoi: 0, coSoLoi: 0});
    const lanChayId = await moLanChay(pool, luot.id, 'tim'); // sổ lần chạy: thời gian thực tế của lượt (AC-186)
    const { ctx, page } = await (moi.moTrinhDuyet ?? moChromeMaps)(cfg);
    ctxChay.page = page;
    let lyDoDung = 'hết thời gian của lần chạy';
    let maLyDo = 'het_gio';
    const dung = (ma, ly) => { maLyDo = ma; lyDoDung = ly; };
    const chamTranNgay = async () => await demNhatKy(pool, 'mo_chi_tiet', { gan: 'ngay', luc: lucNay() }) >= cfg.maps.tran_chi_tiet_moi_ngay;
    // Khoá TUỲ CHỌN `maps.tran_truy_van_moi_ngay` (P-73): chủ chưa đặt thì KHÔNG áp trần nào mới.
    const chamTranTruyVanNgay = async () => cfg.maps.tran_truy_van_moi_ngay != null && await demNhatKy(pool, 'truy_van', { gan: 'ngay', luc: lucNay() }) >= cfg.maps.tran_truy_van_moi_ngay;
    const choChiTiet = (bac) => coSoChoChiTiet(pool, luot.id, { ngayCu: cfg.maps.chi_tiet_cu_hon_ngay, nenTang: cfg.ten_mien_nen_tang, bac, loaiTru: [...loi], gioiHan: 1 });
    const moChiTiet = async (cs) => {
      try {
        await (moi.xuLyCoSo ?? xuLyCoSo)(ctxChay, cs);
        dem.coSo++;
      } catch (e) {
        if (e instanceof BiChanError || e instanceof DungKhanError) throw e;
        if (laLoiTrinhDuyetDong(e)) throw new TrinhDuyetDongError();
        loi.add(cs.id); dem.coSoLoi++;
        await ghiNhatKy(pool, { luotId: luot.id, agent: GUI, loai: 'co_so_loi', muc: 'loi', noiDung: `cơ sở ${cs.id}: ${cheSoTrongLoi(String(e.message).split('\n')[0]).slice(0, 160)}`, luc: lucNay() });
      }
      await nghi(Math.min(Math.max(0, hanChot - dongHo()), khoangNgauNhien(cfg.maps.nghi_giua_chi_tiet_giay) * 1000));
    };
    try {
      await ghiNhatKy(pool, { luotId: luot.id, agent: GUI, loai: 'bat_dau', noiDung: `chạy lượt ${luot.id} tối đa ${toiDaPhut ?? cfg.maps.toi_da_phut_moi_lan} phút`, luc: lucNay() });
      // R113: (1) cơ sở bậc A chờ chi tiết → mở trước; (2) hết bậc A → quét ô kế tiếp; (3) bậc B rồi C chỉ khi KHÔNG quét được ô (chạm trần truy vấn / hết ô). Chạm trần chi tiết ngày → nghỉ MỌI việc trên Maps.
      while (conGio()) {
        await kiemTraDungKhan(pool);
        if (page.isClosed()) throw new TrinhDuyetDongError();
        if (!trongKhungGio(cfg.gio_chay, new Date(dongHo()))) { dung('ngoai_khung_gio', `ra ngoài khung giờ chạy ${cfg.gio_chay.tu}–${cfg.gio_chay.den} (giờ VN)`); break; }
        const [csA] = await choChiTiet('A');
        if (csA) {
          if (await chamTranNgay()) { dung('tran_chi_tiet_ngay', `chạm trần ${cfg.maps.tran_chi_tiet_moi_ngay} lần mở chi tiết/ngày`); break; }
          await moChiTiet(csA);
          continue;
        }
        const o = await oKeTiep(pool, luot.id);
        let chamGio = false;
        if (o) {
          if (await chamTranNgay()) { dung('tran_chi_tiet_ngay', `chạm trần ${cfg.maps.tran_chi_tiet_moi_ngay} lần mở chi tiết/ngày`); break; }
          if (await chamTranTruyVanNgay()) { dung('tran_truy_van_ngay', `chạm trần ${cfg.maps.tran_truy_van_moi_ngay} truy vấn/ngày`); break; }
          chamGio = await demNhatKy(pool, 'truy_van', { gan: 'gio', luc: lucNay() }) >= cfg.maps.tran_truy_van_moi_gio;
          if (!chamGio) {
            // nghi_truy_van_gom_chi_tiet: khoảng nghỉ 30–90 s giữa hai truy vấn tính theo đồng hồ, việc mở chi tiết xen giữa được tính vào đó (không nới trần truy vấn/giờ, vẫn >= 5–15 s giữa hai lần mở chi tiết)
            const chuaDen = ctxChay.truyVanSau - dongHo();
            if (chuaDen > 0) await nghi(Math.min(chuaDen, Math.max(0, hanChot - dongHo())));
            if (!conGio()) break;
            try {
              await (moi.quetO ?? quetO)(ctxChay, o);
              dem.o++;
            } catch (e) {
              if (e instanceof BiChanError || e instanceof DungKhanError) throw e;
              if (laLoiTrinhDuyetDong(e)) throw new TrinhDuyetDongError();
              dem.oLoi++;
              const { rows: [r] } = await pool.query(`UPDATE scout.o_tim SET so_lan_loi = so_lan_loi + 1, trang_thai = CASE WHEN so_lan_loi + 1 >= 3 THEN 'loi' ELSE 'cho' END WHERE id = $1 RETURNING trang_thai`, [o.id]);
              await ghiNhatKy(pool, { luotId: luot.id, agent: GUI, loai: 'o_loi', muc: 'loi', noiDung: `ô ${o.id}: ${cheSoTrongLoi(String(e.message).split('\n')[0]).slice(0, 160)} -> ${r.trang_thai}`, luc: lucNay() });
            }
            const nghiTv = khoangNgauNhien(cfg.maps.nghi_giua_truy_van_giay) * 1000;
            if (cfg.maps.nghi_truy_van_gom_chi_tiet) ctxChay.truyVanSau = dongHo() + nghiTv;
            else await nghi(Math.min(Math.max(0, hanChot - dongHo()), nghiTv));
            continue;
          }
        }
        // không quét được ô (hết ô, hoặc chạm trần truy vấn mỗi giờ): mở cơ sở bậc B rồi C
        const [csBC] = await choChiTiet(['B', 'C']);
        if (csBC) {
          if (await chamTranNgay()) { dung('tran_chi_tiet_ngay', `chạm trần ${cfg.maps.tran_chi_tiet_moi_ngay} lần mở chi tiết/ngày`); break; }
          await moChiTiet(csBC);
          continue;
        }
        if (!o) { // quét xong KHÔNG phải Hoàn tất (còn soi); không tự đặt Hoàn tất (R70, AC-190)
          const kq = await khepQuetLuotScout(pool, luot.id);
          await ghiNhatKy(pool, { luotId: luot.id, agent: GUI, loai: 'quet_xong', noiDung: `lượt scout ${luot.id}: mọi ô đã quét${kq.lyDo === 'loi_suat' ? ` (dừng theo lợi suất, ${kq.soBoQua} ô bỏ qua)` : ''}, mọi cơ sở đã xử lý chi tiết; chờ soi, lượt CHƯA Hoàn tất`, luc: lucNay() });
          dung('het_viec', `quét xong${kq.lyDo === 'loi_suat' ? ` (dừng theo lợi suất, ${kq.soBoQua} ô bỏ qua)` : ''}; chờ soi (lượt chưa Hoàn tất)`);
          break;
        }
        dung('tran_truy_van_gio', `chạm trần ${cfg.maps.tran_truy_van_moi_gio} truy vấn/giờ`);
        break;
      }
    } catch (e) {
      if (e instanceof BiChanError) {
        await pool.query(`UPDATE scout.luot_tim SET trang_thai = 'Bị chặn', bi_chan_luc = COALESCE($3::timestamptz, now()), ly_do_chan = $2 WHERE id = $1`, [luot.id, e.lyDo, lucNay()]);
        await ghiNhatKy(pool, { luotId: luot.id, agent: GUI, loai: 'bi_chan', muc: 'loi', noiDung: `${e.message}. Lượt sang "Bị chặn"; KHÔNG tự thử lại.`, anh: e.anh, luc: lucNay() });
        dung('bi_chan', `BỊ CHẶN: ${e.lyDo}`);
      } else if (e instanceof DungKhanError) {
        await ghiNhatKy(pool, { luotId: luot.id, agent: GUI, loai: 'dung_khan', muc: 'canh_bao', noiDung: 'dừng vì công tắc dừng khẩn', luc: lucNay() });
        dung('dung_khan', 'công tắc dừng khẩn');
      } else if (e instanceof TrinhDuyetDongError) {
        await ghiNhatKy(pool, { luotId: luot.id, agent: GUI, loai: 'trinh_duyet_dong', muc: 'loi', noiDung: 'trình duyệt Maps đã đóng/chết: dừng lần chạy, không tính lỗi vào ô nào; chạy lại `scout chay tim` để mở trình duyệt mới', luc: lucNay() });
        dung('trinh_duyet_dong', 'trình duyệt Maps đã đóng');
      } else throw e;
    } finally {
      await dongPhienChay(ctx); // P-73: Chrome Maps đóng ở cuối MỖI lát — vòng chạy nền chờ (khung giờ, trần) không giữ Chrome mở
      await dongLanChay(pool, lanChayId, lyDoDung);
    }
    return { luotId: luot.id, lyDoDung, maLyDo, oDaQuet: dem.o, coSoDaXuLy: dem.coSo, oLoi: dem.oLoi, coSoLoi: dem.coSoLoi };
  } finally {
    await khoa.query(`SELECT pg_advisory_unlock(hashtext('scout.chay.tim'))`).catch(() => {});
    khoa.release();
  }
}
