// Dựng LÔ đẩy lên trang từ DB scout (ADR 0005 D5, 35 §3.3 X-1, X-6; việc T-070). Chỉ ĐỌC DB scout, không nối kho, không in gì.
// Nguồn của dòng: `layBangScout` (không đổi, mặc định rút gọn — P-54) cộng một truy vấn nhỏ cho mã nội bộ, khoá, tình trạng của MỌI doanh nghiệp (cho `thu_hoi`).
// Bản rút gọn là mặc định: không có `lien_he`, `w9`. Doanh nghiệp L4 không có dòng nào ở đâu cả, chỉ có băm trong `thu_hoi.co`.
import { createHmac } from 'node:crypto';
import { layBangScout } from '../soi/bang-scout.mjs';
import { TIEN_TO_BAM, TRAN, laLinkW9, laSdtDaChuanHoa } from '../../web/chung/khuon-lo.mjs';
import { layKhoaDinhDanh } from '../chung/env.mjs';
import { LoiNghiepVu } from './ket-noi-kho.mjs';
import { napNganh } from '../chung/cau-hinh.mjs';

const KY_TU_CAM = /[\p{Cc}\u202A-\u202E\u2066-\u2069]/gu; // ký tự điều khiển + đảo chiều chữ viết, viết bằng dạng thoát
const LY_DO_HIEN_THI = ['L1', 'L3', 'L5'];
const NHOM_KHACH = ['Ngách', 'Nhỏ', 'Lớn bị bỏ rơi'];
const TIEU_CHI = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8'];
const LOAI_LIEN_HE = ['sdt', 'email', 'zalo', 'facebook'];

const bam = (khoa, tienTo, chuoi) => createHmac('sha256', khoa).update(`${tienTo}${chuoi}`).digest('hex').slice(0, 32);
/** 32 ký tự hex đầu của HMAC-SHA256(khoá, 'dn|' + khoá doanh nghiệp). */
export const dinhDanhCua = (khoa, khoaDn) => bam(khoa, TIEN_TO_BAM.dinh_danh, khoaDn);
/** Dấu vân liên hệ / W9: tiền tố `lh|` (tách miền khỏi định danh, X-1a) + khoá doanh nghiệp + loại + giá trị. */
export const dauVanCua = (khoa, khoaDn, loai, giaTri) => bam(khoa, TIEN_TO_BAM.dau_van, `${khoaDn}|${loai}|${giaTri}`);

/** X-6: cắt chữ về trần; ký tự cuối của chuỗi bị cắt là dấu chấm lửng. Ký tự điều khiển / đảo chiều bị thay bằng dấu cách. `tk` đếm số trường bị cắt. */
export function catChu(s, tran, tk = null) {
  if (s === null || s === undefined) return null;
  const sach = String(s).replace(KY_TU_CAM, ' ');
  const kyTu = [...sach];
  if (kyTu.length <= tran) return sach;
  if (tk) tk.truongBiCat += 1;
  return `${kyTu.slice(0, tran - 1).join('')}…`;
}

