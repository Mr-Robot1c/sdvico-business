// Hồ sơ công ty (ADR 0005 D11; 34 §6.4, §6.5, R100–R105; 35 P-57, P-62, P-69). Toàn hàm thuần: không IO, không đồng hồ, không biến môi trường.
// Hồ sơ KHÔNG phải một bảng 11 cột mà là ba lớp ghép lúc đọc:
//   1. giá trị máy  — `hoSoMay()`: suy từ bảng gương (tên, ngành, thương hiệu, liên hệ) do `trang_day` ghi;
//   2. ô sửa tay    — một dòng `trang.o_sua_tay` cho mỗi (doanh nghiệp, ô); có dòng là thắng, kể cả khi NULL ("người duyệt để trống");
//   3. bản đóng băng — `trang.duyet.dong_bang` chụp giá trị máy lúc duyệt; Điện thoại / Email chỉ chụp `dau_van` (X-13), không chụp giá trị.
// `ghepHoSo()` ghép ba lớp; `kiemO()` kiểm khuôn R105; `banGhiHopDong()` dựng bản ghi của §6.5 (không phải API — R103, P-68).
import { chuanHoaSdt, chiNguoiGoi } from './sdt.mjs';

/** 11 ô theo ĐÚNG thứ tự của form "Sửa công ty" (R100, AC-255). Ba ô Trạng thái, Ngày hết hạn dùng thử, Phân hệ được dùng không có. */
export const O_HO_SO = Object.freeze([
  { ma: 'ma_cong_ty', ten: 'Mã công ty' },
  { ma: 'ten_cong_ty', ten: 'Tên công ty' },
  { ma: 'ma_so_thue', ten: 'Mã số thuế' },
  { ma: 'nganh', ten: 'Ngành' },
  { ma: 'dia_chi', ten: 'Địa chỉ' },
  { ma: 'mau_chu_dao', ten: 'Màu chủ đạo' },
  { ma: 'mau_phu', ten: 'Màu phụ' },
  { ma: 'logo', ten: 'Logo' },
  { ma: 'ten_nguoi_lien_he', ten: 'Tên người liên hệ' },
  { ma: 'dien_thoai', ten: 'Điện thoại' },
  { ma: 'email', ten: 'Email' }
]);
export const MA_O = Object.freeze(O_HO_SO.map((o) => o.ma));
/** Năm ô cá nhân (P-57): đọc bỏ khoá khi chưa mở khoá, ghi đòi mở khoá. */
export const O_CA_NHAN = Object.freeze(['ten_nguoi_lien_he', 'ma_so_thue', 'dia_chi', 'dien_thoai', 'email']);
/** Hai ô bị TẮT GHI bằng `web/cau-hinh/trang.json` `cho_ghi_o_ca_nhan` (P-58). */
export const O_TAT_GHI = Object.freeze(['ten_nguoi_lien_he', 'ma_so_thue']);

export const LY_DO_TRONG = Object.freeze({
  ma_cong_ty: 'do hệ thống SDVICO đặt',
  ma_so_thue: 'scout chưa có nguồn',
  dia_chi: 'scout có ở Mac mini, chưa được đẩy',
  ten_nguoi_lien_he: 'scout không thu tên người',
  nganh: 'scout chưa có tên ngành',
  lien_he_chua_day: 'liên hệ chưa được đẩy',
  khong_thay_so: 'scout không thấy số',
  chi_co_so_di_dong: 'chỉ có số di động (chỉ người gọi) — không tự điền',
  khong_thay_email: 'scout không thấy email công ty',
  lien_he_da_go: 'liên hệ đã bị gỡ ở scout',
  se_de_trong: 'người duyệt để trống',
  chua_thu: 'chưa thu'
});

const MUC = ['thấy trực tiếp', 'suy luận'];
const o0 = (ma) => ({ ma, gia_tri: null, ly_do_trong: null, muc_chung_cu: null, link: null, ngay_xem: null, nguon_may: null, dau_van: null });
const trong = (ma, lyDo) => ({ ...o0(ma), ly_do_trong: lyDo });
const coGiaTri = (ma, giaTri, them = {}) => ({ ...o0(ma), gia_tri: giaTri, ...them });
const trongThuongHieu = (r) => (r?.ca_vang ?? 'chưa thu');

function giaTriThuongHieu(ma, r) {
  if (!r) return trong(ma, LY_DO_TRONG.chua_thu);
  if (r.gia_tri == null) return trong(ma, trongThuongHieu(r));
  return coGiaTri(ma, r.gia_tri, { muc_chung_cu: r.muc_chung_cu, link: r.link, ngay_xem: r.ngay_xem, nguon_may: 'web của doanh nghiệp' });
}

