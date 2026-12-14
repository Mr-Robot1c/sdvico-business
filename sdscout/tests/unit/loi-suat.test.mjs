// T-010: dừng thích ứng theo lợi suất. Dãy "thật" lấy từ lượt 1 Quận 3 (số cơ sở không bị loại mới so với cả lượt của từng truy vấn, theo thứ tự quét).
import test from 'node:test';
import assert from 'node:assert/strict';
import { dungTheoLoiSuat, nenChiaO } from '../../src/tim/loi-suat.mjs';
import { napScout } from '../../src/chung/cau-hinh.mjs';

const LS = napScout().maps.loi_suat; // { bat, nguong_moi: 3, so_lien_tiep: 3, nguong_chia_o_cha: 5 }
// điểm dừng đầu tiên (số truy vấn đã dùng) khi quét dãy theo thứ tự, hoặc dãy.length nếu không dừng
const diemDung = (gains, ls = LS) => { for (let i = 1; i <= gains.length; i++) if (dungTheoLoiSuat(gains.slice(0, i), ls)) return i; return gains.length; };

const NHA_KHOA = [39, 18, 11, 21, 6, 11, 20, 14, 4, 3, 5, 8, 0];
const PHONG_KHAM = [11, 1, 1, 3, 0, 1, 2, 0, 1, 0, 0, 0, 0];
const NIENG = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

test('từ khoá đầu dày ("nha khoa") không bị dừng sớm: chạy đủ 13 ô', () => {
  assert.equal(diemDung(NHA_KHOA), 13);
  for (let i = 1; i <= 13; i++) assert.equal(dungTheoLoiSuat(NHA_KHOA.slice(0, i), LS), false, `không dừng ở ${i}`);
});

test('từ khoá kém dừng đúng lúc: "niềng răng" dừng sau 3 truy vấn; "phòng khám" dừng sau 7 (không dừng khi còn một nhịp ra ≥ 3); chưa đủ N truy vấn thì không dừng', () => {
  assert.equal(diemDung(NIENG), 3);
  assert.equal(diemDung(PHONG_KHAM), 7);
  assert.equal(dungTheoLoiSuat([0, 0], LS), false);
  assert.equal(dungTheoLoiSuat([], LS), false);
});

test('một nhịp ra nhiều giữa chuỗi thấp cắt chuỗi: [1,1,9,1,1] chưa dừng, [1,1,9,1,1,0] dừng', () => {
  assert.equal(dungTheoLoiSuat([1, 1, 9, 1, 1], LS), false);
  assert.equal(dungTheoLoiSuat([1, 1, 9, 1, 1, 0], LS), true);
});

test('ngưỡng và N đọc từ cấu hình', () => {
  assert.equal(dungTheoLoiSuat([5, 5, 5], { nguong_moi: 6, so_lien_tiep: 3 }), true);
  assert.equal(dungTheoLoiSuat([5, 5, 5], { nguong_moi: 5, so_lien_tiep: 3 }), false);
  assert.equal(dungTheoLoiSuat([9, 9, 0, 0], { nguong_moi: 3, so_lien_tiep: 2 }), true);
});

test('chia ô: chỉ khi bão hoà VÀ còn ra cơ sở mới; ô con ở vùng còn ra mới vẫn được quét', () => {
  const k = (o) => nenChiaO({ zoomToiDa: 18, zoom: 17, ...o }, LS);
  assert.deepEqual(k({ baoHoa: true, gain: 39 }), { chia: true, lyDo: 'bao_hoa_con_loi_suat' });
  assert.deepEqual(k({ baoHoa: true, gain: 5 }), { chia: true, lyDo: 'bao_hoa_con_loi_suat' }); // đúng ngưỡng: vẫn chia
  assert.deepEqual(k({ baoHoa: true, gain: 4 }), { chia: false, lyDo: 'loi_suat_thap' });
  assert.deepEqual(k({ baoHoa: true, gain: 0 }), { chia: false, lyDo: 'loi_suat_thap' });
  assert.deepEqual(k({ baoHoa: false, gain: 99 }), { chia: false, lyDo: 'khong_bao_hoa' });
  assert.deepEqual(k({ baoHoa: true, gain: 99, zoom: 18 }), { chia: false, lyDo: 'toi_da_zoom' });
  assert.deepEqual(k({ baoHoa: true, gain: null }), { chia: true, lyDo: 'bao_hoa_con_loi_suat' }); // ô cũ chưa đo: như trước
  assert.equal(nenChiaO({ baoHoa: true, gain: 0, zoom: 17, zoomToiDa: 18 }, { ...LS, bat: false }).chia, true); // tắt luật: như cũ
});

test('ô con: chuỗi thấp phải trải trên >= 2 ô cha; ô gốc (không có cha) thì không cần', () => {
  assert.equal(dungTheoLoiSuat([0, 0, 0], LS, [7, 7, 7]), false, 'cả ba cùng một ô cha: chưa đại diện');
  assert.equal(dungTheoLoiSuat([0, 0, 0], LS, [7, 7, 8]), true);
  assert.equal(dungTheoLoiSuat([9, 0, 0, 0], LS, [1, 7, 7, 8]), true);
  assert.equal(dungTheoLoiSuat([0, 0, 0], LS, [null, null, null]), true);
  assert.equal(dungTheoLoiSuat([0, 0, 0], LS), true);
});
