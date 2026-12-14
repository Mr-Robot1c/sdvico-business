// F-6 (review 31 §3.7): kiểm địa chỉ NGAY LÚC MỞ KẾT NỐI, không kiểm trước rồi phân giải lại.
// Một hàm phân giải dùng chung: tên miền -> mọi địa chỉ phải công cộng -> kết nối thẳng tới địa chỉ vừa kiểm (không phân giải lần hai).
//  - Node (fetch/tls/http): `lookupGhim` cắm vào tuỳ chọn `lookup` của net/tls/http; `layHttp` là GET không theo 3xx.
//  - Chrome: `dungProxyGhim` — proxy cục bộ 127.0.0.1 làm việc phân giải + kiểm + nối; Chrome KHÔNG tự phân giải tên miền web (kể cả tài nguyên con,
//    chặng 3xx, iframe, XHR). Chrome chạy với --proxy-server trỏ vào đây (xem trinh-duyet.mjs).
import dns from 'node:dns/promises';
import net from 'node:net';
import http from 'node:http';
import https from 'node:https';
import { laIpCongCong } from './mang-an-toan.mjs';

const CONG_CHO_PHEP = ['80', '443'];
const traLoi = (lookup) => lookup ?? ((h) => dns.lookup(h, { all: true }));

// Trả { ok, ly_do, dia_chi: [{address, family}] }. IP là chữ (literal) thì không phân giải. laIp / lookup tiêm được để test.
export async function phanGiaiCongCong(host, { lookup, laIp = laIpCongCong } = {}) {
  const h = String(host).replace(/^\[|\]$/g, '');
  if (net.isIP(h)) return laIp(h) ? { ok: true, dia_chi: [{ address: h, family: net.isIP(h) }] } : { ok: false, ly_do: 'IP không công cộng', dia_chi: [] };
  let ds;
  try { ds = await traLoi(lookup)(h); } catch { return { ok: false, ly_do: 'không phân giải được tên miền', dia_chi: [] }; }
  if (!Array.isArray(ds)) ds = [ds];
  if (!ds.length || !ds.every((d) => laIp(d.address))) return { ok: false, ly_do: 'tên miền trỏ tới IP không công cộng', dia_chi: [] };
  return { ok: true, dia_chi: ds.map((d) => ({ address: d.address, family: d.family ?? net.isIP(d.address) })) };
}

// Hàm `lookup` cho net.connect / tls.connect / http.request. Kết nối dùng ĐÚNG địa chỉ trả ở đây.
export function lookupGhim({ lookup, laIp = laIpCongCong } = {}) {
  return (hostname, options, cb) => {
    if (typeof options === 'function') { cb = options; options = {}; }
    phanGiaiCongCong(hostname, { lookup, laIp }).then((kq) => {
      if (!kq.ok) return cb(Object.assign(new Error(`chặn kết nối: ${kq.ly_do}`), { code: 'ESCOUTBLOCK' }));
      if (options?.all) return cb(null, kq.dia_chi);
      cb(null, kq.dia_chi[0].address, kq.dia_chi[0].family);
    }, (e) => cb(e));
  };
}

// GET/HEAD một URL, KHÔNG theo chuyển hướng. Trả { status, headers, body: Buffer (cắt ở toiDaByte) }. Ném lỗi nếu địa chỉ không công cộng.
// congChoPhep = null: không giới hạn cổng (chỉ cho test). hanTongMs: hạn tổng kể từ lúc gửi (F-19), hết thì huỷ và ném TimeoutError.
export function layHttp(url, { method = 'GET', timeoutMs = 15000, toiDaByte = 200_000, headers = {}, lookup, laIp = laIpCongCong, ca, congChoPhep = CONG_CHO_PHEP, hanTongMs = 30_000 } = {}) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(url); } catch { return reject(new Error('URL không hợp lệ')); }
    if (!/^https?:$/.test(u.protocol)) return reject(new Error(`giao thức ${u.protocol} không cho phép`));
    const cong = u.port || (u.protocol === 'https:' ? '443' : '80');
    if (congChoPhep && !congChoPhep.includes(cong)) return reject(new Error(`cổng ${cong} không cho phép`));
    const host = u.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(host) && !laIp(host)) return reject(Object.assign(new Error('chặn kết nối: IP không công cộng'), { code: 'ESCOUTBLOCK' })); // IP literal không đi qua lookup
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request({ protocol: u.protocol, hostname: host, port: cong, path: u.pathname + u.search, method, headers: { 'user-agent': 'SDScout', ...headers }, lookup: lookupGhim({ lookup, laIp }), ca, timeout: timeoutMs, agent: false }, (res) => {
      const phan = []; let n = 0;
      res.on('data', (d) => { n += d.length; if (n <= toiDaByte) phan.push(d); else { phan.push(d.subarray(0, Math.max(0, toiDaByte - (n - d.length)))); req.destroy(); resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(phan) }); } });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(phan) }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(Object.assign(new Error('hết giờ'), { name: 'TimeoutError' })));
    const dongHo = setTimeout(() => req.destroy(Object.assign(new Error('hết hạn tổng'), { name: 'TimeoutError' })), hanTongMs); // F-19: hạn TỔNG cho cả yêu cầu (timeout ở trên chỉ là hạn không hoạt động)
    req.on('close', () => clearTimeout(dongHo));
    req.on('error', reject);
    req.end();
  });
}

