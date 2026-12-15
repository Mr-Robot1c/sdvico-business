// LÔ MẪU của trang theo dõi (ADR 0005 D8, 34 R91): 12 doanh nghiệp của 34 §6.3 + vài dòng danh sách phụ. TOÀN BỘ là dữ liệu GIẢ:
// tên bắt đầu "Mẫu —", số điện thoại chỉ dải +84900000xxx, email và web chỉ tên miền `.example`; link Maps có dạng thật nhưng chỉ tên giả (doanh nghiệp 18 không có liên kết nào, 40 chỉ có web, 12 chỉ có Maps). Định danh có tiền tố `mau-`.
// Nguồn duy nhất: test của lớp ưu tiên, `scout day-trang --mau` và (sau này) e2e đều dùng file này.
import { createHash } from 'node:crypto';
import { taoPng } from './png-mau.mjs';

const bam = (s) => createHash('sha256').update(s).digest('hex').slice(0, 32);
export const MA_LUOT_MAU = 9001;
export const dinhDanhMau = (ma) => `mau-${bam(`dn|mau|${ma}`)}`; // KHÔNG phải định danh thật (không HMAC, không khoá)

// mã · theo dõi · hạng máy chấm · cờ chờ xem lại · xác nhận · điểm · trực tiếp · suy luận · số gọi được (34 §6.3)
const BANG = [
  [7, 'Chưa xử lý', 'A', false, null, 82.5, 8, 2, true],
  [12, 'Chưa xử lý', 'A', false, null, 82.5, 6, 4, true],
  [31, 'Chưa xử lý', 'A', false, null, 82.5, 3, 2, true],
  [20, 'Chưa xử lý', 'A', false, null, 82.5, 6, 4, false],
  [26, 'Chưa xử lý', 'A', false, null, 80, 9, 0, true],
  [9, 'Đang liên hệ', 'A', false, null, 77.5, 5, 5, true],
  [3, 'Chưa xử lý', 'A', true, null, 90, 3, 7, true],
  [22, 'Chưa xử lý', 'A', true, 'bac', 75, 2, 4, true],
  [15, 'Chưa xử lý', 'B', false, null, 67.5, 5, 1, false],
  [40, 'Chưa xử lý', 'C', false, null, 45, 0, 0, false],
  [1, 'Đã chào', 'A', false, null, 95, 9, 1, true],
  [18, 'Bỏ qua', 'B', false, null, 60, 4, 2, true]
];
const TOI_DA = { T1: 15, T2: 15, T3: 15, T4: 15, T5: 10, T6: 10, T7: 10, T8: 10 };

function chiaDiem(tong) {
  let con = tong; const tc = {};
  for (const [m, td] of Object.entries(TOI_DA)) { const d = Math.min(td, con); con -= d; tc[m] = { diem: d, ly_do: d === 0 ? 'không rõ' : null }; }
  return tc;
}
const so = (ma) => `+84900000${String(ma).padStart(3, '0')}`;

/** Trạng thái theo dõi của 12 doanh nghiệp mẫu (cột "Trạng thái theo dõi" của §6.3). Thứ này nằm ở TRANG, không nằm trong lô. */
export const THEO_DOI_MAU = new Map(BANG.map((b) => [dinhDanhMau(b[0]), b[1]]));

