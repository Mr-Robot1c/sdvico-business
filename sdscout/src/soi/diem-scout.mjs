// Chấm 8 tiêu chí T1–T8 thang 100, hạng A/B/C, ba luật cứng (spec 32 §6.4, R46, R47, R51–R53). HÀM THUẦN: không mạng, không DB, không AI.
// Điểm do code tính từ hồ sơ soi đã kiểm; bước AI không chấm (R47). Không có bằng chứng = 0 điểm, dữ kiện gốc vẫn null (R46).
// Mỗi tiêu chí trả { diem, ly_do, link? }: ly_do = null khi có điểm hoặc khi đã đo ra giá trị thấp; 'không rõ' = đã tìm, không thấy;
// 'nguồn chưa mở' = mọi nguồn nuôi tiêu chí đó CHƯA được code / chưa kiểm được (R46: hai lý do không gộp).

export const KHONG_RO = 'không rõ';
export const NGUON_CHUA_MO = 'nguồn chưa mở';
export const PHAN_HE_SOI = ['P3', 'P4', 'P8']; // QD-028: chỉ soi Kho, Thu/Chi, Tổng quan
export const MUC_W = ['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'W8']; // W9 chỉ ghi nhận, không vào điểm (R45)

// Nguồn chưa được code ở lát 1 (spec §6.6 / ADR D9). Caller có thể truyền danh sách khác khi nguồn được mở.
export const NGUON_CHUA_MO_LAT_1 = ['loi_danh_gia_maps', 'phan_hoi_danh_gia_maps', 'bai_dang_trang_chinh_thuc', 'tin_tuyen_dung_ben_thu_ba'];

const nua = (toiDa) => toiDa / 2;
const ketQua = (diem, link) => ({ diem, ly_do: null, ...(link ? { link } : {}) });

// Gắn lý do cho tiêu chí 0 điểm không có bằng chứng.
function khongBangChung(nguonNuoi, chuaKiemDuoc) {
  const tatCaChuaMo = nguonNuoi.length > 0 && nguonNuoi.every((n) => chuaKiemDuoc.includes(n));
  return { diem: 0, ly_do: tatCaChuaMo ? NGUON_CHUA_MO : KHONG_RO };
}

export function chamT1(mauNganh, cfg) {
  const t = cfg.tieu_chi.T1.toi_da;
  if (mauNganh === 'co') return ketQua(t);
  if (mauNganh === 'gan') return ketQua(nua(t));
  return { diem: 0, ly_do: KHONG_RO }; // chủ chưa khai mẫu ngành (C1): R52 sẽ chặn hạng A
}

// T2: >= 30 nhân sự hoặc >= 3 điểm kinh doanh → đủ; 10–29 nhân sự → nửa; còn lại (dưới 10, đúng 2 điểm, không rõ) → 0.
export function chamT2({ soNhanSu = null, soDiemKinhDoanh = null, linkNhanSu = null, linkDiemKinhDoanh = null }, cfg) {
  const c = cfg.tieu_chi.T2;
  if (soNhanSu != null && soNhanSu >= c.nhan_su_du) return ketQua(c.toi_da, linkNhanSu);
  if (soDiemKinhDoanh != null && soDiemKinhDoanh >= c.diem_kinh_doanh_du) return ketQua(c.toi_da, linkDiemKinhDoanh);
  if (soNhanSu != null && soNhanSu >= c.nhan_su_nua) return ketQua(nua(c.toi_da), linkNhanSu);
  const coBangChung = soNhanSu != null || (soDiemKinhDoanh != null && soDiemKinhDoanh >= 2);
  return coBangChung ? ketQua(0) : { diem: 0, ly_do: KHONG_RO };
}

// Số mục thiếu trên ĐÚNG 8 mục W1–W8; "không rõ" không tính là thiếu (R45); W9 không vào.
export function demMucThieu(w) {
  let soThieu = 0;
  let soCo = 0;
  for (const m of MUC_W) { if (w?.[m] === 'thiếu') soThieu++; else if (w?.[m] === 'có') soCo++; }
  return { so_thieu: soThieu, mau_so: MUC_W.length, so_co_bang_chung: soThieu + soCo };
}

export function chamT3(w, cfg) {
  const c = cfg.tieu_chi.T3;
  const { so_thieu: thieu, so_co_bang_chung: coBc } = demMucThieu(w);
  if (thieu >= c.thieu_du) return ketQua(c.toi_da);
  if (thieu >= c.thieu_nua) return ketQua(nua(c.toi_da));
  return coBc > 0 ? ketQua(0) : { diem: 0, ly_do: KHONG_RO };
}

// phanHe: { P3: { thuCong: true|false|null, muc: 'thấy trực tiếp'|'suy luận'|'không rõ' }, P4, P8 }. Chỉ ba phân hệ được đếm; khoá khác bị bỏ (AC-189).
// Chỉ "thấy trực tiếp" mới đếm (R43: suy luận không đếm vào số phân hệ thủ công).
export function demPhanHeThuCong(phanHe) {
  return PHAN_HE_SOI.filter((p) => phanHe?.[p]?.thuCong === true && phanHe[p].muc === 'thấy trực tiếp').length;
}

export function chamT4(phanHe, cfg, chuaKiemDuoc = []) {
  const c = cfg.tieu_chi.T4;
  const so = demPhanHeThuCong(phanHe);
  const lyDoPhanHe = Object.fromEntries(PHAN_HE_SOI.map((p) => {
    const ph = phanHe?.[p];
    if (ph && ph.muc !== KHONG_RO) return [p, ph.thuCong === true ? ph.muc : 'không thấy dấu hiệu'];
    return [p, khongBangChung(cfg.nguon_nuoi_phan_he[p], chuaKiemDuoc).ly_do];
  }));
  const r = so >= c.phan_he_du ? ketQua(c.toi_da) : so >= c.phan_he_nua ? ketQua(nua(c.toi_da)) : null;
  if (r) return { ...r, phan_he: lyDoPhanHe };
  const coBc = PHAN_HE_SOI.some((p) => phanHe?.[p] && phanHe[p].muc !== KHONG_RO);
  return { ...(coBc ? ketQua(0) : khongBangChung(cfg.nguon_nuoi_tieu_chi.T4, chuaKiemDuoc)), phan_he: lyDoPhanHe };
}

// T5: mở điểm kinh doanh mới → đủ; tuyển >= 5 vị trí trong 6 tháng → đủ; 1–4 → nửa. Số vị trí 0 hoặc null = chưa thấy bằng chứng.
export function chamT5({ soViTri = null, moDiemMoi = false, link = null }, cfg, chuaKiemDuoc = []) {
  const c = cfg.tieu_chi.T5;
  if (moDiemMoi) return ketQua(c.toi_da, link);
  if (soViTri != null && soViTri >= c.vi_tri_du) return ketQua(c.toi_da, link);
  if (soViTri != null && soViTri >= c.vi_tri_nua) return ketQua(nua(c.toi_da), link);
  return khongBangChung(cfg.nguon_nuoi_tieu_chi.T5, chuaKiemDuoc);
}

// thanPhien: { 'giao trễ': 3, 'sai đơn': 0, … } số than phiền theo loại trong 12 tháng; null = không rõ (nguồn chưa đọc).
export function chamT6(thanPhien, cfg, chuaKiemDuoc = []) {
  const c = cfg.tieu_chi.T6;
  if (thanPhien == null) return khongBangChung(cfg.nguon_nuoi_tieu_chi.T6, chuaKiemDuoc);
  const soVung = Math.max(0, ...Object.values(thanPhien));
  const tong = Object.values(thanPhien).reduce((a, b) => a + b, 0);
  if (soVung >= c.cung_loai_du) return ketQua(c.toi_da);
  if (tong >= c.cung_loai_nua) return ketQua(nua(c.toi_da)); // có than phiền nhưng chưa đủ 3 cùng loại
  return ketQua(0);
}

// congNghe: { chuaDung: true (có bằng chứng chưa dùng phần mềm quản lý), loaiPhanMem: 'roi'|'tong_the'|null }.
export function chamT7({ congNghe = {}, nhomKhach = null }, cfg, chuaKiemDuoc = []) {
  const t = cfg.tieu_chi.T7.toi_da;
  if (nhomKhach === 'Lớn bị bỏ rơi' || congNghe.chuaDung === true) return ketQua(t);
  if (congNghe.loaiPhanMem === 'roi') return ketQua(nua(t));
  if (congNghe.loaiPhanMem === 'tong_the') return ketQua(0);
  return khongBangChung(cfg.nguon_nuoi_tieu_chi.T7, chuaKiemDuoc); // "không thấy dấu hiệu phần mềm" = không rõ = 0 (R46, khác QD-020)
}

// T8: email công ty VÀ >= 1 kênh khác → đủ; đúng một kênh, hoặc nhiều kênh không có email công ty → nửa; không kênh → 0.
export function chamT8(kenh, cfg) {
  const t = cfg.tieu_chi.T8.toi_da;
  const s = new Set(kenh);
  if (s.has('email') && s.size >= 2) return ketQua(t);
  if (s.size >= 1) return ketQua(nua(t));
  return ketQua(0);
}

// Tỉ lệ suy luận = số kết luận suy luận ÷ số kết luận khác "không rõ". Không có kết luận nào → null (không gắn cờ).
export function tiLeSuyLuan(mucChungCu) {
  const co = mucChungCu.filter((m) => m !== KHONG_RO);
  if (co.length === 0) return null;
  return co.filter((m) => m === 'suy luận').length / co.length;
}

// Hạng theo ngưỡng, rồi luật cứng 1 (T8 = 0 → không A), luật cứng 2 (T1 = 0 → cao nhất B), luật cứng 3 (suy luận > 1/2 → chờ xem lại).
export function xepHang({ diemScout, t1, t8, tiLe }, cfg) {
  let hang = diemScout >= cfg.hang.A_tu ? 'A' : diemScout >= cfg.hang.B_tu ? 'B' : 'C';
  const lyDo = [];
  if (hang === 'A' && t8 === 0) { hang = 'B'; lyDo.push('luật cứng 1'); }
  if (t1 === 0 && diemScout >= cfg.hang.A_tu) { hang = 'B'; lyDo.push('luật cứng 2'); }
  return { hang, ly_do_hang: lyDo.length ? lyDo.join(', ') : null, cho_xem_lai: tiLe != null && tiLe > cfg.cho_xem_lai_khi_ti_le_suy_luan_tren };
}

const gom = (t, cfg, chuaKiemDuoc) => Object.entries(cfg.nguon_nuoi_tieu_chi).flatMap(([tc, ns]) => (t[tc] ? ns.filter((n) => chuaKiemDuoc.includes(n)).map((nguon) => ({ tieu_chi: tc, nguon })) : []));

/**
 * chamDiem(dauVao, cfg) — cfg = config/diem-scout.json.
 * dauVao: mauNganh · soNhanSu · soDiemKinhDoanh · linkNhanSu · linkDiemKinhDoanh · w {W1..W8} · phanHe · soViTri · moDiemMoi · linkTangTruong
 *         · thanPhien · congNghe · nhomKhach · kenh (Set|mảng loại kênh) · mucChungCu [mức của mọi kết luận trong hồ sơ] · nguonChuaKiemDuoc
 */
export function chamDiem(dv, cfg) {
  const chua = dv.nguonChuaKiemDuoc ?? [];
  const tc = {
    T1: chamT1(dv.mauNganh ?? null, cfg),
    T2: chamT2({ soNhanSu: dv.soNhanSu ?? null, soDiemKinhDoanh: dv.soDiemKinhDoanh ?? null, linkNhanSu: dv.linkNhanSu, linkDiemKinhDoanh: dv.linkDiemKinhDoanh }, cfg),
    T3: chamT3(dv.w, cfg),
    T4: chamT4(dv.phanHe, cfg, chua),
    T5: chamT5({ soViTri: dv.soViTri ?? null, moDiemMoi: dv.moDiemMoi === true, link: dv.linkTangTruong }, cfg, chua),
    T6: chamT6(dv.thanPhien ?? null, cfg, chua),
    T7: chamT7({ congNghe: dv.congNghe ?? {}, nhomKhach: dv.nhomKhach ?? null }, cfg, chua),
    T8: chamT8(dv.kenh ?? [], cfg)
  };
  const diem = Array.from({ length: 8 }, (_, i) => tc[`T${i + 1}`].diem);
  const diemScout = diem.reduce((a, b) => a + b, 0);
  const tiLe = tiLeSuyLuan(dv.mucChungCu ?? []);
  return {
    tieu_chi: tc, diem, diem_scout: diemScout,
    ...xepHang({ diemScout, t1: diem[0], t8: diem[7], tiLe }, cfg),
    ti_le_suy_luan: tiLe,
    nguon_thieu: gom(tc, cfg, chua),
    so_muc_thieu: demMucThieu(dv.w).so_thieu, mau_so_muc: MUC_W.length,
    so_phan_he_thu_cong: demPhanHeThuCong(dv.phanHe)
  };
}