const HOP = new Set(['connection', 'proxy-connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade']);

// CHƯA NỐI VÀO CHẠY THẬT: AC-84 đang cấm khai proxy trong src/ (xem nợ ở trinh-duyet.mjs). Có test (mang-ghim.test.mjs). Dùng cần sửa AC-84 trước.
// Proxy cục bộ cho Chrome. Mọi kết nối ra ngoài đều qua phanGiaiCongCong rồi nối thẳng tới địa chỉ đã kiểm.
// Trả { port, url, thongKe: { chan: [{dich, ly_do}], nhan }, dong() }.
export async function dungProxyGhim({ lookup, laIp = laIpCongCong, congChoPhep = CONG_CHO_PHEP, nhanDong = 120_000 } = {}) {
  const thongKe = { chan: [], nhan: 0 };
  const phanTichDich = (s) => { const m = /^\[?([^\]]+?)\]?:(\d+)$/.exec(s); return m ? { host: m[1], cong: m[2] } : null; };
  const kiem = async (host, cong) => {
    if (congChoPhep && !congChoPhep.includes(String(cong))) return { ok: false, ly_do: `cổng ${cong} không cho phép` };
    return phanGiaiCongCong(host, { lookup, laIp });
  };
  const chan = (dich, ly_do) => { thongKe.chan.push({ dich, ly_do }); };

  const server = http.createServer(async (req, res) => { // HTTP thường: URL tuyệt đối
    thongKe.nhan++;
    let u;
    try { u = new URL(req.url); } catch { res.writeHead(400).end(); return; }
    if (u.protocol !== 'http:') { res.writeHead(400).end(); return; }
    const cong = u.port || '80';
    const kq = await kiem(u.hostname, cong);
    if (!kq.ok) { chan(`${u.hostname}:${cong}`, kq.ly_do); res.writeHead(403, { 'content-type': 'text/plain' }).end('Blocked by SDScout (R32)'); return; }
    const headers = Object.fromEntries(Object.entries(req.headers).filter(([k]) => !HOP.has(k)));
    const ra = http.request({ host: kq.dia_chi[0].address, family: kq.dia_chi[0].family, port: cong, method: req.method, path: u.pathname + u.search, headers, setHost: false, agent: false, timeout: nhanDong }, (r) => {
      res.writeHead(r.statusCode, Object.fromEntries(Object.entries(r.headers).filter(([k]) => !HOP.has(k))));
      r.pipe(res);
    });
    ra.on('timeout', () => ra.destroy());
    ra.on('error', () => { if (!res.headersSent) res.writeHead(502).end(); else res.destroy(); });
    req.pipe(ra);
  });

  server.on('connect', async (req, khach, head) => { // HTTPS: tunnel, Chrome tự kiểm chứng chỉ đầu-cuối
    thongKe.nhan++;
    const d = phanTichDich(req.url);
    const dong = (ma) => { khach.end(`HTTP/1.1 ${ma}\r\nConnection: close\r\n\r\n`); };
    if (!d) return dong('400 Bad Request');
    const kq = await kiem(d.host, d.cong);
    if (!kq.ok) { chan(`${d.host}:${d.cong}`, kq.ly_do); return dong('403 Forbidden'); }
    const ra = net.connect({ host: kq.dia_chi[0].address, family: kq.dia_chi[0].family, port: Number(d.cong) });
    ra.setTimeout(nhanDong, () => ra.destroy());
    khach.setTimeout(nhanDong, () => khach.destroy());
    ra.once('connect', () => { khach.write('HTTP/1.1 200 Connection Established\r\n\r\n'); if (head?.length) ra.write(head); ra.pipe(khach); khach.pipe(ra); });
    ra.on('error', () => { if (!khach.writable || khach.bytesWritten === 0) dong('502 Bad Gateway'); else khach.destroy(); });
    khach.on('error', () => ra.destroy());
    khach.on('close', () => ra.destroy());
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r)); // chỉ nghe loopback
  const port = server.address().port;
  return { port, url: `http://127.0.0.1:${port}`, thongKe, dong: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); }) };
}
