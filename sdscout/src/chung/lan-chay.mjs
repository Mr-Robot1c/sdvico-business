// Sổ lần chạy (R70, AC-186): mỗi lần chạy của mỗi agent trên một lượt ghi một dòng scout.lan_chay. Thời gian thực tế của lượt = tổng các khoảng.
// Không dùng nhat_ky (bị dọn sau 90 ngày). Thời gian mục tiêu chỉ để báo cáo, KHÔNG phải hạn dừng (QD-027).
export async function moLanChay(db, luotId, agent) {
  const { rows: [r] } = await db.query('INSERT INTO scout.lan_chay (luot_id, agent) VALUES ($1,$2) RETURNING id', [luotId, agent]);
  return r.id;
}
export async function dongLanChay(db, id, lyDoDung) {
  await db.query('UPDATE scout.lan_chay SET ket_thuc_luc = now(), ly_do_dung = $2 WHERE id = $1', [id, String(lyDoDung ?? '').slice(0, 300)]);
}
