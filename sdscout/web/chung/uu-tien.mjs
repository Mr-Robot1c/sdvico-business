// Lớp xếp ưu tiên của trang (34 R79–R82, R92; ADR 0005 D7). HÀM THUẦN: không import gì, không IO, không đồng hồ.
// Chỉ SẮP XẾP và viết câu lý do; không tạo điểm mới, không sửa hạng (R78).
// Dòng đầu vào là dòng Đã chấm kiểu cột của kho: { ma_may, dinh_danh, diem, hang, hang_may, cho_xem_lai, xac_nhan_ket_qua,
// so_truc_tiep, so_suy_luan, co_so_goi_duoc }; `hang` là hạng HIỆU LỰC (Mac mini đã tính), `co_so_goi_duoc` true | false | null (chưa rõ).

export const TRANG_THAI_THEO_DOI = ['Chưa xử lý', 'Đang liên hệ', 'Đã chào', 'Bỏ qua'];
export const BAC_HANG = ['A', 'A_cho_xem_lai', 'B', 'C'];
const NHOM_VIEC_MAC_DINH = ['Cần làm ngay', 'Đang liên hệ', 'Nên làm', 'Để sau', 'Đã chào', 'Bỏ qua'];
const KHOA_K2_K5 = { bac_hang: 'k2', diem: 'k3', ti_le_suy_luan: 'k4', co_so_goi_duoc: 'k5' };

// Bộ mặc định của 34 R80 / §6.2 — dùng khi file cấu hình thiếu hoặc hỏng (R82).
export const CAU_HINH_MAC_DINH = Object.freeze({
  nhom_viec: NHOM_VIEC_MAC_DINH,
  bang_nhom: {
    'Chưa xử lý': { A: 'Cần làm ngay', A_cho_xem_lai: 'Nên làm', B: 'Nên làm', C: 'Để sau' },
    'Đang liên hệ': { A: 'Đang liên hệ', A_cho_xem_lai: 'Đang liên hệ', B: 'Đang liên hệ', C: 'Đang liên hệ' },
    'Đã chào': { A: 'Đã chào', A_cho_xem_lai: 'Đã chào', B: 'Đã chào', C: 'Đã chào' },
    'Bỏ qua': { A: 'Bỏ qua', A_cho_xem_lai: 'Bỏ qua', B: 'Bỏ qua', C: 'Bỏ qua' }
  },
  khoa: ['bac_hang', 'diem', 'ti_le_suy_luan', 'co_so_goi_duoc'],
  loai_lien_he_goi_duoc: ['sdt'],
  tran_ghi_chu: 1000
});

const laTapHopBang = (mang, chuan) => Array.isArray(mang) && mang.length === chuan.length && new Set(mang).size === chuan.length && chuan.every((x) => mang.includes(x));

// Nhận giá trị đã đọc (đối tượng, chuỗi JSON, hoặc undefined/null khi file thiếu) → { cauHinh, dungMacDinh }.
// Sai khuôn ở BẤT KỲ chỗ nào → cả bộ mặc định + dungMacDinh = true (trang ghi "đang dùng cấu hình ưu tiên mặc định").
export function docCauHinhUuTien(giaTriTho) {
  let g = giaTriTho;
  try { if (typeof g === 'string') g = JSON.parse(g); } catch { g = null; }
  const hopLe = g && typeof g === 'object' && !Array.isArray(g)
    && laTapHopBang(g.nhom_viec, NHOM_VIEC_MAC_DINH)
    && laTapHopBang(g.khoa, Object.keys(KHOA_K2_K5))
    && g.bang_nhom && typeof g.bang_nhom === 'object'
    && TRANG_THAI_THEO_DOI.every((t) => g.bang_nhom[t] && BAC_HANG.every((b) => NHOM_VIEC_MAC_DINH.includes(g.bang_nhom[t][b])))
    && Array.isArray(g.loai_lien_he_goi_duoc) && g.loai_lien_he_goi_duoc.every((x) => typeof x === 'string')
    && Number.isInteger(g.tran_ghi_chu) && g.tran_ghi_chu >= 1 && g.tran_ghi_chu <= 10000;
  if (!hopLe) return { cauHinh: CAU_HINH_MAC_DINH, dungMacDinh: true };
  return {
    cauHinh: { nhom_viec: [...g.nhom_viec], bang_nhom: g.bang_nhom, khoa: [...g.khoa], loai_lien_he_goi_duoc: [...g.loai_lien_he_goi_duoc], tran_ghi_chu: g.tran_ghi_chu },
    dungMacDinh: false
  };
}

// Bậc hạng cho k2: A | A_cho_xem_lai | B | C. Đầu vào là hạng hiệu lực + cờ chờ xem lại (R78: A chờ xem lại tách riêng).
export function bacHang(dong) {
  if (dong.hang === 'A' && dong.cho_xem_lai === true) return 'A_cho_xem_lai';
  if (dong.hang === 'A' || dong.hang === 'B' || dong.hang === 'C') return dong.hang;
  throw new Error(`hạng không hợp lệ: ${String(dong.hang)}`);
}

