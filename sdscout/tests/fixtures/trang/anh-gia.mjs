// ẢNH GIẢ SINH TRONG TEST (không lấy từ web, không có ảnh thật của ai): dựng bằng code từ số điểm ảnh và một màu.
// - `taoPng` ra PNG HỢP LỆ (giải mã được): lớp màu đơn, nén bằng zlib của Node.
// - `taoJpegGia`, `taoWebpGia`, `taoGif`, `taoSvg`: chỉ có đúng CẤU TRÚC mà `web/chung/anh.mjs` đọc (đầu file, đoạn, kích thước); KHÔNG giải mã được thành ảnh.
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
export function taoPngCoKich(soByte) {
  const goc = taoPng(8, 8);
  const dem = Math.max(0, soByte - goc.length - 12);
  const iend = goc.subarray(goc.length - 12);
  return Buffer.concat([goc.subarray(0, goc.length - 12), chunk('tEXt', Buffer.alloc(dem, 0x41)), iend]);
}

const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const doan = (m, du) => Buffer.concat([Buffer.from([0xff, m]), u16(du.length + 2), du]);
/** Khung JPEG: SOI, JFIF (APP0), các đoạn EXIF / XMP / COM (siêu dữ liệu phải bị bỏ), SOF0 mang kích thước, SOS + dữ liệu giả, EOI. `dauChuaCamXuc` để thử "không lộ chữ ngoài ý muốn". */
export function taoJpegGia(rong = 32, cao = 24, { exif = true, ghiChu = 'GHI-CHU-DE-THU', sieuDuLieu = 'TOA-DO-GPS-GIA' } = {}) {
  const sof = Buffer.concat([Buffer.from([8]), u16(cao), u16(rong), Buffer.from([1, 1, 0x11, 0])]);
  const phan = [Buffer.from([0xff, 0xd8]), doan(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1'))];
  if (exif) phan.push(doan(0xe1, Buffer.from(`Exif\0\0${sieuDuLieu}`, 'latin1')), doan(0xe1, Buffer.from(`http://ns.adobe.com/xap/1.0/\0${sieuDuLieu}`, 'latin1')));
  if (ghiChu) phan.push(doan(0xfe, Buffer.from(ghiChu, 'latin1')));
  phan.push(doan(0xee, Buffer.from('Adobe\0\x64\0\0\0\0\x01', 'latin1')), doan(0xc0, sof), doan(0xda, Buffer.from([1, 1, 0, 0, 0x3f, 0])), Buffer.from([0x12, 0x34, 0x56, 0xff, 0xd9]));
  return Buffer.concat(phan);
}
/** WebP giả theo ba dạng chunk: 'VP8 ' (lossy), 'VP8L' (lossless), 'VP8X' (mở rộng). */
export function taoWebpGia(rong = 40, cao = 30, dang = 'VP8X') {
  let chunkDu;
  if (dang === 'VP8 ') { chunkDu = Buffer.alloc(10); chunkDu.writeUInt8(0x10, 0); chunkDu[3] = 0x9d; chunkDu[4] = 0x01; chunkDu[5] = 0x2a; chunkDu.writeUInt16LE(rong, 6); chunkDu.writeUInt16LE(cao, 8); }
  else if (dang === 'VP8L') { chunkDu = Buffer.alloc(5); chunkDu[0] = 0x2f; chunkDu.writeUInt32LE((((rong - 1) & 0x3fff) | (((cao - 1) & 0x3fff) << 14)) >>> 0, 1); }
  else { chunkDu = Buffer.alloc(10); chunkDu.writeUIntLE(rong - 1, 4, 3); chunkDu.writeUIntLE(cao - 1, 7, 3); }
  const c = Buffer.alloc(8 + chunkDu.length + (chunkDu.length % 2)); c.write(dang, 0, 'latin1'); c.writeUInt32LE(chunkDu.length, 4); chunkDu.copy(c, 8);
  const rif = Buffer.alloc(12); rif.write('RIFF', 0, 'latin1'); rif.writeUInt32LE(4 + c.length, 4); rif.write('WEBP', 8, 'latin1');
  return Buffer.concat([rif, c]);
}
export const taoGif = () => Buffer.concat([Buffer.from('GIF89a', 'latin1'), Buffer.from([1, 0, 1, 0, 0, 0, 0]), Buffer.from([0x3b])]);
export const taoSvg = () => Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><script>alert(1)</script></svg>', 'utf8');
export const taoHtmlDoiDuoi = () => Buffer.from('<!doctype html><html><body><script>alert(1)</script></body></html>', 'utf8');