/**
 * Giá trị máy của 11 ô (lớp 1). Máy KHÔNG BAO GIỜ điền: Mã công ty, Mã số thuế, Địa chỉ, Tên người liên hệ (R102); số mang cờ chỉ người gọi; email thư miễn phí.
 * @param dn { ten, nganh_hien_thi, loai_ly_do }
 * @param nguon { thuongHieu: [{thu, gia_tri, ca_vang, muc_chung_cu, link, ngay_xem}], logo: {loai, rong, cao}|null,
 *                lienHe: [{dau_van, loai, gia_tri, chi_nguoi_goi, co_the_ca_nhan, thu_tu}], lienHeDayDu: boolean }
 *   `lienHeDayDu` = lượt đang xem là bản đầy đủ; không có dòng liên hệ nào mà chưa đẩy đầy đủ → "liên hệ chưa được đẩy".
 * @returns {Record<string, object>} khoá theo mã ô; mỗi ô có đúng MỘT trong `gia_tri` / `ly_do_trong`
 */
export function hoSoMay(dn, { thuongHieu = [], logo = null, lienHe = [], lienHeDayDu = false } = {}) {
  const th = new Map(thuongHieu.map((r) => [r.thu, r]));
  const kq = {};
  kq.ma_cong_ty = trong('ma_cong_ty', LY_DO_TRONG.ma_cong_ty);
  const ten = th.get('ten_hien_thi');
  kq.ten_cong_ty = ten?.gia_tri != null && ten.muc_chung_cu === 'thấy trực tiếp'
    ? coGiaTri('ten_cong_ty', ten.gia_tri, { muc_chung_cu: ten.muc_chung_cu, link: ten.link, ngay_xem: ten.ngay_xem, nguon_may: 'web của doanh nghiệp' })
    : coGiaTri('ten_cong_ty', dn.ten, { muc_chung_cu: 'thấy trực tiếp', nguon_may: 'Google Maps' }); // tên biển hiệu, không phải tên pháp nhân
  kq.ma_so_thue = trong('ma_so_thue', LY_DO_TRONG.ma_so_thue);
  kq.nganh = dn.nganh_hien_thi ? coGiaTri('nganh', dn.nganh_hien_thi, { muc_chung_cu: 'thấy trực tiếp', nguon_may: 'cấu hình ngành do chủ khai' }) : trong('nganh', LY_DO_TRONG.nganh);
  kq.dia_chi = trong('dia_chi', LY_DO_TRONG.dia_chi);
  kq.mau_chu_dao = giaTriThuongHieu('mau_chu_dao', th.get('mau_chu_dao'));
  kq.mau_phu = giaTriThuongHieu('mau_phu', th.get('mau_phu'));
  // Logo: giá trị là mô tả ảnh (loại, kích thước, địa chỉ gốc dạng chữ). Bytes KHÔNG nằm ở đây (P-63): trang chỉ phục vụ qua route logo.
  const lg = th.get('logo');
  if (lg?.gia_tri != null) {
    kq.logo = coGiaTri('logo', { co_ban_sao: !!logo, loai: logo?.loai ?? null, rong: logo?.rong ?? null, cao: logo?.cao ?? null, dia_chi_goc: lg.gia_tri },
      { muc_chung_cu: lg.muc_chung_cu, link: lg.link, ngay_xem: lg.ngay_xem, nguon_may: 'web của doanh nghiệp' });
  } else kq.logo = giaTriThuongHieu('logo', lg);
  kq.ten_nguoi_lien_he = trong('ten_nguoi_lien_he', LY_DO_TRONG.ten_nguoi_lien_he);

  // Điện thoại / Email: dòng ĐẦU TIÊN theo thu_tu. Đã loại ở scout → liên hệ bị gỡ cùng (R104 a).
  const daLoai = dn.loai_ly_do != null;
  const theoThuTu = [...lienHe].sort((a, b) => (a.thu_tu ?? 0) - (b.thu_tu ?? 0));
  const sdt = theoThuTu.filter((x) => x.loai === 'sdt');
  const email = theoThuTu.filter((x) => x.loai === 'email');
  const lyDoKhongCo = (ds, khongThay) => (daLoai ? LY_DO_TRONG.lien_he_da_go : (!lienHe.length && !lienHeDayDu ? LY_DO_TRONG.lien_he_chua_day : khongThay));
  const dt = daLoai ? null : sdt.find((x) => x.chi_nguoi_goi !== true && x.co_the_ca_nhan !== true);
  kq.dien_thoai = dt
    ? coGiaTri('dien_thoai', dt.gia_tri, { muc_chung_cu: 'thấy trực tiếp', nguon_may: 'liên hệ thu được', dau_van: dt.dau_van })
    : trong('dien_thoai', !daLoai && sdt.length ? LY_DO_TRONG.chi_co_so_di_dong : lyDoKhongCo(sdt, LY_DO_TRONG.khong_thay_so));
  const em = daLoai ? null : email.find((x) => x.co_the_ca_nhan !== true);
  kq.email = em
    ? coGiaTri('email', em.gia_tri, { muc_chung_cu: 'thấy trực tiếp', nguon_may: 'liên hệ thu được', dau_van: em.dau_van })
    : trong('email', lyDoKhongCo(email, LY_DO_TRONG.khong_thay_email));
  return kq;
}

