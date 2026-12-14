// Dựng phần điểm tám tiêu chí (34 R96, AC-237). Hàm thuần. Tiêu chí 0 điểm có đúng BA ca, không gộp:
//  - 'khong_ro'                  lý do "không rõ": đã đọc nguồn, không thấy
//  - 'nguon_chua_mo'             lý do "nguồn chưa mở": nguồn chưa code / lần này chưa kiểm được
//  - 'co_bang_chung_khong_dat'   KHÔNG kèm lý do: có bằng chứng nhưng giá trị không đạt điều kiện có điểm (src/soi/diem-scout.mjs `ketQua(0)`)
// Tiêu chí có điểm: không có câu nào.
export const MA_TIEU_CHI = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8'];
export const CAU_0_DIEM = Object.freeze({
  khong_ro: 'Không rõ — đã đọc nguồn, không thấy',
  nguon_chua_mo: 'Nguồn chưa mở — chưa kiểm được nguồn của tiêu chí này',
  co_bang_chung_khong_dat: 'Có bằng chứng — không đạt điều kiện có điểm'
});

/** @param tieuChi jsonb của dòng lượt { T1: {diem, ly_do}, … } · @param danhMuc { T1: {ten, toi_da}, … }
 *  @returns [{ ma, ten, diem, toi_da, ca_0_diem, cau, ly_do }] đủ T1…T8 theo thứ tự */
export function dungTieuChi(tieuChi, danhMuc) {
  return MA_TIEU_CHI.map((ma) => {
    const t = tieuChi?.[ma] ?? {};
    const diem = Number(t.diem ?? 0);
    const lyDo = typeof t.ly_do === 'string' && t.ly_do.trim() ? t.ly_do.trim() : null;
    let ca = null;
    if (diem === 0) ca = lyDo === null ? 'co_bang_chung_khong_dat' : lyDo === 'không rõ' ? 'khong_ro' : lyDo === 'nguồn chưa mở' ? 'nguon_chua_mo' : 'khac';
    return {
      ma, ten: danhMuc?.[ma]?.ten ?? ma, diem, toi_da: danhMuc?.[ma]?.toi_da ?? null,
      ca_0_diem: ca, cau: ca && ca !== 'khac' ? CAU_0_DIEM[ca] : null,
      ly_do: diem > 0 || ca === 'khac' ? lyDo : null // lý do của tiêu chí có điểm (nếu bản chụp có) hoặc lý do lạ; ca 0 điểm đã có câu riêng
    };
  });
}
