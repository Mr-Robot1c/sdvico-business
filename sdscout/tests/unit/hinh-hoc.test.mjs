import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { diemTrongDaGiac, luoiBanDau, chiaO4, oGiaoDaGiac, zoomChoO, tamO } from '../../src/chung/hinh-hoc.mjs';

const q3 = JSON.parse(readFileSync(new URL('../../config/khu-vuc/q3-hcm.json', import.meta.url), 'utf8'));
const vuong = [[0, 0], [0, 10], [10, 10], [10, 0]];
const chuL = [[0, 0], [0, 10], [5, 10], [5, 5], [10, 5], [10, 0]];

test('điểm trong đa giác: vuông, hình L (lõm), ngoài', () => {
  assert.equal(diemTrongDaGiac(5, 5, vuong), true);
  assert.equal(diemTrongDaGiac(11, 5, vuong), false);
  assert.equal(diemTrongDaGiac(2, 2, chuL), true);
  assert.equal(diemTrongDaGiac(8, 8, chuL), false); // phần lõm của chữ L
});

test('đa giác Q3 thật: cơ sở trong Q3 vs ngoài (toạ độ đọc từ link Maps fixture)', () => {
  assert.equal(diemTrongDaGiac(10.7731981, 106.6887174, q3.da_giac), true); // Tấm Dentist, 298 Nguyễn Thị Minh Khai (toạ độ trong link Maps)
  assert.equal(diemTrongDaGiac(10.7828, 106.6958, q3.da_giac), true); // Hồ Con Rùa
  assert.equal(diemTrongDaGiac(10.7772898, 106.6815748, q3.da_giac), false); // 375 Nguyễn Thượng Hiền: bên kia đường, thuộc Q10
  assert.equal(diemTrongDaGiac(10.8000, 106.7100, q3.da_giac), false); // Bình Thạnh
  assert.equal(diemTrongDaGiac(10.7500, 106.6500, q3.da_giac), false); // Q5/Q10
});

test('chia ô tứ phân: 4 ô con phủ kín ô cha, không chồng', () => {
  const cha = { ma: 'r0c0', latS: 0, latN: 4, lngW: 0, lngE: 8 };
  const con = chiaO4(cha);
  assert.deepEqual(con.map((o) => o.ma), ['r0c0.0', 'r0c0.1', 'r0c0.2', 'r0c0.3']);
  const dienTich = (o) => (o.latN - o.latS) * (o.lngE - o.lngW);
  assert.equal(con.reduce((t, o) => t + dienTich(o), 0), dienTich(cha));
  assert.deepEqual(con[3], { ma: 'r0c0.3', latS: 2, latN: 4, lngW: 4, lngE: 8 });
});

test('lưới ban đầu 4x4 phủ khung bao Q3, ô giao đa giác', () => {
  const luoi = luoiBanDau(q3.khung_bao, 4);
  assert.equal(luoi.length, 16);
  assert.equal(luoi[0].latS, q3.khung_bao.vi_do_nam);
  assert.ok(Math.abs(luoi[15].lngE - q3.khung_bao.kinh_do_dong) < 1e-9);
  const giao = luoi.filter((o) => oGiaoDaGiac(o, q3.da_giac));
  assert.ok(giao.length >= 10 && giao.length <= 16);
});

test('ô giao đa giác: trong, ngoài, cắt cạnh, bao trọn đa giác', () => {
  assert.equal(oGiaoDaGiac({ latS: 4, latN: 6, lngW: 4, lngE: 6 }, vuong), true);
  assert.equal(oGiaoDaGiac({ latS: 20, latN: 22, lngW: 20, lngE: 22 }, vuong), false);
  assert.equal(oGiaoDaGiac({ latS: 9, latN: 12, lngW: 4, lngE: 6 }, vuong), true);
  assert.equal(oGiaoDaGiac({ latS: -5, latN: 15, lngW: -5, lngE: 15 }, vuong), true);
  assert.equal(oGiaoDaGiac({ latS: 6, latN: 9, lngW: 6, lngE: 9 }, chuL), false); // ô nằm trong phần lõm
  // chỉ cắt ngang qua giữa cạnh: không đỉnh nào của ô nằm trong, không đỉnh đa giác nằm trong ô
  assert.equal(oGiaoDaGiac({ latS: 4, latN: 6, lngW: -2, lngE: 12 }, vuong), true);
});

test('zoom: ô con = zoom cha + 1; kẹp trong [nhỏ nhất, lớn nhất]', () => {
  const o = luoiBanDau(q3.khung_bao, 4)[5];
  const lim = { zoomToiThieu: 11, zoomToiDa: 18 };
  const z = zoomChoO(o, 1000, lim);
  assert.equal(z, 17);
  assert.equal(zoomChoO(chiaO4(o)[0], 1000, lim), z + 1);
  assert.equal(zoomChoO({ latS: 10, latN: 10.0001, lngW: 106, lngE: 106.0001 }, 1000, lim), 18);
  assert.equal(zoomChoO({ latS: 0, latN: 50, lngW: 0, lngE: 50 }, 1000, lim), 11);
  const t = tamO(o);
  assert.ok(t.lat > o.latS && t.lat < o.latN);
});
