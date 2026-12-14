import test from 'node:test';
import assert from 'node:assert/strict';
import { taoDbTam, BO_QUA } from './_db.mjs';
import { dungNhomNeuHetLoiSuat, oKeTiep, khepQuetLuotScout, demCoSoCuaLuot, datLaiOLoi } from '../../src/tim/luu.mjs';
import { dungTheoLoiSuat } from '../../src/tim/loi-suat.mjs';

const LS = { bat: true, nguong_moi: 3, so_lien_tiep: 3, nguong_chia_o_cha: 5 };

test('lợi suất trong DB: nhóm hết cơ sở mới bị bỏ qua; nhóm khác và tầng nông hơn không bị đụng; ô con ưu tiên theo ô cha nhiều mới nhất; khép lượt ghi lý do', { skip: BO_QUA }, async () => {
  const d = await taoDbTam();
  try {
    const { rows: [l] } = await d.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa) VALUES ('nha-khoa','k','[]') RETURNING id`);
    let n = 0;
    const o = async (tk, ma, sau, cha, tt, moi) => (await d.admin.query(
      `INSERT INTO scout.o_tim (luot_id, tu_khoa, o_ma, do_sau, cha_id, lat_s, lat_n, lng_w, lng_e, zoom, trang_thai, so_moi_ca_luot, so_trong_khu, quet_luc)
       VALUES ($1,$2,$3,$4,$5,1,2,1,2,17,$6,$7,$8, CASE WHEN $6 = 'cho' THEN NULL ELSE now() + ($9::int * interval '1 second') END) RETURNING *`, [l.id, tk, ma, sau, cha, tt, moi, 10, n++])).rows[0];
    // từ khoá "niềng": 3 truy vấn gốc liên tiếp 0 mới, còn 2 ô gốc + 1 ô con chờ; từ khoá "nha khoa" dày
    const n1 = await o('niềng', 'r0c0', 0, null, 'xong', 0), n2 = await o('niềng', 'r0c1', 0, null, 'xong', 1), n3 = await o('niềng', 'r0c2', 0, null, 'xong', 0);
    const n4 = await o('niềng', 'r0c3', 0, null, 'cho', null), n5 = await o('niềng', 'r0c0.0', 1, n1.id, 'cho', null);
    const k1 = await o('nha khoa', 'r1c0', 0, null, 'xong', 30), k2 = await o('nha khoa', 'r1c1', 0, null, 'xong', 20);
    const k3 = await o('nha khoa', 'r1c2', 0, null, 'xong', 2);
    const k4 = await o('nha khoa', 'r1c3', 0, null, 'cho', null);
    assert.equal(await dungNhomNeuHetLoiSuat(d.worker, k3, LS, dungTheoLoiSuat), 0); // [30,20,2]: chưa dừng
    assert.equal(await dungNhomNeuHetLoiSuat(d.worker, n3, LS, dungTheoLoiSuat), 2); // niềng tầng 0 -> bỏ qua ô gốc chờ + ô con chờ
    assert.equal(await dungNhomNeuHetLoiSuat(d.worker, { ...n3, bat: false }, { ...LS, bat: false }, dungTheoLoiSuat), 0); // tắt luật
    const tt = async (id) => (await d.admin.query('SELECT trang_thai FROM scout.o_tim WHERE id = $1', [id])).rows[0].trang_thai;
    assert.deepEqual([await tt(n4.id), await tt(n5.id), await tt(k4.id)], ['bo_qua_loi_suat', 'bo_qua_loi_suat', 'cho']);
    // thứ tự: tầng nông trước; trong tầng 1, ô con của ô cha nhiều mới hơn trước (cha chưa đo thì dùng số trong khu)
    const c1 = await o('nha khoa', 'r1c0.0', 1, k2.id, 'cho', null), c2 = await o('nha khoa', 'r1c0.1', 1, k1.id, 'cho', null);
    assert.equal((await oKeTiep(d.worker, l.id)).id, k4.id);
    await d.admin.query(`UPDATE scout.o_tim SET trang_thai = 'xong' WHERE id = $1`, [k4.id]);
    assert.equal((await oKeTiep(d.worker, l.id)).id, c2.id); // cha k1 (30 mới) trước cha k2 (20 mới)
    await d.admin.query(`UPDATE scout.o_tim SET trang_thai = 'xong' WHERE id = $1`, [c2.id]);
    assert.equal((await oKeTiep(d.worker, l.id)).id, c1.id);
    await d.admin.query(`UPDATE scout.o_tim SET trang_thai = 'xong' WHERE id = $1`, [c1.id]);
    assert.equal(await oKeTiep(d.worker, l.id), null);
    // khép đợt quét (lượt scout KHÔNG tự Hoàn tất, R70): có ô bỏ qua -> loi_suat
    assert.deepEqual(await khepQuetLuotScout(d.worker, l.id), { lyDo: 'loi_suat', soBoQua: 2 });
    const { rows: [lt] } = await d.admin.query('SELECT trang_thai, ly_do_dung, so_o_bo_qua FROM scout.luot_tim WHERE id = $1', [l.id]);
    assert.deepEqual(lt, { trang_thai: 'Đang chạy', ly_do_dung: 'loi_suat', so_o_bo_qua: 2 });
    // lượt quét hết
    const { rows: [l2] } = await d.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa) VALUES ('nha-khoa','k2','[]') RETURNING id`);
    assert.deepEqual(await khepQuetLuotScout(d.worker, l2.id), { lyDo: 'quet_het', soBoQua: 0 });
    assert.equal(await demCoSoCuaLuot(d.worker, l2.id), 0);
  } finally { await d.bo(); }
});

