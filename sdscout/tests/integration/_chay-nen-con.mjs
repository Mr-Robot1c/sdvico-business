// Tiến trình con của test "tắt tiến trình thật" (AC-291): chạy `chayNen` thật với trình duyệt + lát soi GIẢ, nối Postgres TẠM qua biến môi trường do test đặt.
// Chế độ `treo`: sau khi mở xong cơ sở thứ N thì in "SAN-SANG" rồi treo giữa lát (test gửi SIGKILL). Chế độ `het`: chạy tới khi vòng thoát.
import { moPool } from '../../src/chung/db.mjs';
import { napScout } from '../../src/chung/cau-hinh.mjs';
import { chayNen } from '../../src/soi/chay-nen.mjs';
import { ghiNhatKy } from '../../src/chung/nhat-ky.mjs';

const [, , che, luotArg, nArg] = process.argv;
const luotId = Number(luotArg); const n = Number(nArg ?? 3);
const cfg = { ...napScout(), gio_chay: { tu: '00:00', den: '24:00' } };
const pool = moPool('worker');
let da = 0;
const xuLyCoSo = async (c, cs) => {
  await ghiNhatKy(c.pool, { luotId, agent: 'tim', loai: 'mo_chi_tiet', noiDung: `cơ sở ${cs.id}` });
  await pool.query(`UPDATE scout.co_so SET trang_thai = 'Đã loại', ly_do_loai = 'ngoài ngành', tim_xong_luc = now(), chi_tiet_luc = now() WHERE id = $1`, [cs.id]);
  da++;
  if (che === 'treo' && da === n) { console.log('SAN-SANG'); await new Promise(() => {}); }
};
const kq = await chayNen(pool, { luotId, moi: { cfg, ngu: async () => {}, chaySoi: async () => ({ maLyDo: 'het_viec', lyDoDung: 'x', soiXong: 0, loi: 0 }),
  tim: { cfg, ngu: async () => {}, moTrinhDuyet: async () => ({ ctx: { close: async () => {} }, page: { isClosed: () => false } }), xuLyCoSo } } });
console.log(`THOAT: ${kq.lyDoThoat}`);
await pool.end();