/** Bản chụp để lưu vào `trang.duyet.dong_bang`: giá trị máy lúc duyệt. Điện thoại / Email CHỈ có `dau_van` (X-13); logo không có bytes; năm ô cá nhân không bao giờ có giá trị. */
export function dongBangTuMay(may) {
  const kq = {};
  for (const ma of MA_O) {
    const o = may[ma];
    if (!o) continue;
    if (ma === 'dien_thoai' || ma === 'email') { kq[ma] = o.gia_tri != null ? { dau_van: o.dau_van } : { ly_do_trong: o.ly_do_trong }; continue; }
    if (O_CA_NHAN.includes(ma)) { kq[ma] = { ly_do_trong: o.ly_do_trong ?? LY_DO_TRONG[ma] ?? null }; continue; } // máy không bao giờ điền → chỉ lý do
    const { gia_tri, ly_do_trong, muc_chung_cu, link, ngay_xem, nguon_may } = o;
    kq[ma] = gia_tri != null ? { gia_tri, muc_chung_cu, link, ngay_xem, nguon_may } : { ly_do_trong };
  }
  return kq;
}

// So sánh KHÔNG phụ thuộc thứ tự khoá: jsonb của Postgres sắp lại khoá nên bản đóng băng đọc ra có thứ tự khác bản máy.
const chuoiHoa = (x) => JSON.stringify(x, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([p], [q]) => (p < q ? -1 : p > q ? 1 : 0))) : v));
const bang = (a, b) => chuoiHoa(a) === chuoiHoa(b);

/**
 * Ghép ba lớp thành 11 ô theo thứ tự form.
 * @param may      kết quả `hoSoMay()` hiện tại
 * @param suaTay   Map|Object: ma ô → { gia_tri (null = "người duyệt để trống"), sua_luc?, sua_boi? }
 * @param duyet    null (Chưa duyệt) | { duyet_luc, duyet_boi, dong_bang }
 * @param lienHeTheoDauVan  Map dau_van → dòng liên hệ hiện có (để tra lại bản đóng băng của Điện thoại / Email)
 * @returns {{ o: object[], so_o_co_gia_tri: number, so_o_trong: number }}
 *   mỗi ô: { ma, ten, gia_tri, ly_do_trong, nguon: 'may_dien'|'sua_tay', muc_chung_cu, link, ngay_xem, nguon_may, dong_bang: boolean,
 *            scout_co_gia_tri_moi: boolean, gia_tri_moi?: …, ly_do_trong_moi?: …, chi_nguoi_goi?: boolean (Điện thoại) }
 */