test('lượt cũ: ước lượng lợi suất từ thời điểm tìm thấy rồi dừng nhóm hết lợi suất; ô đã có số đo không bị ghi đè; lặp lại không đổi', { skip: BO_QUA }, async () => {
  const { apLoiSuatChoLuotCu } = await import('../../src/tim/luu.mjs');
  const d = await taoDbTam();
  try {
    const { rows: [l] } = await d.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa) VALUES ('nha-khoa','k','[]') RETURNING id`);
    const t0 = Date.parse('2026-12-11T04:00:00Z');
    const iso = (ph) => new Date(t0 + ph * 60_000).toISOString();
    const o = async (tk, ma, ph, tt = 'xong') => (await d.admin.query(
      `INSERT INTO scout.o_tim (luot_id, tu_khoa, o_ma, do_sau, lat_s, lat_n, lng_w, lng_e, zoom, trang_thai, quet_luc) VALUES ($1,$2,$3,0,1,2,1,2,17,$4,$5) RETURNING id`, [l.id, tk, ma, tt, tt === 'cho' ? null : iso(ph)])).rows[0].id;
    // nha khoa quét lúc phút 1, 2, 3 (tìm 4, 3, 5 cơ sở); niềng quét lúc 4, 5, 6 (tìm 0, 1, 0); còn 1 ô niềng chờ
    const a = [await o('nha khoa', 'a1', 1), await o('nha khoa', 'a2', 2), await o('nha khoa', 'a3', 3)];
    const b = [await o('niềng', 'b1', 4), await o('niềng', 'b2', 5), await o('niềng', 'b3', 6)];
    const bCho = await o('niềng', 'b4', 0, 'cho');
    let m = 0;
    const them = async (phut, loai = false) => {
      m++;
      const { rows: [c] } = await d.admin.query(`INSERT INTO scout.co_so (ma_dia_diem_maps, ten, ten_chuan_hoa, link_maps, lat, lng, nganh, khu_vuc, luot_dau_tien_id, trang_thai, ly_do_loai) VALUES ($1,'x','x','u',1,1,'nha-khoa','k',$2,$3,$4) RETURNING id`, [`m${m}`, l.id, loai ? 'Đã loại' : 'Đã tìm thấy', loai ? 'ngoài ngành' : null]);
      await d.admin.query('INSERT INTO scout.co_so_luot (co_so_id, luot_id, la_moi, thay_luc) VALUES ($1,$2,true,$3)', [c.id, l.id, iso(phut - 0.5)]);
    };
    for (const [phut, n] of [[1, 4], [2, 3], [3, 5], [5, 1]]) for (let i = 0; i < n; i++) await them(phut);
    await them(1, true); await them(4, true); // cơ sở bị loại không tính
    await d.admin.query('UPDATE scout.o_tim SET so_moi_ca_luot = 99 WHERE id = $1', [a[0]]); // đã đo: giữ nguyên
    const LS = { bat: true, nguong_moi: 3, so_lien_tiep: 3, nguong_chia_o_cha: 5 };
    const kq = await apLoiSuatChoLuotCu(d.worker, l.id, LS, dungTheoLoiSuat);
    assert.equal(kq.oUocLuong, 5); // 6 ô đã quét trừ 1 ô đã có số đo
    const g = async (id) => (await d.admin.query('SELECT so_moi_ca_luot x FROM scout.o_tim WHERE id = $1', [id])).rows[0].x;
    assert.deepEqual([await g(a[0]), await g(a[1]), await g(a[2])], [99, 3, 5]);
    assert.deepEqual([await g(b[0]), await g(b[1]), await g(b[2])], [0, 1, 0]);
    assert.deepEqual(kq.nhomDung, [{ tuKhoa: 'niềng', doSau: 0, soBoQua: 1 }]);
    assert.equal((await d.admin.query('SELECT trang_thai t FROM scout.o_tim WHERE id = $1', [bCho])).rows[0].t, 'bo_qua_loi_suat');
    const lai = await apLoiSuatChoLuotCu(d.worker, l.id, LS, dungTheoLoiSuat);
    assert.deepEqual([lai.oUocLuong, lai.nhomDung], [0, []]);
  } finally { await d.bo(); }
});

test('quet-them: mở lại ô bỏ qua theo từ khoá, lượt Hoàn tất về Đang chạy; không có gì để mở thì không đổi lượt; ô con cùng một cha không làm dừng nhóm', { skip: BO_QUA }, async () => {
  const { moLaiOBoQua } = await import('../../src/tim/luu.mjs');
  const d = await taoDbTam();
  try {
    const { rows: [l] } = await d.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa, trang_thai, hoan_tat_luc, ly_do_dung, so_o_bo_qua) VALUES ('nha-khoa','k','[]','Hoàn tất', now(), 'loi_suat', 3) RETURNING id`);
    const o = async (tk, ma, tt) => (await d.admin.query(`INSERT INTO scout.o_tim (luot_id, tu_khoa, o_ma, lat_s, lat_n, lng_w, lng_e, zoom, trang_thai) VALUES ($1,$2,$3,1,2,1,2,17,$4) RETURNING id`, [l.id, tk, ma, tt])).rows[0].id;
    await o('a', 'a1', 'bo_qua_loi_suat'); await o('a', 'a2', 'bo_qua_loi_suat'); await o('b', 'b1', 'bo_qua_loi_suat');
    assert.equal(await moLaiOBoQua(d.worker, l.id, 'zzz'), 0);
    assert.equal((await d.admin.query('SELECT trang_thai t FROM scout.luot_tim WHERE id = $1', [l.id])).rows[0].t, 'Hoàn tất');
    assert.equal(await moLaiOBoQua(d.worker, l.id, 'a'), 2);
    const { rows: [lt] } = await d.admin.query('SELECT trang_thai, ly_do_dung, so_o_bo_qua FROM scout.luot_tim WHERE id = $1', [l.id]);
    assert.deepEqual(lt, { trang_thai: 'Đang chạy', ly_do_dung: null, so_o_bo_qua: null });
    assert.equal((await d.admin.query(`SELECT count(*)::int n FROM scout.o_tim WHERE luot_id = $1 AND trang_thai = 'bo_qua_loi_suat'`, [l.id])).rows[0].n, 1);
    // ba ô con liên tiếp 0 mới nhưng cùng một cha -> chưa dừng
    const cha = await o('c', 'c0', 'da_chia');
    const con = (ma) => d.admin.query(`INSERT INTO scout.o_tim (luot_id, tu_khoa, o_ma, do_sau, cha_id, lat_s, lat_n, lng_w, lng_e, zoom, trang_thai, so_moi_ca_luot, quet_luc) VALUES ($1,'c',$2,1,$3,1,2,1,2,18,'xong',0, now()) RETURNING *`, [l.id, ma, cha]).then((r) => r.rows[0]);
    await con('c0.0'); await con('c0.1'); const ba = await con('c0.2'); await o('c', 'c1.0', 'cho');
    assert.equal(await dungNhomNeuHetLoiSuat(d.worker, ba, LS, dungTheoLoiSuat), 0);
  } finally { await d.bo(); }
});

