// Tiện ích cho cổng kiểm của bước AI: chuẩn hoá chữ, đoạn trích an toàn (R22). Cổng kiểm theo mục nằm ở buoc-ai.mjs.
export const TRICH_TOI_DA = 200; // R22 / AC-52

export const chuanHoaChu = (s) => String(s ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();

const CHUC_DANH = /(?:^|[\s(,;:-])(?:BS|Bs|TS|ThS|PGS|GS|CK[12I]*|Dr|DR|Bác sĩ|Bác Sĩ|bác sĩ|Tiến sĩ|Thạc sĩ|Ths)\.?\s+[A-ZĐÀ-Ỹ][a-zà-ỹ]+/u;
const BA_CHU_HOA = /(?:[A-ZĐÀ-Ỹ][a-zà-ỹ]+\s+){2}[A-ZĐÀ-Ỹ][a-zà-ỹ]+/u;

// R22: đoạn trích có vẻ chứa tên người (chức danh + tên, hoặc ≥ 3 từ viết hoa liền nhau) thì KHÔNG lưu chữ (vẫn nhận con số đã qua cổng).
export function traDoanTrichAnToan(trich) {
  if (!trich) return null;
  const t = chuanHoaChu(trich);
  if (!t || t.length > TRICH_TOI_DA) return null;
  if (CHUC_DANH.test(t) || BA_CHU_HOA.test(t)) return null;
  return t;
}