export function ghepHoSo({ may, suaTay = new Map(), duyet = null, lienHeTheoDauVan = new Map() }) {
  const tay = suaTay instanceof Map ? suaTay : new Map(Object.entries(suaTay));
  const dongBang = duyet?.dong_bang ?? null;
  const o = O_HO_SO.map(({ ma, ten }) => {
    const m = may[ma] ?? trong(ma, LY_DO_TRONG[ma] ?? null);
    const cu = { ma, ten, nguon: 'may_dien', dong_bang: false, scout_co_gia_tri_moi: false };
    let kq;
    if (tay.has(ma)) { // lớp 2 thắng — kể cả khi đã duyệt (không đóng băng ô sửa tay) và khi giá trị là NULL
      const t = tay.get(ma);
      kq = t.gia_tri == null
        ? { ...o0(ma), ly_do_trong: LY_DO_TRONG.se_de_trong }
        : { ...o0(ma), gia_tri: t.gia_tri, muc_chung_cu: null, nguon_may: null };
      kq.nguon = 'sua_tay';
    } else if (dongBang && dongBang[ma] !== undefined) { // lớp 3: đóng băng
      const f = dongBang[ma];
      cu.dong_bang = true;
      if (ma === 'dien_thoai' || ma === 'email') {
        if (f.dau_van) {
          const r = lienHeTheoDauVan.get(f.dau_van);
          kq = r ? coGiaTri(ma, r.gia_tri, { muc_chung_cu: 'thấy trực tiếp', nguon_may: 'liên hệ thu được', dau_van: f.dau_van }) : trong(ma, LY_DO_TRONG.lien_he_da_go);
        } else kq = trong(ma, f.ly_do_trong ?? m.ly_do_trong);
        // "scout có giá trị mới": máy chọn dòng khác (hoặc không còn chọn được dòng nào) so với lúc duyệt
        if (m.dau_van && (f.dau_van ?? null) !== m.dau_van) { // máy MỚI chọn một dòng khác; liên hệ chỉ biến mất thì là "đã bị gỡ", không phải giá trị mới (AC-264)
          cu.scout_co_gia_tri_moi = true; cu.gia_tri_moi = m.gia_tri; cu.ly_do_trong_moi = m.ly_do_trong;
        }
      } else {
        kq = f.gia_tri != null ? coGiaTri(ma, f.gia_tri, { muc_chung_cu: f.muc_chung_cu ?? null, link: f.link ?? null, ngay_xem: f.ngay_xem ?? null, nguon_may: f.nguon_may ?? null }) : trong(ma, f.ly_do_trong ?? m.ly_do_trong);
        if (!bang(f.gia_tri ?? null, m.gia_tri ?? null) && !(f.gia_tri == null && m.gia_tri == null)) {
          cu.scout_co_gia_tri_moi = true; cu.gia_tri_moi = m.gia_tri; cu.ly_do_trong_moi = m.ly_do_trong;
        }
      }
    } else kq = { ...m }; // lớp 1
    const ra = { ...cu, ...kq };
    delete ra.dau_van;
    if (ma === 'dien_thoai' && ra.gia_tri != null) ra.chi_nguoi_goi = ra.nguon === 'sua_tay' ? chiNguoiGoi(ra.gia_tri) : lienHeTheoDauVan.get(kq.dau_van)?.chi_nguoi_goi === true;
    return ra;
  });
  const coGt = o.filter((x) => x.gia_tri != null).length;
  return { o, so_o_co_gia_tri: coGt, so_o_trong: o.length - coGt };
}

