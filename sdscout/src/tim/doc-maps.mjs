// Bộ đọc Google Maps trên HTML (fixture lẫn trang thật qua page.content()). Hàm thuần, không IO.
// Google đổi giao diện -> bộ đọc gãy -> trường ghi "chưa đọc được" (§6.1), không làm hỏng lượt. Chụp lại fixture: tests/e2e/chup-fixture-maps.mjs
import { phanTichHtml, timTatCa, tim, coLop, vanBan, duyet } from '../chung/html-nhe.mjs';

const MA_0X = /!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i;
const MA_CHIJ = /!19s(ChIJ[\w-]+)/;
const TOA_DO = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/;

// Mã địa điểm (khoá R2) = mã đặc trưng 0x…:0x… (có cả ở thẻ danh sách lẫn trang chi tiết nên khoá ổn định); ChIJ lưu thêm.
export function docLinkMaps(href) {
  if (typeof href !== 'string') return { ma: null, placeId: null, lat: null, lng: null };
  let s = href;
  try { s = decodeURIComponent(href); } catch { /* giữ nguyên */ }
  const ma = MA_0X.exec(s)?.[1].toLowerCase() ?? null;
  const placeId = MA_CHIJ.exec(s)?.[1] ?? null;
  const td = TOA_DO.exec(s);
  return { ma, placeId, lat: td ? Number(td[1]) : null, lng: td ? Number(td[2]) : null };
}

const so = (s) => (s == null ? null : Number(String(s).replace(/\./g, '').replace(',', '.')));
const soThap = (s) => (s == null ? null : Number(String(s).replace(',', '.')));

function docSao(aria) {
  const m = /(\d+(?:[.,]\d+)?)\s*sao/i.exec(aria ?? '');
  const v = m ? soThap(m[1]) : null;
  return v != null && v >= 1 && v <= 5 ? Math.round(v * 10) / 10 : null;
}
function docSoDanhGia(aria) {
  const m = /(\d[\d.]*)\s*b[àa]i đánh giá/i.exec(aria ?? '');
  return m ? so(m[1]) : null;
}
// Nhãn trạng thái đóng cửa (AC-104, R21): CHỈ khi cả chữ của MỘT phần tử ngắn chính là nhãn (khớp cả chuỗi), và phần tử đó không nằm trong khối lời đánh giá.
// Không thử mẫu trên toàn bộ chữ của khung: lời đánh giá của khách chứa cụm "tạm đóng cửa" / "đóng cửa vĩnh viễn" không được làm cơ sở mang cờ (review 33, lượt 10).
const NHAN_DONG_VINH_VIEN = /^(đã\s+)?(đóng cửa vĩnh viễn|permanently closed)\s*[.!]?$/i;
const NHAN_TAM_DONG = /^(đã\s+)?(tạm thời đóng cửa|tạm đóng cửa|temporarily closed)\s*[.!]?$/i;
const laKhoiDanhGia = (n) => coLop(n, 'jftiEf') || coLop(n, 'MyEned') || coLop(n, 'wiI7pd') || typeof n.tt?.['data-review-id'] === 'string';
const nhoGon = (n, toiDa) => { let k = 0; for (const _ of duyet(n)) if (++k > toiDa) return false; return true; };
// Cũng bỏ phần tử BAO khối đánh giá (chữ của nó có thể chỉ là lời đánh giá).
function coNhanTrangThai(goc, nhan) {
  const trongDanhGia = new Set();
  for (const r of timTatCa(goc, laKhoiDanhGia)) for (const n of duyet(r)) trongDanhGia.add(n);
  return !!tim(goc, (n) => !trongDanhGia.has(n) && nhoGon(n, 12) && !tim(n, laKhoiDanhGia) && nhan.test(vanBan(n)));
}

const laLa = (n) => !timTatCa(n, (x) => x !== n && x.the === 'div').length;

// Các thẻ kết quả trong khung danh sách (div[role=feed]).
export function docTheDanhSach(html) {
  const goc = phanTichHtml(html);
  const kq = [];
  const thay = new Set();
  for (const bai of timTatCa(goc, (n) => n.the === 'div' && n.tt.role === 'article')) {
    const a = tim(bai, (n) => n.the === 'a' && coLop(n, 'hfpxzc'));
    if (!a) continue;
    const link = a.tt.href ?? null;
    const { ma, placeId, lat, lng } = docLinkMaps(link);
    if (!ma || thay.has(ma)) continue; // quảng cáo / thẻ không có mã -> bỏ
    thay.add(ma);
    const sao = tim(bai, (n) => n.the === 'span' && n.tt.role === 'img' && /sao/.test(n.tt['aria-label'] ?? '') && /b[àa]i đánh giá/.test(n.tt['aria-label'] ?? ''));
    const hang = timTatCa(bai, (n) => n.the === 'div' && coLop(n, 'W4Efsd') && laLa(n))
      .map((n) => vanBan(n).split('·').map((x) => x.trim()).filter(Boolean));
    const web = tim(bai, (n) => n.the === 'a' && n.tt['data-value'] === 'Trang web');
    const sdt = tim(bai, (n) => n.the === 'span' && coLop(n, 'UsdlK'));
    kq.push({
      ma, placeId, lat, lng, link,
      ten: a.tt['aria-label'] ?? vanBan(a),
      diemSao: docSao(sao?.tt['aria-label']),
      soDanhGia: docSoDanhGia(sao?.tt['aria-label']),
      loaiHinh: hang[0]?.[0] ?? null,
      diaChiRut: hang[0]?.[1] ?? null,
      sdtThe: sdt ? vanBan(sdt) : null,
      web: web?.tt.href ?? null,
      dongCuaVinhVien: coNhanTrangThai(bai, NHAN_DONG_VINH_VIEN),
      tamDongCua: coNhanTrangThai(bai, NHAN_TAM_DONG)
    });
  }
  return kq;
}