// R80. Trạng thái lạ → coi như "Chưa xử lý" (không có dòng theo dõi = Chưa xử lý).
export function nhomViec(dong, trangThai, cauHinh = CAU_HINH_MAC_DINH) {
  const t = TRANG_THAI_THEO_DOI.includes(trangThai) ? trangThai : 'Chưa xử lý';
  return cauHinh.bang_nhom[t][bacHang(dong)];
}

const tongKetLuan = (d) => (d.so_truc_tiep ?? 0) + (d.so_suy_luan ?? 0);
const chuaCoKetLuan = (d) => tongKetLuan(d) === 0;
const rankGoiDuoc = (d) => (d.co_so_goi_duoc === true ? 0 : 1); // false và null cùng hạng: bản chụp không có dữ kiện → k5 không tách ai (AC-233)

// So hai tỉ lệ suy luận bằng nhân chéo số nguyên (không dùng số thực): âm = a thấp hơn (đứng trên); "chưa có kết luận" đứng sau cùng (AC-210, AC-215).
function soTiLe(a, b) {
  const na = chuaCoKetLuan(a); const nb = chuaCoKetLuan(b);
  if (na || nb) return na === nb ? 0 : na ? 1 : -1;
  return a.so_suy_luan * tongKetLuan(b) - b.so_suy_luan * tongKetLuan(a);
}

const dau = (x) => (x < 0 ? -1 : x > 0 ? 1 : 0);

/** @returns {{ kq: -1|0|1, khoaQuyetDinh: 'k1'|'k2'|'k3'|'k4'|'k5'|'k6'|null }} kq < 0: a đứng trên b. */
export function soSanh(a, b, cauHinh = CAU_HINH_MAC_DINH) {
  const nhomA = cauHinh.nhom_viec.indexOf(a.nhom_viec ?? nhomViec(a, 'Chưa xử lý', cauHinh));
  const nhomB = cauHinh.nhom_viec.indexOf(b.nhom_viec ?? nhomViec(b, 'Chưa xử lý', cauHinh));
  const k = [['k1', () => nhomA - nhomB]];
  const bang = {
    bac_hang: () => BAC_HANG.indexOf(bacHang(a)) - BAC_HANG.indexOf(bacHang(b)),
    diem: () => b.diem - a.diem,
    ti_le_suy_luan: () => soTiLe(a, b),
    co_so_goi_duoc: () => rankGoiDuoc(a) - rankGoiDuoc(b)
  };
  for (const ten of cauHinh.khoa) k.push([KHOA_K2_K5[ten], bang[ten]]);
  k.push(['k6', () => a.ma_may - b.ma_may]);
  for (const [ten, f] of k) { const d = dau(f()); if (d !== 0) return { kq: d, khoaQuyetDinh: ten }; }
  return { kq: 0, khoaQuyetDinh: null };
}

const soVn = (x) => String(x).replace('.', ',');
const lowerTrangThai = (t) => (TRANG_THAI_THEO_DOI.includes(t) ? t.toLowerCase() : 'chưa xử lý');
const chuHang = (d) => {
  const bac = bacHang(d);
  if (bac === 'A_cho_xem_lai') return 'hạng A chờ xem lại';
  if (bac === 'B' && d.hang_may === 'A' && d.xac_nhan_ket_qua === 'bac') return 'hạng B (hạng A đã bị bác)';
  return `hạng ${bac}`;
};
const chuTiLe = (d) => (chuaCoKetLuan(d) ? 'chưa có kết luận' : `${d.so_suy_luan} trên ${tongKetLuan(d)} kết luận là suy luận`);
const chuGoiDuoc = (d) => (d.co_so_goi_duoc === true ? 'có số gọi được' : d.co_so_goi_duoc === false ? 'không có số gọi được' : 'chưa rõ số gọi được');

// R81: MỘT câu, đủ năm dữ kiện theo thứ tự nhóm việc, hạng (+ trạng thái), điểm, tỉ lệ suy luận, số gọi được.
export function cauLyDo(dong, trangThai = 'Chưa xử lý', cauHinh = CAU_HINH_MAC_DINH) {
  return `${nhomViec(dong, trangThai, cauHinh)}: ${chuHang(dong)}, ${lowerTrangThai(trangThai)} · ${soVn(dong.diem)} điểm · ${chuTiLe(dong)} · ${chuGoiDuoc(dong)}`;
}

// Vì sao a đứng trên b: CHỈ nêu khoá quyết định (AC-212). Hoà tới k5 → "bằng nhau mọi mặt, xếp theo mã".
export function lyDoSoSanh(a, b, cauHinh = CAU_HINH_MAC_DINH) {
  const { kq, khoaQuyetDinh } = soSanh(a, b, cauHinh);
  const [tren, duoi] = kq <= 0 ? [a, b] : [b, a];
  const nhom = (d) => d.nhom_viec ?? nhomViec(d, 'Chưa xử lý', cauHinh);
  switch (khoaQuyetDinh) {
    case 'k1': return `Nhóm việc ${nhom(tren)} đứng trước nhóm ${nhom(duoi)}`;
    case 'k2': return `${chuHang(tren)} đứng trước ${chuHang(duoi)}`;
    case 'k3': return `${soVn(tren.diem)} điểm cao hơn ${soVn(duoi.diem)} điểm`;
    case 'k4': return `Tỉ lệ kết luận là suy luận thấp hơn: ${chuTiLe(tren)}, so với ${chuTiLe(duoi)}`;
    case 'k5': return 'Có số gọi được, còn bên kia thì không';
    default: return 'Bằng nhau mọi mặt, xếp theo mã';
  }
}