// ---------- kiểm khuôn R105 (lớp một của hai lớp: CHECK ở kho là lớp hai, cùng nghĩa) ----------
const KY_TU_CAM = /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u; // điều khiển (cả xuống dòng, tab) + ký tự đảo chiều chữ (P-69)
const dai = (s) => [...s].length;
const KHUON = {
  ma_cong_ty: { kiem: (s) => /^[A-Za-z0-9._-]{1,30}$/.test(s), thongBao: 'chỉ chữ không dấu, số, . _ - và tối đa 30 ký tự' },
  ten_cong_ty: { kiem: (s) => dai(s) >= 1 && dai(s) <= 200, thongBao: 'từ 1 đến 200 ký tự' },
  ma_so_thue: { kiem: (s) => /^([0-9]{10}|[0-9]{13})$/.test(s), thongBao: 'đúng 10 hoặc 13 chữ số' },
  nganh: { kiem: (s) => dai(s) <= 100, thongBao: 'tối đa 100 ký tự' },
  dia_chi: { kiem: (s) => dai(s) <= 300, thongBao: 'tối đa 300 ký tự' },
  mau_chu_dao: { kiem: (s) => /^#[0-9A-Fa-f]{6}$/.test(s), thongBao: 'dạng #RRGGBB' },
  mau_phu: { kiem: (s) => /^#[0-9A-Fa-f]{6}$/.test(s), thongBao: 'dạng #RRGGBB' },
  ten_nguoi_lien_he: { kiem: (s) => dai(s) <= 100, thongBao: 'tối đa 100 ký tự' },
  email: { kiem: (s) => s.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s), thongBao: 'không đúng dạng email' }
};

/**
 * Kiểm và chuẩn hoá giá trị người duyệt gõ cho MỘT ô. Thông báo lỗi nêu ô và lý do, KHÔNG nhắc lại chữ đã gõ.
 * Xoá trắng (chuỗi rỗng / null) → ô thành trống "người duyệt để trống" (`gia_tri: null`), trừ Tên công ty là ô bắt buộc.
 * Ô Logo chỉ nhận xoá (null); không gõ tay được (P-64).
 * @returns {{ ok: true, gia_tri: string|null, chi_nguoi_goi?: boolean } | { ok: false, o: string, ma_loi: string, thong_bao: string }}
 */
export function kiemO(ma, giaTri) {
  const sai = (ma_loi, thong_bao) => ({ ok: false, o: ma, ma_loi, thong_bao });
  const ten = O_HO_SO.find((x) => x.ma === ma)?.ten;
  if (!ten) return { ok: false, o: String(ma).slice(0, 30), ma_loi: 'o_la', thong_bao: 'ô không có trong hồ sơ' };
  if (giaTri != null && typeof giaTri !== 'string') return sai('sai_kieu', `${ten}: phải là chữ`);
  if (ma === 'logo') return giaTri == null || giaTri === '' ? { ok: true, gia_tri: null } : sai('khong_go_tay', 'Logo: chỉ xoá được, không gõ tay');
  const s = giaTri == null ? '' : giaTri.trim();
  if (s === '') return ma === 'ten_cong_ty' ? sai('bat_buoc', 'Tên công ty: bắt buộc, không để trống') : { ok: true, gia_tri: null };
  if (KY_TU_CAM.test(s)) return sai('ky_tu_cam', `${ten}: có ký tự điều khiển hoặc ký tự đảo chiều chữ`);
  if (ma === 'dien_thoai') {
    const c = chuanHoaSdt(s);
    if (!c || !c.startsWith('+')) return sai('sai_khuon', 'Điện thoại: không phải số điện thoại Việt Nam chuẩn hoá được');
    return { ok: true, gia_tri: c, chi_nguoi_goi: chiNguoiGoi(c) };
  }
  const k = KHUON[ma];
  if (!k.kiem(s)) return sai('sai_khuon', `${ten}: ${k.thongBao}`);
  return { ok: true, gia_tri: ma === 'mau_chu_dao' || ma === 'mau_phu' ? s.toUpperCase() : s };
}

// ---------- hợp đồng dữ liệu §6.5 ----------
const pad = (n) => String(n).padStart(2, '0');
function gioVn(d) {
  const t = new Date(new Date(d).getTime() + 7 * 3600 * 1000);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}T${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}:${pad(t.getUTCSeconds())}+07:00`;
}

/**
 * Một bản ghi của §6.5 cho doanh nghiệp Đã duyệt. KHÔNG có: trạng thái, ngày hết hạn dùng thử, phân hệ, điểm, hạng, kết luận, W9, ghi chú theo dõi.
 * @param ghep    kết quả `ghepHoSo()`
 * @param duyet   { duyet_luc, duyet_boi }
 * @param logo    null | { loai, du_lieu: Buffer }  — logo trong hợp đồng là BYTES + loại (P-63), không phải địa chỉ
 */
export function banGhiHopDong({ dinh_danh, ghep, duyet, logo = null }) {
  const o = Object.fromEntries(ghep.o.map((x) => [x.ma, x]));
  const v = (ma) => o[ma]?.gia_tri ?? null;
  const dt = v('dien_thoai');
  const bg = {
    dinh_danh,
    ma_cong_ty: v('ma_cong_ty'),
    ten_cong_ty: v('ten_cong_ty'),
    ma_so_thue: v('ma_so_thue'),
    nganh: v('nganh'),
    dia_chi: v('dia_chi'),
    mau_chu_dao: v('mau_chu_dao'),
    mau_phu: v('mau_phu'),
    logo: o.logo?.gia_tri != null && logo ? { loai: logo.loai, du_lieu: logo.du_lieu } : null,
    ten_nguoi_lien_he: v('ten_nguoi_lien_he'),
    dien_thoai: dt,
    email: v('email'),
    nguon: Object.fromEntries(O_HO_SO.filter((x) => o[x.ma]?.gia_tri != null).map((x) => [x.ma, o[x.ma].nguon === 'sua_tay' ? 'sửa tay' : 'máy điền'])),
    duyet_luc: gioVn(duyet.duyet_luc),
    duyet_boi: duyet.duyet_boi
  };
  if (dt != null) bg.dien_thoai_chi_nguoi_goi = o.dien_thoai.chi_nguoi_goi === true; // luôn có khi có điện thoại; đúng → bên nhận KHÔNG nhắn tin tự động (QD-022)
  return bg;
}