/** Link W9 về dạng kho nhận: bỏ tham số và phần sau dấu thăng; sai khuôn (không http/https sạch, quá dài…) → null (dòng bị bỏ). */
export function chuanLinkW9(link) {
  if (typeof link !== 'string') return null;
  const s = link.trim().replace(/[?#].*$/s, '');
  return laLinkW9(s) ? s : null;
}

function giaTriLienHeHopLe(loai, giaTri) {
  if (!LOAI_LIEN_HE.includes(loai) || typeof giaTri !== 'string' || !giaTri.length || [...giaTri].length > TRAN.gia_tri_lien_he || /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(giaTri)) return false;
  if (loai === 'sdt') return laSdtDaChuanHoa(giaTri);
  if (loai === 'email') return /^[^\s@]+@[^\s@]+$/.test(giaTri);
  return true;
}

export const thongKeMoi = () => ({ truongBiCat: 0, dongW9Bo: 0, lienHeBo: 0, daLoaiBo: 0, doanhNghiepL4Bo: 0, logoBo: 0 });

// Tình trạng MỌI doanh nghiệp (không chỉ của lượt này): nguồn của thu_hoi.co / hien_trang.
async function docDoanhNghiep(pool) {
  const { rows } = await pool.query(
    `SELECT d.id, d.khoa, d.trang_thai, d.ly_do_loai,
            EXISTS (SELECT 1 FROM scout.lien_he l JOIN scout.co_so c ON c.id = l.co_so_id WHERE c.doanh_nghiep_id = d.id AND l.loai = 'sdt' AND l.dung_duoc) AS goi_duoc
       FROM scout.doanh_nghiep d ORDER BY d.id`);
  return rows;
}

/** `thu_hoi` TOÀN CỤC (D5 bước 2) + bảng tra mã → tình trạng. Dùng chung cho lô đẩy và cho việc thu hồi riêng (xoa-lien-he, don, --thu-hoi). */
export async function dungThuHoi(pool, khoa) {
  const dn = await docDoanhNghiep(pool);
  const co = []; const hienTrang = [];
  for (const d of dn) {
    const id = dinhDanhCua(khoa, d.khoa);
    if (d.ly_do_loai === 'L4') { co.push(id); continue; }
    hienTrang.push({ dinh_danh: id, loai_ly_do: d.trang_thai === 'Đã loại' && LY_DO_HIEN_THI.includes(d.ly_do_loai) ? d.ly_do_loai : null, co_so_goi_duoc: d.goi_duoc === true });
  }
  // dấu vân còn tồn tại ở scout (liên hệ dùng được của doanh nghiệp không L4 + W9 của mọi hồ sơ soi): kho xoá liên hệ / W9 KHÔNG nằm trong tập này
  const dauVanCon = new Set();
  const { rows: lh } = await pool.query(
    `SELECT d.khoa, l.loai, l.gia_tri FROM scout.lien_he l JOIN scout.co_so c ON c.id = l.co_so_id JOIN scout.doanh_nghiep d ON d.id = c.doanh_nghiep_id
      WHERE l.dung_duoc AND d.ly_do_loai IS DISTINCT FROM 'L4'`);
  for (const r of lh) if (giaTriLienHeHopLe(r.loai, r.gia_tri)) dauVanCon.add(dauVanCua(khoa, r.khoa, r.loai, r.gia_tri));
  const { rows: w9 } = await pool.query(
    `SELECT d.khoa, k.link FROM scout.ket_luan k JOIN scout.ho_so_soi h ON h.id = k.ho_so_id JOIN scout.doanh_nghiep d ON d.id = h.doanh_nghiep_id
      WHERE k.ma = 'W9' AND d.ly_do_loai IS DISTINCT FROM 'L4'`);
  for (const r of w9) { const link = chuanLinkW9(r.link); if (link) dauVanCon.add(dauVanCua(khoa, r.khoa, 'w9', link)); }
  // D12: doanh nghiệp (không L4) còn bản sao logo ở Mac mini; logo ở kho của doanh nghiệp ngoài danh sách này bị xoá (xoá theo yêu cầu, `go-logo`, hết hạn lưu).
  const { rows: lg } = await pool.query(
    `SELECT DISTINCT d.khoa FROM scout.logo g JOIN scout.ho_so_soi h ON h.id = g.ho_so_id JOIN scout.doanh_nghiep d ON d.id = h.doanh_nghiep_id WHERE d.ly_do_loai IS DISTINCT FROM 'L4'`);
  return { co, hien_trang: hienTrang, dau_van_con: [...dauVanCon], logo_con: lg.map((r) => dinhDanhCua(khoa, r.khoa)).sort() };
}

const THU = ['ten_hien_thi', 'logo', 'mau_chu_dao', 'mau_phu', 'mo_ta_ngan', 'dia_chi_web'];
const CHU_NGAN = new Set(['ten_hien_thi', 'mo_ta_ngan']);

/** Thương hiệu + bản sao logo của các hồ sơ soi (đúng hồ sơ đã chấm của từng doanh nghiệp). Hồ sơ chưa có dòng nào (soi trước khi có việc này) → Map không có khoá đó. */
async function docThuongHieu(pool, hoSoIds) {
  if (!hoSoIds.length) return { th: new Map(), logo: new Map() };
  const { rows } = await pool.query(
    `SELECT ho_so_id, thu, gia_tri, ca_vang, muc_chung_cu, nguon_so, link, to_char(ngay_xem, 'YYYY-MM-DD') AS ngay_xem FROM scout.thuong_hieu WHERE ho_so_id = ANY($1::bigint[]) ORDER BY ho_so_id, thu`, [hoSoIds]);
  const { rows: lg } = await pool.query('SELECT ho_so_id, loai, rong, cao, du_lieu FROM scout.logo WHERE ho_so_id = ANY($1::bigint[])', [hoSoIds]);
  const th = new Map();
  for (const r of rows) { if (!th.has(String(r.ho_so_id))) th.set(String(r.ho_so_id), []); th.get(String(r.ho_so_id)).push(r); }
  return { th, logo: new Map(lg.map((r) => [String(r.ho_so_id), r])) };
}

function tenNganhHienThi(nganh, phanKhuc) {
  if (phanKhuc) return phanKhuc;
  try { return napNganh(nganh).ten ?? nganh; } catch { return nganh; }
}

/**
 * Dựng lô cho MỘT lượt scout. @param opts { dayDu = false, khoaDinhDanh (bắt buộc), thongKe (đối tượng `thongKeMoi()`, được điền số cắt / bỏ để lệnh in),
 *   logoTran: { tranByte, daCo: Map<định danh, byte logo đang ở kho> } — trần TỔNG bản sao logo trên trang (37 R111): vượt thì KHÔNG đưa logo mới vào lô, đếm ở thongKe.logoBo }
 * Chữ từ Maps / web được cắt về trần TRƯỚC khi `kiemLo` chạy (X-6); dòng W9 có link sai khuôn bị bỏ.
 */
export async function dungLo(pool, luotId, { dayDu = false, khoaDinhDanh, thongKe = thongKeMoi(), logoTran = null } = {}) {
  if (!khoaDinhDanh) throw new LoiNghiepVu('Thiếu khoá băm định danh (SCOUT_TRANG_DINH_DANH_KEY).');
  const tk = thongKe;
  const du = await layBangScout(pool, luotId, { dayDu });
  const { rows: [luotRow] } = await pool.query('SELECT mo_luc FROM scout.luot_tim WHERE id = $1', [luotId]);
  const dnAll = await docDoanhNghiep(pool);
  const theoId = new Map(dnAll.map((d) => [Number(d.id), d]));
  const id = (doanhNghiepId) => { const d = theoId.get(Number(doanhNghiepId)); return d ? { d, dinh: dinhDanhCua(khoaDinhDanh, d.khoa) } : null; };

  const dong = []; const thay = new Set();
  const them = (doanhNghiepId, rest) => {
    const x = id(doanhNghiepId);
    if (!x) return null;
    if (x.d.ly_do_loai === 'L4') { tk.doanhNghiepL4Bo += 1; return null; } // L4: không có dòng nào (P-39)
    if (thay.has(x.dinh)) return null;
    thay.add(x.dinh);
    const ten = catChu(rest.ten, TRAN.ten, tk)?.trim();
    dong.push({ dinh_danh: x.dinh, ma_may: Number(doanhNghiepId), loai_dong: rest.loai_dong, ten: ten || '(không tên)', nhom_khach: NHOM_KHACH.includes(rest.nhom_khach) ? rest.nhom_khach : null, phan_khuc: catChu(rest.phan_khuc ?? null, 60, tk),
      diem: null, hang_may: null, hang: null, cho_xem_lai: null, xac_nhan_ket_qua: null, ghi_chu_xac_nhan: null, ly_do_hang: null, tieu_chi: null, so_truc_tiep: null, so_suy_luan: null, so_khong_ro: null, nguon_thieu: null, dieu_kien: null, ly_do_loai: null, ...rest.them });
    return x;
  };
  const daCham = [];
  for (const b of du.bang) {
    const x = them(b.doanhNghiepId, { ten: b.ten, loai_dong: 'da_cham', nhom_khach: b.nhomKhach, phan_khuc: b.phanKhuc, them: {
      nganh_hien_thi: catChu(tenNganhHienThi(du.luot.nganh, b.phanKhuc), 100, tk)?.trim() || null,
      diem: b.diem, hang_may: b.hangMay, hang: b.hang, cho_xem_lai: b.choXemLai === true, xac_nhan_ket_qua: b.xacNhanKetQua ?? null, ghi_chu_xac_nhan: catChu(b.ghiChuXacNhan ?? null, TRAN.ly_do, tk), ly_do_hang: catChu(b.lyDoHang ?? null, 60, tk),
      tieu_chi: Object.fromEntries(TIEU_CHI.map((m) => [m, { diem: b.tieuChi[m].diem, ly_do: catChu(b.tieuChi[m].ly_do ?? null, TRAN.ly_do, tk) }])),
      so_truc_tiep: b.soTrucTiep, so_suy_luan: b.soSuyLuan, so_khong_ro: b.soKhongRo, nguon_thieu: (b.nguonThieu ?? []).slice(0, 50).map((n) => catChu(n, 60, tk))
    } });
    if (x) daCham.push({ b, dinh: x.dinh, khoa: x.d.khoa });
  }
  for (const c of du.chuaDuDuLieu) them(c.doanhNghiepId, { ten: c.ten, loai_dong: 'chua_du_du_lieu', them: { dieu_kien: c.dieuKienThieu ?? [] } });
  for (const c of du.khongNhan) them(c.doanhNghiepId, { ten: c.ten, loai_dong: 'khong_nhan', them: { dieu_kien: c.dieuKienKhongDat ?? [] } });
  for (const c of du.daLoai) {
    if (c.lyDo === 'L4') { tk.doanhNghiepL4Bo += 1; continue; }
    if (!LY_DO_HIEN_THI.includes(c.lyDo)) { tk.daLoaiBo += 1; continue; } // Đã loại mà không có lý do L1 / L3 / L5: không đủ để hiện (kiemLo bắt buộc)
    them(c.doanhNghiepId, { ten: c.ten, loai_dong: 'da_loai', them: { ly_do_loai: c.lyDo } });
  }

  const lo = {
    luot: {
      ma_luot: Number(luotId), mo_luc: new Date(luotRow.mo_luc).toISOString(), nganh: du.luot.nganh, khu_vuc: du.luot.khuVuc, trang_thai_luot: du.luot.trangThai,
      ly_do_dung: catChu(du.luot.lyDoDung ?? null, TRAN.ly_do, tk), day_du: dayDu === true, la_mau: false,
      phan_phu: { tienDo: du.tienDo, thoiGian: du.thoiGian, nhanhDungLoiSuat: du.nhanhDungLoiSuat }
    },
    dong
  };

  if (dayDu === true) {
    const caNhan = new Map();
    const { rows: loaiLh } = await pool.query(
      `SELECT c.doanh_nghiep_id, l.loai, l.gia_tri, bool_or(l.loai_lien_he = 'co_the_ca_nhan') AS ca_nhan FROM scout.lien_he l JOIN scout.co_so c ON c.id = l.co_so_id
        WHERE l.dung_duoc AND c.doanh_nghiep_id = ANY($1::bigint[]) GROUP BY 1, 2, 3`, [daCham.map((x) => x.b.doanhNghiepId)]);
    for (const r of loaiLh) caNhan.set(`${r.doanh_nghiep_id}|${r.loai}|${r.gia_tri}`, r.ca_nhan === true);
    const lienHe = []; const w9 = []; const daCo = new Set();
    for (const { b, dinh, khoa } of daCham) {
      let thuTu = 0;
      for (const l of b.lienHe ?? []) {
        if (!giaTriLienHeHopLe(l.loai, l.gia_tri)) { tk.lienHeBo += 1; continue; }
        const dauVan = dauVanCua(khoaDinhDanh, khoa, l.loai, l.gia_tri);
        if (daCo.has(`l|${dinh}|${dauVan}`)) continue;
        daCo.add(`l|${dinh}|${dauVan}`);
        lienHe.push({ dinh_danh: dinh, dau_van: dauVan, loai: l.loai, gia_tri: l.gia_tri, chi_nguoi_goi: l.chiNguoiGoi === true, co_the_ca_nhan: caNhan.get(`${b.doanhNghiepId}|${l.loai}|${l.gia_tri}`) ?? true, thu_tu: Math.min(thuTu++, 32767) });
      }
      for (const w of b.w9 ?? []) {
        const link = chuanLinkW9(w.link);
        if (!link) { tk.dongW9Bo += 1; continue; } // X-6: link không an toàn / sai khuôn → bỏ dòng (đếm, không in link)
        const dauVan = dauVanCua(khoaDinhDanh, khoa, 'w9', link);
        if (daCo.has(`w|${dinh}|${dauVan}`)) continue;
        daCo.add(`w|${dinh}|${dauVan}`);
        w9.push({ dinh_danh: dinh, dau_van: dauVan, nhan: catChu(w.gia_tri ?? null, TRAN.nhan_w9, tk), link });
      }
    }
    lo.lien_he = lienHe; lo.w9 = w9;
  }
  // F-003 (D12, P-66): thương hiệu + logo đi cùng bản rút gọn, của doanh nghiệp Đã chấm. Chưa có dòng nào ở DB → sáu dòng "chưa thu" (R109); máy không điền thay.
  const tho = await docThuongHieu(pool, daCham.map((x) => x.b.hoSoId).filter(Boolean));
  lo.thuong_hieu = []; lo.logo = [];
  let tong = logoTran ? [...logoTran.daCo.values()].reduce((a, n) => a + n, 0) : 0;
  for (const { b, dinh } of daCham) {
    const ds = tho.th.get(String(b.hoSoId));
    for (const thu of THU) {
      const r = ds?.find((x) => x.thu === thu);
      if (!r) { lo.thuong_hieu.push({ dinh_danh: dinh, thu, gia_tri: null, ca_vang: 'chưa thu', muc_chung_cu: null, nguon_so: null, link: null, ngay_xem: null }); continue; }
      lo.thuong_hieu.push({ dinh_danh: dinh, thu, gia_tri: r.gia_tri === null ? null : (CHU_NGAN.has(thu) ? catChu(r.gia_tri, TRAN.ten, tk) : r.gia_tri), ca_vang: r.ca_vang, muc_chung_cu: r.muc_chung_cu, nguon_so: r.nguon_so, link: r.link, ngay_xem: r.ngay_xem });
    }
    const g = tho.logo.get(String(b.hoSoId));
    if (!g) continue;
    const byte = g.du_lieu.length; const cu = logoTran?.daCo.get(dinh) ?? 0;
    if (logoTran && tong - cu + byte > logoTran.tranByte && byte > cu) { tk.logoBo += 1; continue; } // vượt trần tổng: KHÔNG đẩy logo mới (logo cũ của chính doanh nghiệp này vẫn ở kho)
    tong += byte - cu;
    lo.logo.push({ dinh_danh: dinh, loai: g.loai, rong: g.rong, cao: g.cao, du_lieu: new Uint8Array(g.du_lieu) });
  }
  lo.thu_hoi = await dungThuHoi(pool, khoaDinhDanh);
  return lo;
}

/**
 * Khoá băm định danh cho lệnh nối kho. Thiếu khoá thì SINH rồi dừng nếu kho đã có dữ liệu thật: băm khác khoá cũ nên thu hồi sẽ không khớp gì
 * (chủ phải gỡ kho từng lượt bằng `day-trang --go-luot <mã> --xac-nhan` rồi đẩy lại). `kho` null (chế độ --thu) → không ghi file, dùng khoá tạm.
 */
export async function khoaChoKho(kho) {
  if (!kho) return process.env.SCOUT_TRANG_DINH_DANH_KEY || 'khoa-tam-chi-de-thu';
  const { khoa, vuaSinh, luu } = layKhoaDinhDanh();
  if (vuaSinh) {
    const { rows: [r] } = await kho.query('SELECT count(*)::int AS n FROM trang.doanh_nghiep WHERE NOT la_mau');
    if (r.n > 0) throw new LoiNghiepVu('Khoá băm định danh (SCOUT_TRANG_DINH_DANH_KEY) vừa được tạo MỚI mà kho của trang đã có dữ liệu thật: băm mới không khớp băm cũ. DỪNG, chưa ghi gì. Gỡ từng lượt khỏi kho bằng "scout day-trang --go-luot <mã> --xac-nhan", rồi đẩy lại từng lượt. (Khoá mới CHƯA được lưu.)', 1);
    luu(); // kho trống: an toàn giữ khoá mới cho các lần sau
  }
  return khoa;
}