/** @returns lô đúng khuôn D5 (qua kiemLo) */
export function dungLoMau() {
  const dong = []; const lienHe = []; const w9 = []; const hienTrang = [];
  for (const [ma, , hangMay, choXemLai, xacNhan, diem, truc, suy, goi] of BANG) {
    const id = dinhDanhMau(ma);
    const hang = hangMay === 'A' && choXemLai && xacNhan === 'bac' ? 'B' : hangMay; // hạng hiệu lực (hangHieuLuc ở Mac mini)
    dong.push({
      dinh_danh: id, nganh_hien_thi: 'Mẫu — Nhà hàng', link_maps: ma === 40 || ma === 18 ? null : `https://www.google.com/maps/place/mau-${ma}/data=!4m0`, web_url: ma % 3 === 1 ? `${ma === 40 ? 'http' : 'https'}://web-${ma}.example/` : null, ma_may: ma, loai_dong: 'da_cham', ten: `Mẫu — Doanh nghiệp thử ${String(ma).padStart(2, '0')}`, nhom_khach: ma % 2 ? 'Nhỏ' : 'Ngách', phan_khuc: 'mau-phan-khuc',
      diem, hang_may: hangMay, hang, cho_xem_lai: choXemLai && xacNhan === null, xac_nhan_ket_qua: xacNhan, ghi_chu_xac_nhan: xacNhan === 'bac' ? 'Mẫu — chủ bác vì dữ liệu thử' : null,
      ly_do_hang: choXemLai ? 'ti_le_suy_luan_cao' : null, tieu_chi: chiaDiem(diem), so_truc_tiep: truc, so_suy_luan: suy, so_khong_ro: 0, nguon_thieu: [], dieu_kien: null, ly_do_loai: null
    });
    hienTrang.push({ dinh_danh: id, loai_ly_do: null, co_so_goi_duoc: goi });
    if (goi) {
      lienHe.push({ dinh_danh: id, dau_van: bam(`lh|mau|${ma}|sdt`), loai: 'sdt', gia_tri: so(ma), chi_nguoi_goi: true, co_the_ca_nhan: true, thu_tu: 0 });
      if (ma % 3 === 1) lienHe.push({ dinh_danh: id, dau_van: bam(`lh|mau|${ma}|email`), loai: 'email', gia_tri: `lien-he-${ma}@mau.example`, chi_nguoi_goi: false, co_the_ca_nhan: false, thu_tu: 1 });
    }
    if (ma % 2 === 1) w9.push({ dinh_danh: id, dau_van: bam(`lh|mau|${ma}|w9`), nhan: 'Mẫu — trang giới thiệu', link: `https://w9-${ma}.mau.example/gioi-thieu` });
  }
  const phu = (loai, n, ma0, extra = {}) => Array.from({ length: n }, (_, i) => {
    const ma = ma0 + i; const id = dinhDanhMau(ma);
    hienTrang.push({ dinh_danh: id, loai_ly_do: extra.ly_do_loai ?? null, co_so_goi_duoc: null });
    return { dinh_danh: id, ma_may: ma, loai_dong: loai, ten: `Mẫu — ${extra.nhan} ${i + 1}`, nhom_khach: null, phan_khuc: 'mau-phan-khuc', diem: null, hang_may: null, hang: null, cho_xem_lai: null, xac_nhan_ket_qua: null, ghi_chu_xac_nhan: null, ly_do_hang: null, tieu_chi: null, so_truc_tiep: null, so_suy_luan: null, so_khong_ro: null, nguon_thieu: null, dieu_kien: extra.dieu_kien ?? null, ly_do_loai: extra.ly_do_loai ?? null };
  });
  dong.push(...phu('chua_du_du_lieu', 2, 50, { nhan: 'Chưa đủ dữ liệu', dieu_kien: ['nhom_nganh_chua_khai'] }));
  dong.push(...phu('khong_nhan', 1, 60, { nhan: 'Không nhận', dieu_kien: ['nhan_su_vuot_nguong'] }));
  dong.push(...phu('da_loai', 1, 70, { nhan: 'Đã loại', ly_do_loai: 'L1' }));
  // Thương hiệu (37 §6.1, 34 AC-247) của doanh nghiệp 7 (đủ sáu thứ, màu phụ không rõ) và 12 (tên suy luận, không có web ở bốn thứ còn lại); logo là ảnh SINH BẰNG CODE.
  const nguon = (ma, muc = 'thấy trực tiếp') => ({ muc_chung_cu: muc, nguon_so: 1, link: `https://w9-${ma}.mau.example/`, ngay_xem: '2026-12-01' });
  const id7 = dinhDanhMau(7); const id12 = dinhDanhMau(12);
  const thuongHieu = [
    { dinh_danh: id7, thu: 'ten_hien_thi', gia_tri: 'Mẫu — Bảy Restaurant', ca_vang: null, ...nguon(7) },
    { dinh_danh: id7, thu: 'logo', gia_tri: 'https://w9-7.mau.example/logo.png', ca_vang: null, ...nguon(7, 'suy luận') },
    { dinh_danh: id7, thu: 'mau_chu_dao', gia_tri: '#C8102E', ca_vang: null, ...nguon(7) },
    { dinh_danh: id7, thu: 'mau_phu', gia_tri: null, ca_vang: 'không rõ', muc_chung_cu: null, nguon_so: null, link: null, ngay_xem: null },
    { dinh_danh: id7, thu: 'mo_ta_ngan', gia_tri: 'Mẫu — mô tả ngắn của nhà hàng thử', ca_vang: null, ...nguon(7) },
    { dinh_danh: id7, thu: 'dia_chi_web', gia_tri: 'https://w9-7.mau.example/', ca_vang: null, ...nguon(7) },
    { dinh_danh: id12, thu: 'ten_hien_thi', gia_tri: 'Mẫu — Mười Hai', ca_vang: null, ...nguon(12, 'suy luận') },
    ...['logo', 'mau_chu_dao', 'mau_phu', 'mo_ta_ngan', 'dia_chi_web'].map((thu) => ({ dinh_danh: id12, thu, gia_tri: null, ca_vang: 'không có web', muc_chung_cu: null, nguon_so: null, link: null, ngay_xem: null }))
  ];
  const logo = [{ dinh_danh: id7, loai: 'png', rong: 16, cao: 16, du_lieu: taoPng(16, 16, [200, 16, 46]) }];
  return {
    luot: {
      ma_luot: MA_LUOT_MAU, mo_luc: '2026-12-01T03:00:00.000Z', nganh: 'Mẫu — ngành thử', khu_vuc: 'Mẫu — khu vực thử', trang_thai_luot: 'Hoàn tất', ly_do_dung: null, day_du: true, la_mau: true,
      phan_phu: { tienDo: { nhanhConLai: 0, nhanhLoi: 0, soiDo: 0, choSoi: 0 }, thoiGian: { thucTePhut: 95, mucTieuPhut: 120 }, nhanhDungLoiSuat: [] }
    },
    dong, lien_he: lienHe, w9, thuong_hieu: thuongHieu, logo,
    thu_hoi: { co: [], hien_trang: hienTrang, dau_van_con: [...lienHe, ...w9].map((x) => x.dau_van), logo_con: logo.map((x) => x.dinh_danh) }
  };
}

