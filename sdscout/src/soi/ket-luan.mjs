// Hợp đồng dữ liệu giữa bước soi (ghi) và cổng lọc / chấm điểm (đọc): các dòng scout.ket_luan → đầu vào của hàm thuần. HÀM THUẦN.
// Quy ước mã (ma) của scout.ket_luan:
//  maps_trang_thai       'đang mở' | 'đóng vĩnh viễn' | 'tạm đóng cửa' | 'chưa đọc được'   (link = link Maps của cơ sở)
//  dau_hieu_hoat_dong    nội dung có ngày (W5, tin tuyển, bài đăng): ngay_dau_hieu + link + ngay_xem + mức
//  dang_ky_tinh_trang    'hoạt động' | 'giải thể' | 'tạm ngừng'   (cổng đăng ký — nguồn CHƯA code, chưa ai ghi)
//  W1…W8                 'có' | 'thiếu' | 'không rõ';  W9: một dòng mỗi khu vực cần đăng nhập (gia_tri = nhãn; thấy trực tiếp = đã xác nhận có ô nhập mật khẩu, link = URL đã cắt tham số; suy luận = có liên kết mang nhãn đăng nhập, chưa mở, link = chỉ tên miền; không rõ + 'chưa kiểm được' = web không mở được)
//  P3, P4, P8            'thủ công' | 'không thấy dấu hiệu' | 'không rõ'   (chỉ 3 phân hệ — QD-028; mã khác bị bỏ)
//  so_nhan_su, so_diem_kinh_doanh, so_vi_tri_tuyen   số (nhiều dòng → lấy lớn nhất; số nhân sự tự công bố chỉ là cận dưới)
//  mo_diem_moi           'có'        than_phien:<loại>  số đếm (link = hồ sơ Maps, KHÔNG trích)
//  cong_nghe             'chua_dung' | 'roi' | 'tong_the'      phan_mem_hang_lon   'có'      H1…H5   'có'
import { PHAN_HE_SOI, MUC_W, KHONG_RO, demMucThieu } from './diem-scout.mjs';

const MUC_HOP_LE = ['thấy trực tiếp', 'suy luận', KHONG_RO];

export function chuanHoaKetLuan(kl) {
  const r = { ma: kl.ma, gia_tri: kl.giaTri ?? kl.gia_tri ?? null, muc_chung_cu: kl.mucChungCu ?? kl.muc_chung_cu ?? KHONG_RO, link: kl.link ?? null, ngay_xem: kl.ngayXem ?? kl.ngay_xem ?? null, ngay_dau_hieu: kl.ngayDauHieu ?? kl.ngay_dau_hieu ?? null, trich: kl.trich ?? null };
  if (!r.ma || typeof r.ma !== 'string') throw new Error('Kết luận thiếu mã');
  if (!MUC_HOP_LE.includes(r.muc_chung_cu)) r.muc_chung_cu = KHONG_RO;
  // R42: thiếu link hoặc ngày xem thì kết luận bị bỏ, giá trị thành "không rõ" (đoạn trích dài quá 200 ký tự cũng bị bỏ — R61)
  if (r.muc_chung_cu !== KHONG_RO && (!r.link || !r.ngay_xem || (r.trich != null && [...r.trich].length > 200))) {
    return { ma: r.ma, gia_tri: KHONG_RO, muc_chung_cu: KHONG_RO, link: null, ngay_xem: null, ngay_dau_hieu: null, trich: null };
  }
  if (r.muc_chung_cu === KHONG_RO) { r.link = null; r.ngay_xem = null; r.ngay_dau_hieu = null; r.trich = null; }
  return r;
}

const so = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const lonNhat = (rows) => {
  const ds = rows.filter((r) => r.muc_chung_cu !== KHONG_RO && so(r.gia_tri) != null).sort((a, b) => so(b.gia_tri) - so(a.gia_tri));
  return ds[0] ? { gia_tri: so(ds[0].gia_tri), link: ds[0].link } : null;
};

