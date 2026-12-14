// Nhận dạng và kiểm file logo (ADR 0005 D12; 35 P-62). Hàm thuần dùng ở ba nơi: Mac mini (trước khi lưu), `khuon-lo.mjs` (kiểm lại lô), route phục vụ logo.
// Chỉ PNG / JPEG / WebP, nhận bằng CHỮ KÝ ĐẦU FILE — không tin đuôi file, không tin Content-Type. SVG, ICO, GIF, HTML, XML và mọi thứ khác bị từ chối.
// Kích thước điểm ảnh đọc từ phần đầu file (không giải mã ảnh). JPEG được bỏ các đoạn siêu dữ liệu (EXIF, XMP, ghi chú…) trước khi lưu.
// Không import gì ngoài thư viện chuẩn; không in; không ném lỗi vì dữ liệu xấu (trả `{ ok: false, ma_loi }`).

export const TRAN_LOGO_BYTE = 100 * 1024; // D12: hạ từ đề xuất 200 KB của P-62 (kho gói miễn phí có hạn mức)
export const TRAN_LOGO_CANH = 2000;
export const LOAI_LOGO = Object.freeze(['png', 'jpeg', 'webp']);
export const KIEU_NOI_DUNG_LOGO = Object.freeze({ png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' });

const loi = (ma_loi) => ({ ok: false, ma_loi });
const CHU_KY_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const IEND_PNG = Buffer.from([0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
function docPng(b) {
  // 8 byte chữ ký + chunk IHDR (độ dài 13, loại "IHDR") đứng ngay sau.
  if (b.length < 33 || b.readUInt32BE(8) !== 13 || b.toString('latin1', 12, 16) !== 'IHDR') return loi('hong');
  if (!b.subarray(b.length - 12).equals(IEND_PNG)) return loi('hong'); // phải kết thúc đúng ở khối IEND: không nhận dữ liệu thừa phía sau (F-18 b)
  return { loai: 'png', rong: b.readUInt32BE(16), cao: b.readUInt32BE(20), du_lieu: b };
}

// JPEG: đi qua các đoạn cho tới SOS; lấy kích thước ở đoạn SOF; bỏ APP1…APP13, APP15 và COM (giữ APP0 = JFIF và APP14 = Adobe, vì APP14 quyết định cách giải mã màu).
const LA_SOF = (m) => m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc;
const GIU_APP = new Set([0xe0, 0xee]);
function docJpeg(b) {
  if (b.length < 4 || b[b.length - 2] !== 0xff || b[b.length - 1] !== 0xd9) return loi('hong'); // phải kết thúc bằng EOI: không nhận dữ liệu thừa phía sau
  const giu = [b.subarray(0, 2)];
  let i = 2; let rong = 0; let cao = 0; let thayScan = false;
  while (i < b.length) {
    if (b[i] !== 0xff) return loi('hong');
    while (b[i] === 0xff && i < b.length) i++; // byte đệm 0xFF
    const m = b[i++];
    if (m === undefined || m === 0x00) return loi('hong');
    if (m === 0xd9) return loi('hong'); // EOI trước khi có ảnh
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) continue; // đoạn không có độ dài
    if (i + 2 > b.length) return loi('hong');
    const dai = b.readUInt16BE(i);
    if (dai < 2 || i + dai > b.length) return loi('hong');
    const dau = i - 2; // vị trí của 0xFF
    if (LA_SOF(m)) {
      if (dai < 8) return loi('hong');
      cao = b.readUInt16BE(i + 3); rong = b.readUInt16BE(i + 5);
    }
    const sieuDuLieu = (m >= 0xe1 && m <= 0xef && !GIU_APP.has(m)) || m === 0xfe;
    if (m === 0xda) { // SOS: phần còn lại (dữ liệu nén + các đoạn tiếp theo của ảnh tiến trình + EOI) giữ nguyên
      if (!rong || !cao) return loi('hong');
      thayScan = true;
      giu.push(b.subarray(dau));
      break;
    }
    if (!sieuDuLieu) giu.push(b.subarray(dau, i + dai));
    i += dai;
  }
  if (!thayScan) return loi('hong');
  return { loai: 'jpeg', rong, cao, du_lieu: Buffer.concat(giu) };
}

function docWebp(b) {
  if (b.length < 25 || b.toString('latin1', 8, 12) !== 'WEBP') return loi('hong');
  if (b.readUInt32LE(4) + 8 !== b.length) return loi('hong'); // kích thước khai trong RIFF phải khớp, không dữ liệu thừa
  const loaiChunk = b.toString('latin1', 12, 16);
  if (loaiChunk === 'VP8 ') { // lossy: dấu 9D 01 2A rồi rộng/cao 14 bit
    if (b.length < 30) return loi('hong');
    if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return loi('hong');
    return { loai: 'webp', rong: b.readUInt16LE(26) & 0x3fff, cao: b.readUInt16LE(28) & 0x3fff, du_lieu: b };
  }
  if (loaiChunk === 'VP8L') { // lossless: byte 0x2F rồi (rộng-1) 14 bit, (cao-1) 14 bit
    if (b[20] !== 0x2f) return loi('hong');
    const v = b.readUInt32LE(21);
    return { loai: 'webp', rong: (v & 0x3fff) + 1, cao: ((v >>> 14) & 0x3fff) + 1, du_lieu: b };
  }
  if (loaiChunk === 'VP8X') { // mở rộng: rộng-1, cao-1 mỗi cái 24 bit
    if (b.length < 30) return loi('hong');
    return { loai: 'webp', rong: (b[24] | (b[25] << 8) | (b[26] << 16)) + 1, cao: (b[27] | (b[28] << 8) | (b[29] << 16)) + 1, du_lieu: b };
  }
  return loi('hong');
}

/**
 * @param {Uint8Array|Buffer} bytes  nhiều nhất `toiDaByte + 1` byte (người gọi đọc trần + 1 để biết là vượt)
 * @returns {{ ok: true, loai: 'png'|'jpeg'|'webp', rong: number, cao: number, du_lieu: Buffer } | { ok: false, ma_loi: 'khong_phai_anh'|'hong'|'qua_lon'|'qua_to' }}
 *   `du_lieu` là bản ĐÃ làm sạch (JPEG bỏ siêu dữ liệu) — lưu bản này, không lưu bản gốc.
 */
export function nhanDangAnh(bytes, { toiDaByte = TRAN_LOGO_BYTE, canhToiDa = TRAN_LOGO_CANH } = {}) {
  if (!(bytes instanceof Uint8Array)) return loi('khong_phai_anh');
  if (bytes.length > toiDaByte) return loi('qua_lon'); // không cắt: vượt là bỏ cả file
  const b = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length);
  let kq;
  if (b.length >= 8 && b.subarray(0, 8).equals(CHU_KY_PNG)) kq = docPng(b);
  else if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) kq = docJpeg(b);
  else if (b.length >= 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') kq = docWebp(b);
  else return loi('khong_phai_anh');
  if (kq.ok === false) return kq;
  if (!(kq.rong >= 1 && kq.cao >= 1)) return loi('hong');
  if (kq.rong > canhToiDa || kq.cao > canhToiDa) return loi('qua_to');
  if (kq.du_lieu.length > toiDaByte) return loi('qua_lon');
  return { ok: true, ...kq };
}

/** Loại ảnh theo CHỮ KÝ của bytes (không tin cột `loai`): trả 'image/png' | 'image/jpeg' | 'image/webp' hoặc null. Dùng cho Content-Type của route logo (35 P-63). */
export function kieuNoiDungTuChuKy(bytes) {
  const b = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes ?? []);
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return KIEU_NOI_DUNG_LOGO.png;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return KIEU_NOI_DUNG_LOGO.jpeg;
  if (b.length >= 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return KIEU_NOI_DUNG_LOGO.webp;
  return null;
}