/** 12 dòng Đã chấm của lô mẫu ở dạng đưa thẳng vào xepUuTien (thêm co_so_goi_duoc lấy từ thu_hoi.hien_trang). */
export function dongMauChoXep(lo = dungLoMau()) {
  const goi = new Map(lo.thu_hoi.hien_trang.map((h) => [h.dinh_danh, h.co_so_goi_duoc]));
  return lo.dong.filter((d) => d.loai_dong === 'da_cham').map((d) => ({ ...d, co_so_goi_duoc: goi.get(d.dinh_danh) }));
}

/** Lô "thật giả" CHỈ cho test: cùng nội dung lô mẫu nhưng bỏ tiền tố `mau-`, la_mau = false. Dữ liệu vẫn là số dải 0900 000, tên "Mẫu —". */
export function dungLoGiaThat(maLuot = 5, moLuc = '2026-12-05T03:00:00.000Z') {
  const lo = structuredClone(dungLoMau());
  const bo = (x) => { if (x && typeof x.dinh_danh === 'string') x.dinh_danh = x.dinh_danh.replace(/^mau-/, ''); return x; };
  lo.luot.la_mau = false; lo.luot.ma_luot = maLuot; lo.luot.mo_luc = moLuc;
  [...lo.dong, ...lo.lien_he, ...lo.w9, ...lo.thuong_hieu, ...lo.logo, ...lo.thu_hoi.hien_trang].forEach(bo);
  lo.thu_hoi.logo_con = lo.thu_hoi.logo_con.map((x) => x.replace(/^mau-/, ''));
  lo.thu_hoi.co = lo.thu_hoi.co.map((x) => x.replace(/^mau-/, ''));
  return lo;
}
export const dinhDanhGiaThat = (ma) => dinhDanhMau(ma).replace(/^mau-/, '');
