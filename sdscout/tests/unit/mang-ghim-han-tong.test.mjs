// F-19 (35 mục 3.8): layHttp có hạn TỔNG thời gian — máy chủ cục bộ trả nhỏ giọt 1 byte mỗi 100 ms không giữ được lời gọi quá hạn.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { layHttp } from '../../src/chung/mang-ghim.mjs';

const mang = { laIp: () => true, congChoPhep: null };
const mayNhoGiot = () => new Promise((res) => {
  const s = http.createServer((q, r) => {
    r.writeHead(200, { 'content-type': 'image/png' });
    const t = setInterval(() => r.write('x'), 100);
    r.on('close', () => clearInterval(t));
  });
  s.listen(0, '127.0.0.1', () => res({ port: s.address().port, dong: () => { s.closeAllConnections?.(); s.close(); } }));
});

test('F-19: nhỏ giọt dưới hạn không hoạt động (timeoutMs 10 s) vẫn bị cắt ở hạn TỔNG; kết thúc trong hạn, không trả byte nào', async () => {
  const s = await mayNhoGiot();
  try {
    const t0 = Date.now();
    await assert.rejects(layHttp(`http://127.0.0.1:${s.port}/logo.png`, { ...mang, timeoutMs: 10_000, hanTongMs: 600, toiDaByte: 100_000 }), (e) => e.name === 'TimeoutError');
    assert.ok(Date.now() - t0 < 3000, 'kết thúc gần hạn tổng, không chờ tới trần byte');
  } finally { s.dong(); }
});

test('F-19: yêu cầu bình thường (xong trước hạn tổng) vẫn trả đủ; hạn mặc định 30 s không cản đường robots', async () => {
  const s = http.createServer((q, r) => r.end('User-agent: *\nDisallow:\n'));
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  try {
    const kq = await layHttp(`http://127.0.0.1:${s.address().port}/robots.txt`, { ...mang });
    assert.equal(kq.status, 200); assert.match(kq.body.toString(), /User-agent/);
  } finally { s.closeAllConnections?.(); s.close(); }
});
