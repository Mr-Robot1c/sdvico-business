// scout dung-khan bat|tat|xem
import { moPool } from '../chung/db.mjs';
import { datDungKhan, laDungKhan } from '../chung/dung-khan.mjs';
import { ghiNhatKy } from '../chung/nhat-ky.mjs';

export async function lenhDungKhan(tham) {
  const [cmd] = tham.vitri;
  if (!['bat', 'tat', 'xem'].includes(cmd)) throw new Error('Dùng: scout dung-khan bat|tat|xem');
  const pool = moPool('worker');
  try {
    if (cmd === 'xem') { console.log(`Dừng khẩn: ${(await laDungKhan(pool)) ? 'ĐANG BẬT' : 'tắt'}`); return; }
    await datDungKhan(pool, cmd === 'bat');
    await ghiNhatKy(pool, { agent: 'cli', loai: 'dung_khan', muc: 'canh_bao', noiDung: `dừng khẩn ${cmd === 'bat' ? 'BẬT' : 'tắt'}` });
    console.log(`Dừng khẩn: ${cmd === 'bat' ? 'ĐÃ BẬT — mọi agent dừng trước thao tác trình duyệt kế tiếp' : 'đã tắt'}`);
  } finally {
    await pool.end();
  }
}