test('đặt lại ô lỗi: chỉ ô loi của lượt chỉ định về cho + so_lan_loi=0; ô khác và lượt khác không đụng', { skip: BO_QUA }, async () => {
  const d = await taoDbTam();
  try {
    const luot = async (kv) => (await d.admin.query(`INSERT INTO scout.luot_tim (nganh, khu_vuc, tu_khoa) VALUES ('nha-khoa',$1,'[]') RETURNING id`, [kv])).rows[0].id;
    const l1 = await luot('k1'), l2 = await luot('k2');
    let n = 0;
    const o = async (l, tt, loi) => (await d.admin.query(
      `INSERT INTO scout.o_tim (luot_id, tu_khoa, o_ma, do_sau, lat_s, lat_n, lng_w, lng_e, zoom, trang_thai, so_lan_loi) VALUES ($1,'x',$2,0,1,2,1,2,17,$3,$4) RETURNING id`, [l, `r0c${n++}`, tt, loi])).rows[0].id;
    const a = await o(l1, 'loi', 3), b = await o(l1, 'xong', 0), c = await o(l1, 'cho', 1), z = await o(l2, 'loi', 3);
    assert.equal(await datLaiOLoi(d.worker, l1), 1);
    const st = async (id) => (await d.admin.query('SELECT trang_thai, so_lan_loi FROM scout.o_tim WHERE id = $1', [id])).rows[0];
    assert.deepEqual(await st(a), { trang_thai: 'cho', so_lan_loi: 0 });
    assert.deepEqual(await st(b), { trang_thai: 'xong', so_lan_loi: 0 });
    assert.deepEqual(await st(c), { trang_thai: 'cho', so_lan_loi: 1 });
    assert.deepEqual(await st(z), { trang_thai: 'loi', so_lan_loi: 3 });
    assert.equal(await datLaiOLoi(d.worker, l1), 0);
  } finally { await d.bo(); }
});
