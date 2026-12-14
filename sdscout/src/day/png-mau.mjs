// PNG hợp lệ sinh bằng code cho lô mẫu (`scout day-trang --mau`): không lấy từ web, không có ảnh thật của ai. Chép từ tests/fixtures/trang/anh-gia.mjs (CLI không được import thư mục test, F-18 d).
import { deflateSync } from 'node:zlib';

const BANG_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = BANG_CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; };
const chunk = (loai, du) => { const t = Buffer.concat([Buffer.from(loai, 'latin1'), du]); return Buffer.concat([u32(du.length), t, u32(crc32(t))]); };

/** PNG RGB một màu, `rong` × `cao` điểm ảnh (mặc định 16 × 16, đỏ). */
export function taoPng(rong = 16, cao = 16, [r, g, b] = [200, 16, 46]) {
  const hang = Buffer.alloc(1 + rong * 3);
  for (let x = 0; x < rong; x++) { hang[1 + x * 3] = r; hang[2 + x * 3] = g; hang[3 + x * 3] = b; }
  const tho = Buffer.concat(Array.from({ length: cao }, () => hang));
  const ihdr = Buffer.concat([u32(rong), u32(cao), Buffer.from([8, 2, 0, 0, 0])]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(tho)), chunk('IEND', Buffer.alloc(0))]);
}
/** PNG hợp lệ nhưng đệm thêm một chunk chữ để đạt cỡ byte mong muốn (thử trần 100 KB). */