/** Xếp các dòng Đã chấm. Không đổi mảng vào. Dòng không phải Đã chấm (loai_dong khác 'da_cham') bị bỏ qua (R80: không có nhóm việc).
 *  theoDoiTheoDinhDanh: Map hoặc đối tượng thường dinh_danh → trạng thái theo dõi; thiếu = Chưa xử lý. */
export function xepUuTien(dsDong, theoDoiTheoDinhDanh = {}, cauHinh = CAU_HINH_MAC_DINH) {
  const tra = (id) => (theoDoiTheoDinhDanh instanceof Map ? theoDoiTheoDinhDanh.get(id) : theoDoiTheoDinhDanh?.[id]);
  const ds = dsDong
    .filter((d) => d.loai_dong === undefined || d.loai_dong === 'da_cham')
    .map((d) => {
      const trangThai = TRANG_THAI_THEO_DOI.includes(tra(d.dinh_danh)) ? tra(d.dinh_danh) : 'Chưa xử lý';
      return { ...d, trang_thai_theo_doi: trangThai, bac_hang: bacHang(d), nhom_viec: nhomViec(d, trangThai, cauHinh) };
    });
  ds.sort((a, b) => soSanh(a, b, cauHinh).kq);
  return ds.map((d, i) => ({ ...d, vi_tri: i + 1, cau_ly_do: cauLyDo(d, d.trang_thai_theo_doi, cauHinh), so_sanh_duoi: i + 1 < ds.length ? soSanhDuoi(d, ds[i + 1], cauHinh) : null }));
}

const chuTiLeNgan = (d) => (chuaCoKetLuan(d) ? 'chưa có kết luận' : `${d.so_suy_luan}/${tongKetLuan(d)}`);
const chuGoi = (d) => (d.co_so_goi_duoc === true ? 'có' : d.co_so_goi_duoc === false ? 'không' : 'chưa rõ');

/** Câu so sánh với dòng LIỀN DƯỚI (34 R81, AC-212): đúng MỘT khoá quyết định kèm hai giá trị (chữ, để giao diện ghép câu). a phải đứng trên b.
 *  @returns {{ khoa_quyet_dinh, gia_tri_tren, gia_tri_duoi, cau, ma_may_duoi, dinh_danh_duoi }} */
export function soSanhDuoi(a, b, cauHinh = CAU_HINH_MAC_DINH) {
  const { khoaQuyetDinh } = soSanh(a, b, cauHinh);
  const gt = {
    k1: [a.nhom_viec, b.nhom_viec], k2: [bacHang(a), bacHang(b)], k3: [soVn(a.diem), soVn(b.diem)],
    k4: [chuTiLeNgan(a), chuTiLeNgan(b)], k5: [chuGoi(a), chuGoi(b)], k6: [null, null]
  }[khoaQuyetDinh] ?? [null, null];
  return { khoa_quyet_dinh: khoaQuyetDinh, gia_tri_tren: gt[0], gia_tri_duoi: gt[1], cau: lyDoSoSanh(a, b, cauHinh), ma_may_duoi: b.ma_may, dinh_danh_duoi: b.dinh_danh };
}

const lamTron1 = (x) => Math.round(x * 10) / 10;
const ms = (t) => (t instanceof Date ? t.getTime() : Date.parse(t));

/** R92: điểm "lần trước" của MỘT doanh nghiệp. dsDiemTheoLuot: [{ ma_luot, mo_luc, diem, hang }] — mỗi lượt đã đẩy có doanh nghiệp này (lượt không chấm nó thì không có mặt).
 *  Lần trước = lượt KHÁC, mở sớm hơn lượt hiện tại, gần nhất. Hai lần đẩy cùng một lượt không so với nhau. */
export function lanTruoc(dsDiemTheoLuot, maLuot) {
  const hienTai = dsDiemTheoLuot.find((x) => x.ma_luot === maLuot);
  const moi = { diem_lan_truoc: null, luot_lan_truoc: null, hang_lan_truoc: null, nhan_lan_truoc: 'mới', chenh: null };
  if (!hienTai) return moi;
  let truoc = null;
  for (const x of dsDiemTheoLuot) {
    if (x.ma_luot === maLuot || !(ms(x.mo_luc) < ms(hienTai.mo_luc))) continue;
    if (!truoc || ms(x.mo_luc) > ms(truoc.mo_luc)) truoc = x;
  }
  if (!truoc) return moi;
  return { diem_lan_truoc: truoc.diem, luot_lan_truoc: truoc.ma_luot, hang_lan_truoc: truoc.hang, nhan_lan_truoc: null, chenh: lamTron1(hienTai.diem - truoc.diem) };
}
