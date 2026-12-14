// Bộ phân tích HTML tối giản (không dependency) để bộ đọc Maps chạy y hệt trên HTML fixture lẫn trang thật.
// Không phải trình duyệt: không chạy CSS/JS. Đủ cho việc đọc thuộc tính + chữ.
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const THO = new Set(['script', 'style']);
const THE = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<![^>]*>|<\/([a-zA-Z][^\s>]*)\s*>|<([a-zA-Z][^\s/>]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
const THUOC_TINH = /([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
const THUC_THE = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function giaiMaThucThe(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, t) => {
    if (t[0] === '#') {
      const cp = t[1].toLowerCase() === 'x' ? parseInt(t.slice(2), 16) : parseInt(t.slice(1), 10);
      return Number.isFinite(cp) && cp > 0 && cp < 0x110000 ? String.fromCodePoint(cp) : m;
    }
    return THUC_THE[t.toLowerCase()] ?? m;
  });
}

function thuocTinh(chuoi) {
  const kq = {};
  for (const m of chuoi.matchAll(THUOC_TINH)) kq[m[1].toLowerCase()] = giaiMaThucThe(m[2] ?? m[3] ?? m[4] ?? '');
  return kq;
}

export function phanTichHtml(html) {
  const goc = { the: '#root', tt: {}, con: [] };
  const nganXep = [goc];
  let vt = 0;
  const themChu = (chu) => {
    if (chu) nganXep[nganXep.length - 1].con.push({ the: '#text', text: giaiMaThucThe(chu) });
  };
  THE.lastIndex = 0;
  let m;
  while ((m = THE.exec(html))) {
    themChu(html.slice(vt, m.index));
    vt = THE.lastIndex;
    if (m[1]) { // thẻ đóng: đóng tới thẻ mở gần nhất cùng tên (nếu có)
      const ten = m[1].toLowerCase();
      for (let i = nganXep.length - 1; i > 0; i--) {
        if (nganXep[i].the === ten) { nganXep.length = i; break; }
      }
    } else if (m[2]) {
      const ten = m[2].toLowerCase();
      const nut = { the: ten, tt: thuocTinh(m[3]), con: [] };
      nganXep[nganXep.length - 1].con.push(nut);
      if (THO.has(ten)) {
        const dong = new RegExp(`</${ten}\\s*>`, 'gi');
        dong.lastIndex = vt;
        const d = dong.exec(html);
        vt = d ? d.index + d[0].length : html.length;
        THE.lastIndex = vt;
      } else if (!VOID.has(ten) && !/\/\s*$/.test(m[3])) {
        nganXep.push(nut);
      }
    }
  }
  themChu(html.slice(vt));
  return goc;
}

export function* duyet(nut) {
  const nganXep = [nut];
  while (nganXep.length) {
    const n = nganXep.pop();
    yield n;
    for (let i = n.con?.length - 1; i >= 0; i--) nganXep.push(n.con[i]);
  }
}

export function timTatCa(nut, dieuKien) {
  const kq = [];
  for (const n of duyet(nut)) if (n.the !== '#text' && dieuKien(n)) kq.push(n);
  return kq;
}

export function tim(nut, dieuKien) {
  for (const n of duyet(nut)) if (n.the !== '#text' && dieuKien(n)) return n;
  return null;
}

export function coLop(nut, lop) {
  return typeof nut.tt?.class === 'string' && nut.tt.class.split(/\s+/).includes(lop);
}

// Toàn bộ chữ dưới nút, chuẩn hoá khoảng trắng (nbsp, ký tự điều khiển, ký tự riêng của icon Google).
export function vanBan(nut) {
  const phan = [];
  for (const n of duyet(nut)) if (n.the === '#text') phan.push(n.text);
  return phan.join(' ').replace(/[ ​-‏-]/g, ' ').replace(/\s+/g, ' ').trim();
}
