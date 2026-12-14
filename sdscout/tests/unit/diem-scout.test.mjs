// T-028: chấm 8 tiêu chí, hạng, ba luật cứng, "không rõ" vs "nguồn chưa mở" (AC-116, AC-122…AC-135, AC-170, AC-189, AC-192).
import test from 'node:test';
import assert from 'node:assert/strict';
import { napDiemScout, napNganh } from '../../src/chung/cau-hinh.mjs';
import {
  chamT1, chamT2, chamT3, chamT4, chamT5, chamT6, chamT7, chamT8, demMucThieu, demPhanHeThuCong, tiLeSuyLuan, xepHang, chamDiem, NGUON_CHUA_MO_LAT_1
} from '../../src/soi/diem-scout.mjs';

const cfg = napDiemScout();
const kenhDu = new Set(['email', 'hotline']);
const w = (thieu) => Object.fromEntries(['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'W8'].map((m, i) => [m, i < thieu ? 'thiếu' : 'có']));
const ph = (...p) => Object.fromEntries(['P3', 'P4', 'P8'].map((m) => [m, p.includes(m) ? { thuCong: true, muc: 'thấy trực tiếp' } : { thuCong: false, muc: 'thấy trực tiếp' }]));
const tl = (muc, n) => Array.from({ length: n }, () => muc);

test('AC-122: ví dụ của chủ — 15, 15, 15, 7,5, 5, 5, 10, 10 = 82,5 điểm, hạng A, không cờ chờ xem lại', () => {
  const r = chamDiem({
    mauNganh: 'co', soNhanSu: 40, soDiemKinhDoanh: 3, w: w(5), phanHe: ph('P3', 'P4'), soViTri: 2, thanPhien: { 'giao trễ': 1 },
    congNghe: { chuaDung: true }, nhomKhach: 'Nhỏ', kenh: kenhDu, mucChungCu: [...tl('thấy trực tiếp', 6), ...tl('suy luận', 3), 'không rõ']
  }, cfg);
  assert.deepEqual(r.diem, [15, 15, 15, 7.5, 5, 5, 10, 10]);
  assert.equal(r.diem_scout, 82.5);
  assert.equal(r.hang, 'A');
  assert.equal(r.ly_do_hang, null);
  assert.equal(r.cho_xem_lai, false);
});

test('AC-123: hồ sơ không bằng chứng — T1–T7 = 0 ghi "không rõ", T8 = 5 (một hotline), điểm 5, hạng C', () => {
  const r = chamDiem({ w: {}, phanHe: {}, kenh: ['hotline'], mucChungCu: [], nguonChuaKiemDuoc: [] }, cfg);
  assert.deepEqual(r.diem.slice(0, 7), [0, 0, 0, 0, 0, 0, 0]);
  for (let i = 1; i <= 7; i++) assert.equal(r.tieu_chi[`T${i}`].ly_do, 'không rõ', `T${i}`);
  assert.equal(r.tieu_chi.T8.diem, 5);
  assert.equal(r.diem_scout, 5);
  assert.equal(r.hang, 'C');
  assert.equal(r.cho_xem_lai, false, 'không kết luận nào → không gắn cờ');
  assert.equal(r.ti_le_suy_luan, null);
});

test('AC-124: không thấy dấu hiệu phần mềm → T7 = 0 ghi "không rõ" (không còn 10 điểm trung tính của F-001)', () => {
  const r = chamT7({ congNghe: {}, nhomKhach: 'Nhỏ' }, cfg);
  assert.equal(r.diem, 0);
  assert.equal(r.ly_do, 'không rõ');
});

test('AC-125: bảng ngưỡng T2', () => {
  const ca = [[30, 1], [null, 3], [29, 1], [10, 1], [9, 1], [null, 2], [null, 1]];
  assert.deepEqual(ca.map(([ns, dkd]) => chamT2({ soNhanSu: ns, soDiemKinhDoanh: dkd }, cfg).diem), [15, 15, 7.5, 7.5, 0, 0, 0]);
});

test('AC-126: bảng ngưỡng T3 và T4 (T4: đủ điểm cần cả BA phân hệ)', () => {
  assert.deepEqual([5, 4, 3, 2].map((n) => chamT3(w(n), cfg).diem), [15, 7.5, 7.5, 0]);
  assert.deepEqual([ph('P3', 'P4', 'P8'), ph('P3', 'P4'), ph('P3'), ph()].map((p) => chamT4(p, cfg).diem), [15, 7.5, 7.5, 0]);
});

test('AC-127: bảng ngưỡng T5, T6', () => {
  assert.deepEqual([5, 4, 1, 0].map((n) => chamT5({ soViTri: n }, cfg).diem), [10, 5, 5, 0]);
  assert.equal(chamT5({ soViTri: 0, moDiemMoi: true }, cfg).diem, 10);
  assert.deepEqual([3, 2, 1, 0].map((n) => chamT6({ 'giao trễ': n }, cfg).diem), [10, 5, 5, 0]);
  assert.equal(chamT6({ 'giao trễ': 2, 'sai đơn': 2 }, cfg).diem, 5, 'than phiền khác loại không cộng thành "cùng loại"');
});

test('AC-128: bảng ngưỡng T1, T7, T8', () => {
  assert.deepEqual(['co', 'gan', null].map((m) => chamT1(m, cfg).diem), [15, 7.5, 0]);
  const t7 = [{ congNghe: { chuaDung: true } }, { congNghe: {}, nhomKhach: 'Lớn bị bỏ rơi' }, { congNghe: { loaiPhanMem: 'roi' } }, { congNghe: { loaiPhanMem: 'tong_the' } }];
  assert.deepEqual(t7.map((x) => chamT7(x, cfg).diem), [10, 10, 5, 0]);
  assert.deepEqual([['email', 'hotline'], ['hotline'], ['hotline', 'trang'], []].map((k) => chamT8(k, cfg).diem), [10, 5, 5, 0]);
  assert.equal(chamT8(['email'], cfg).diem, 5, 'chỉ email công ty = một kênh');
});

test('AC-129: ngưỡng hạng 70 / 67,5 / 50 / 47,5', () => {
  const h = (d) => xepHang({ diemScout: d, t1: 15, t8: 10, tiLe: 0 }, cfg).hang;
  assert.deepEqual([70, 67.5, 50, 47.5].map(h), ['A', 'B', 'B', 'C']);
});

test('AC-130: luật cứng 1 — T8 = 0 thì không hạng A (72,5 → B, điểm giữ nguyên)', () => {
  const r = xepHang({ diemScout: 72.5, t1: 15, t8: 0, tiLe: 0 }, cfg);
  assert.equal(r.hang, 'B');
  assert.equal(r.ly_do_hang, 'luật cứng 1');
});

test('AC-131: luật cứng 2 — T1 = 0 thì cao nhất hạng B; 45 điểm vẫn C', () => {
  const a = xepHang({ diemScout: 70, t1: 0, t8: 10, tiLe: 0 }, cfg);
  assert.equal(a.hang, 'B');
  assert.equal(a.ly_do_hang, 'luật cứng 2');
  const c = xepHang({ diemScout: 45, t1: 0, t8: 10, tiLe: 0 }, cfg);
  assert.equal(c.hang, 'C');
  assert.equal(c.ly_do_hang, null);
  assert.equal(xepHang({ diemScout: 75, t1: 0, t8: 0, tiLe: 0 }, cfg).ly_do_hang, 'luật cứng 1, luật cứng 2');
});

test('AC-132: luật cứng 3 — suy luận trên 1/2 thì chờ xem lại; đúng 1/2 thì không', () => {
  const g = tiLeSuyLuan([...tl('suy luận', 6), ...tl('thấy trực tiếp', 4), 'không rõ', 'không rõ']);
  const h = tiLeSuyLuan([...tl('suy luận', 5), ...tl('thấy trực tiếp', 5)]);
  assert.equal(g, 0.6);
  assert.equal(xepHang({ diemScout: 75, t1: 15, t8: 10, tiLe: g }, cfg).cho_xem_lai, true);
  assert.equal(xepHang({ diemScout: 75, t1: 15, t8: 10, tiLe: g }, cfg).hang, 'A', 'đủ điểm hạng A, chưa vào DANH SÁCH hạng A cho tới khi chủ xác nhận (view v_bang_scout)');
  assert.equal(xepHang({ diemScout: 75, t1: 15, t8: 10, tiLe: h }, cfg).cho_xem_lai, false);
  assert.equal(tiLeSuyLuan(['không rõ']), null);
});

test('AC-116: W9 không vào số mục thiếu; 4 thiếu / 8 → T3 = 7,5', () => {
  const dv = { ...w(4), W9: 'có 3 dòng', W9_dong: [1, 2, 3] };
  const d = demMucThieu(dv);
  assert.equal(d.so_thieu, 4);
  assert.equal(d.mau_so, 8);
  assert.equal(chamT3(dv, cfg).diem, 7.5);
  assert.equal(demMucThieu({ W1: 'thiếu', W2: 'không rõ' }).so_thieu, 1, '"không rõ" không tính là thiếu (R45)');
});

test('AC-135: Tấm Dentist công bố 5 cơ sở → số điểm kinh doanh 5, T2 = 15, kèm link nguồn', () => {
  const r = chamT2({ soNhanSu: null, soDiemKinhDoanh: 5, linkDiemKinhDoanh: 'https://nieng-rang.com/' }, cfg);
  assert.equal(r.diem, 15);
  assert.ok(r.link.startsWith('https://nieng-rang.com'));
});

test('AC-170: F&B chưa có mẫu ngành (cấu hình thật) — T1 = 0 "không rõ"; T2–T8 cộng 72,5 → hạng B, luật cứng 2', () => {
  const fnb = napNganh('fnb');
  assert.equal(fnb.mau_nganh, null, 'cấu hình thật chưa khai mẫu ngành');
  const r = chamDiem({
    mauNganh: fnb.mau_nganh, soNhanSu: 40, w: w(5), phanHe: ph('P3', 'P4'), soViTri: 5, thanPhien: { 'giao trễ': 1 },
    congNghe: { chuaDung: true }, kenh: kenhDu, mucChungCu: tl('thấy trực tiếp', 4)
  }, cfg);
  assert.deepEqual(r.diem.slice(1), [15, 15, 7.5, 10, 5, 10, 10]);
  assert.equal(r.tieu_chi.T1.diem, 0);
  assert.equal(r.tieu_chi.T1.ly_do, 'không rõ');
  assert.equal(r.diem_scout, 72.5);
  assert.equal(r.hang, 'B');
  assert.equal(r.ly_do_hang, 'luật cứng 2');
});

test('AC-189: chỉ ba phân hệ; kết luận cho "Đơn bán" / "Nhân sự" bị bỏ; đủ điểm T4 cần cả ba', () => {
  const du = ph('P3', 'P4', 'P8');
  const them = { ...du, 'Đơn bán': { thuCong: true, muc: 'thấy trực tiếp' }, 'Nhân sự': { thuCong: true, muc: 'thấy trực tiếp' }, P1: { thuCong: true, muc: 'thấy trực tiếp' } };
  assert.equal(demPhanHeThuCong(them), 3, 'tối đa 3');
  assert.deepEqual([du, ph('P3', 'P4'), ph('P3'), ph()].map((p) => chamT4(p, cfg).diem), [15, 7.5, 7.5, 0]);
  assert.equal(demPhanHeThuCong({ P1: { thuCong: true, muc: 'thấy trực tiếp' }, 'Đơn bán': { thuCong: true, muc: 'thấy trực tiếp' } }), 0);
});

test('AC-188 (mức đếm): phân hệ ở mức suy luận không được đếm vào số phân hệ thủ công', () => {
  assert.equal(demPhanHeThuCong({ P4: { thuCong: true, muc: 'suy luận' } }), 0);
  assert.equal(demPhanHeThuCong({ P4: { thuCong: true, muc: 'thấy trực tiếp' } }), 1);
});

test('AC-192: tiêu chí 0 điểm tách "không rõ" và "nguồn chưa mở"; số than phiền vẫn null', () => {
  const r = chamDiem({
    phanHe: { P3: { thuCong: false, muc: 'không rõ' }, P4: { thuCong: false, muc: 'không rõ' }, P8: { thuCong: false, muc: 'không rõ' } },
    w: w(0), soViTri: null, thanPhien: null, kenh: ['hotline'], mucChungCu: [], nguonChuaKiemDuoc: NGUON_CHUA_MO_LAT_1
  }, cfg);
  assert.equal(r.tieu_chi.T6.diem, 0);
  assert.equal(r.tieu_chi.T6.ly_do, 'nguồn chưa mở');
  assert.equal(r.tieu_chi.T5.diem, 0);
  assert.equal(r.tieu_chi.T5.ly_do, 'không rõ', 'trang tuyển dụng của web đã đọc được mà không có tin');
  assert.equal(r.tieu_chi.T4.phan_he.P8, 'nguồn chưa mở');
  assert.equal(r.tieu_chi.T4.phan_he.P3, 'không rõ');
  // nguon_thieu: nguồn nuôi tiêu chí đang chưa kiểm được — hiện tách khỏi "không rõ"
  assert.ok(r.nguon_thieu.some((x) => x.tieu_chi === 'T6' && x.nguon === 'loi_danh_gia_maps'));
  assert.ok(r.nguon_thieu.some((x) => x.tieu_chi === 'T5' && x.nguon === 'bai_dang_trang_chinh_thuc'));
  assert.ok(!r.nguon_thieu.some((x) => x.tieu_chi === 'T3'));
});

test('điểm scout luôn là bội của 2,5 và chỉ gồm 0 / nửa / tối đa mỗi tiêu chí (R: giá trị chỉ là 0, nửa, tối đa)', () => {
  const toiDa = [15, 15, 15, 15, 10, 10, 10, 10];
  const r = chamDiem({ mauNganh: 'gan', soNhanSu: 12, w: w(3), phanHe: ph('P3'), soViTri: 1, thanPhien: { x: 1 }, congNghe: { loaiPhanMem: 'roi' }, kenh: ['hotline'], mucChungCu: [] }, cfg);
  r.diem.forEach((d, i) => assert.ok([0, toiDa[i] / 2, toiDa[i]].includes(d), `T${i + 1}=${d}`));
  assert.equal(r.diem_scout % 2.5, 0);
});