// Dòng báo cuối danh sách của Maps (hl=vi / en).
export function thayCuoiDanhSach(html) {
  return /Bạn đã xem hết danh sách này|You['’]ve reached the end of the list/i.test(html);
}

// Trang chi tiết một địa điểm. `thieu` = trường không đọc được / không có trên Maps (§6.1).
export function docChiTiet(html) {
  const goc = phanTichHtml(html);
  const thieu = {};
  const h1 = tim(goc, (n) => n.the === 'h1');
  if (!h1) return { docDuoc: false, thieu: { ten: 'chua_doc_duoc' } };
  const item = (id) => tim(goc, (n) => typeof n.tt['data-item-id'] === 'string' && (n.tt['data-item-id'] === id || n.tt['data-item-id'].startsWith(id)));
  const bo = (aria, tien) => (aria ?? '').replace(new RegExp(`^${tien}:\\s*`), '').trim() || null;

  const dc = item('address');
  const diaChi = bo(dc?.tt['aria-label'], 'Địa chỉ');
  if (!diaChi) thieu.dia_chi = 'chua_doc_duoc';

  const wb = item('authority');
  const web = wb?.tt.href ?? null;
  if (!web) thieu.web = 'khong_co_tren_maps';

  const dt = item('phone:tel:');
  const sdtTho = dt ? (dt.tt['data-item-id'].replace(/^phone:tel:/, '') || bo(dt.tt['aria-label'], 'Số điện thoại')) : null;
  if (!sdtTho) thieu.sdt = 'khong_co_tren_maps';

  const pc = item('oloc');
  const plusCode = bo(pc?.tt['aria-label'], 'Plus code');
  if (!plusCode) thieu.plus_code = 'chua_doc_duoc';

  const f7 = tim(goc, (n) => coLop(n, 'F7nice'));
  const saoNode = f7 && tim(f7, (n) => n.tt.role === 'img' && /sao/.test(n.tt['aria-label'] ?? ''));
  const dgNode = f7 && tim(f7, (n) => n.tt.role === 'img' && /b[àa]i đánh giá/.test(n.tt['aria-label'] ?? ''));
  const diemSao = docSao(saoNode?.tt['aria-label']);
  let soDanhGia = docSoDanhGia(dgNode?.tt['aria-label']);
  if (soDanhGia == null && /Chưa có bài đánh giá|No reviews/i.test(vanBan(goc))) soDanhGia = 0;
  if (diemSao == null && soDanhGia !== 0) thieu.diem_sao = 'chua_doc_duoc';
  if (soDanhGia == null) thieu.so_danh_gia = 'chua_doc_duoc';

  const loai = tim(goc, (n) => n.the === 'button' && coLop(n, 'DkEaL'));
  const loaiHinh = loai ? vanBan(loai) : null;
  if (!loaiHinh) thieu.loai_hinh = 'chua_doc_duoc';

  const gio = timTatCa(goc, (n) => /^(Thứ|Chủ Nhật)/.test(n.tt['aria-label'] ?? '') && /Sao chép giờ mở cửa/.test(n.tt['aria-label']))
    .map((n) => n.tt['aria-label'].replace(/,?\s*Sao chép giờ mở cửa\s*$/, '').trim());
  const gioMoCua = gio.length ? gio.join('; ') : null;
  if (!gioMoCua) thieu.gio_mo_cua = 'khong_co_tren_maps';

  return {
    docDuoc: true,
    ten: vanBan(h1),
    diaChi, web, sdtTho, plusCode, diemSao, soDanhGia, loaiHinh, gioMoCua,
    dongCuaVinhVien: coNhanTrangThai(goc, NHAN_DONG_VINH_VIEN),
    tamDongCua: coNhanTrangThai(goc, NHAN_TAM_DONG),
    thieu
  };
}

// Loại hình (không dấu, chữ thường) có nằm trong danh sách chấp nhận của ngành không. Khớp NGUYÊN CỤM
// ("Cửa hàng đồ nha khoa" không được lọt chỉ vì chứa chữ "nha khoa").
// batDauBang (tuỳ chọn, config ngành `loai_hinh_bat_dau_bang`): nhãn BẮT ĐẦU bằng cụm đó, hết từ ("Nhà hàng cơm" khớp "nhà hàng";
// "Nhà hàng" không khớp "nhà hà"). Cho ngành có nhiều nhãn con (F&B); ngành không khai thì hành vi như cũ.
const bd = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().trim().replace(/\s+/g, ' ');
export function loaiHinhTrongNganh(loaiHinh, chapNhan, batDauBang = []) {
  if (!loaiHinh) return null; // không biết -> không kết luận
  const l = bd(loaiHinh);
  if (chapNhan.some((c) => l === bd(c))) return true;
  return batDauBang.some((c) => { const b = bd(c); return b !== '' && (l === b || l.startsWith(`${b} `)); });
}
