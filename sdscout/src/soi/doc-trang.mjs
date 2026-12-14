// robots.txt cho từng trang web của doanh nghiệp (R34).
import { kiemTraUrlCongCong } from '../chung/mang-an-toan.mjs';
import { robotsChoPhep } from '../tim/lien-he-web.mjs';
import { layHttp } from '../chung/mang-ghim.mjs';

// robots.txt (User-agent: *): không đọc được -> cho phép. Chỉ gọi cho trang NGOÀI trang chủ (R34). kiem tiêm được để test.
// F-6: robots.txt lấy bằng layHttp (địa chỉ kiểm lúc nối, không theo 3xx). lookup/laIp tiêm được để test.
export async function robotsCho(url, { kiem = (u) => kiemTraUrlCongCong(u), timeoutMs = 15000, boNho = new Map(), lookup, laIp, congChoPhep } = {}) {
  try {
    const u = new URL(url);
    let chu = boNho.get(u.origin);
    if (chu === undefined) {
      chu = '';
      if ((await kiem(`${u.origin}/robots.txt`)).ok) {
        const r = await layHttp(`${u.origin}/robots.txt`, { timeoutMs, toiDaByte: 100_000, lookup, ...(laIp ? { laIp } : {}), ...(congChoPhep !== undefined ? { congChoPhep } : {}) });
        chu = r.status >= 200 && r.status < 300 ? r.body.toString('utf8') : '';
      }
      boNho.set(u.origin, chu);
    }
    return robotsChoPhep(chu, u.pathname);
  } catch { return true; }
}
