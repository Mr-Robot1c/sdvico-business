// Dừng thích ứng theo LỢI SUẤT (T-010). Hàm thuần; ngưỡng ở config/scout.json -> maps.loi_suat.
// "Lợi suất" của một truy vấn = số cơ sở (không bị loại) MỚI so với CẢ LƯỢT mà nó tìm thêm được (o_tim.so_moi_ca_luot).
// Đo: lượt 1 của Quận 3 — từ khoá đầu ra 217/243 cơ sở, ba từ khoá sau chỉ 26; 20 truy vấn đầu ra 97%.

// gains: lợi suất các truy vấn ĐÃ XONG của một nhóm (một từ khoá, một tầng), theo thứ tự thời gian (cũ -> mới).
// Dừng khi `soLienTiep` truy vấn GẦN NHẤT đều dưới ngưỡng. Nhóm chưa đủ số truy vấn thì chưa bao giờ dừng (từ khoá đầu dày không bị dừng sớm).
// chaIds (tuỳ chọn, cùng độ dài gains): với ô CON, chuỗi thấp phải trải trên >= 2 ô cha khác nhau mới dừng — vài ô con của MỘT ô cha (hàng xóm của nhau) chưa đại diện cho cả tầng.
export function dungTheoLoiSuat(gains, { nguong_moi, so_lien_tiep }, chaIds = null) {
  if (gains.length < so_lien_tiep) return false;
  if (!gains.slice(-so_lien_tiep).every((g) => g < nguong_moi)) return false;
  if (chaIds && chaIds.slice(-so_lien_tiep).every((c) => c != null)) return new Set(chaIds.slice(-so_lien_tiep)).size >= 2;
  return true;
}

// Ô vừa quét có chia thành 4 ô con không. baoHoa: luật bão hoà sẵn có (danh sách chạm trần).
// Chỉ chia khi ô còn ra cơ sở mới trên ngưỡng (gain = null: chưa đo, ô cũ tạo trước T-010 -> cứ chia như trước).
export function nenChiaO({ baoHoa, gain, zoom, zoomToiDa }, cfgLoiSuat) {
  if (!baoHoa) return { chia: false, lyDo: 'khong_bao_hoa' };
  if (zoom >= zoomToiDa) return { chia: false, lyDo: 'toi_da_zoom' };
  if (cfgLoiSuat?.bat !== false && gain != null && gain < cfgLoiSuat.nguong_chia_o_cha) return { chia: false, lyDo: 'loi_suat_thap' };
  return { chia: true, lyDo: 'bao_hoa_con_loi_suat' };
}