// rows: dòng ket_luan (ngay_* là chuỗi 'YYYY-MM-DD'). Trả đầu vào cho xetCongLoc và chamDiem (phần từ hồ sơ soi).
export function gomKetLuan(rows) {
  const theoMa = (ma) => rows.filter((r) => r.ma === ma);
  const w = {};
  for (const m of MUC_W) { const r = theoMa(m)[0]; w[m] = r && ['có', 'thiếu'].includes(r.gia_tri) && r.muc_chung_cu !== KHONG_RO ? r.gia_tri : KHONG_RO; }
  const dem = demMucThieu(w);
  const phanHe = {};
  for (const p of PHAN_HE_SOI) {
    const r = theoMa(p)[0];
    if (!r || r.muc_chung_cu === KHONG_RO || r.gia_tri === KHONG_RO) phanHe[p] = { thuCong: null, muc: KHONG_RO };
    else phanHe[p] = { thuCong: r.gia_tri === 'thủ công', muc: r.muc_chung_cu };
  }
  const nhanSu = lonNhat(theoMa('so_nhan_su'));
  const diemKd = lonNhat(theoMa('so_diem_kinh_doanh'));
  const viTri = lonNhat(theoMa('so_vi_tri_tuyen'));
  const thanPhienRows = rows.filter((r) => r.ma.startsWith('than_phien:') && r.muc_chung_cu !== KHONG_RO);
  const thanPhien = thanPhienRows.length ? Object.fromEntries(thanPhienRows.map((r) => [r.ma.slice('than_phien:'.length), so(r.gia_tri) ?? 0])) : null;
  const cn = theoMa('cong_nghe').filter((r) => r.muc_chung_cu !== KHONG_RO).map((r) => r.gia_tri);
  const mapsRow = theoMa('maps_trang_thai')[0];
  const dkRow = theoMa('dang_ky_tinh_trang').filter((r) => r.muc_chung_cu !== KHONG_RO)[0];
  const tinhTrang = { 'hoạt động': 'hoat_dong', 'giải thể': 'giai_the', 'tạm ngừng': 'tam_ngung' };
  const maps = !mapsRow || mapsRow.muc_chung_cu === KHONG_RO || mapsRow.gia_tri === 'chưa đọc được'
    ? { doc: false }
    : { doc: true, trangThaiDong: mapsRow.gia_tri === 'đóng vĩnh viễn' ? 'vinh_vien' : mapsRow.gia_tri === 'tạm đóng cửa' ? 'tam' : null, link: mapsRow.link, ngayXem: mapsRow.ngay_xem };
  return {
    w, soMucThieu: dem.so_co_bang_chung > 0 ? dem.so_thieu : null, phanHe,
    soNhanSu: nhanSu?.gia_tri ?? null, linkNhanSu: nhanSu?.link ?? null,
    soDiemKinhDoanh: diemKd?.gia_tri ?? null, linkDiemKinhDoanh: diemKd?.link ?? null,
    soViTri: viTri?.gia_tri ?? null, linkTangTruong: viTri?.link ?? null,
    moDiemMoi: theoMa('mo_diem_moi').some((r) => r.muc_chung_cu !== KHONG_RO && r.gia_tri === 'có'),
    thanPhien, soThanPhien12t: thanPhien ? Object.values(thanPhien).reduce((a, b) => a + b, 0) : null,
    congNghe: { chuaDung: cn.includes('chua_dung'), loaiPhanMem: cn.includes('tong_the') ? 'tong_the' : cn.includes('roi') ? 'roi' : null },
    phanMemTongThe: cn.includes('tong_the'),
    coPhanMemHangLon: theoMa('phan_mem_hang_lon').some((r) => r.muc_chung_cu !== KHONG_RO && r.gia_tri === 'có') ? true : null,
    dauHieuH: ['H1', 'H2', 'H3', 'H4', 'H5'].filter((h) => theoMa(h).some((r) => r.muc_chung_cu !== KHONG_RO && r.gia_tri === 'có')),
    maps,
    dauHieuHoatDong: theoMa('dau_hieu_hoat_dong').filter((r) => r.muc_chung_cu !== KHONG_RO && r.ngay_dau_hieu).map((r) => ({ ngay: r.ngay_dau_hieu, link: r.link, ngayXem: r.ngay_xem, muc: r.muc_chung_cu })),
    dangKy: dkRow ? { tinhTrang: tinhTrang[dkRow.gia_tri] ?? null, link: dkRow.link, ngayXem: dkRow.ngay_xem } : null,
    mucChungCu: rows.map((r) => r.muc_chung_cu)
  };
}
