// Công tắc dừng khẩn: scout.cau_hinh_chay.dung_khan. Mọi thao tác trình duyệt kiểm TRƯỚC (tiền lệ emergency-stop.js).
export class DungKhanError extends Error {
  constructor() {
    super('Công tắc dừng khẩn đang bật (scout dung-khan tat để tắt). Dừng mọi thao tác trình duyệt.');
    this.name = 'DungKhanError';
  }
}

export async function laDungKhan(db) {
  const { rows } = await db.query('SELECT dung_khan FROM scout.cau_hinh_chay WHERE id = 1');
  return rows[0]?.dung_khan === true;
}

export async function kiemTraDungKhan(db) {
  if (await laDungKhan(db)) throw new DungKhanError();
}

export async function datDungKhan(db, bat, ghiChu = null) {
  await db.query('UPDATE scout.cau_hinh_chay SET dung_khan = $1, ghi_chu = $2, cap_nhat_luc = now() WHERE id = 1', [Boolean(bat), ghiChu]);
}
