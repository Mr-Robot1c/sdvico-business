// Giờ Việt Nam (Asia/Ho_Chi_Minh). Mọi so sánh ngày/giờ nghiệp vụ đi qua đây.
const MUI_GIO = 'Asia/Ho_Chi_Minh';

function phan(date, opts) {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: MUI_GIO, hourCycle: 'h23', ...opts });
  return Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
}

// 'YYYY-MM-DD' theo giờ VN
export function ngayVn(date = new Date()) {
  const p = phan(date, { year: 'numeric', month: '2-digit', day: '2-digit' });
  return `${p.year}-${p.month}-${p.day}`;
}

// Số phút từ 00:00 theo giờ VN
export function phutTrongNgayVn(date = new Date()) {
  const p = phan(date, { hour: '2-digit', minute: '2-digit' });
  return Number(p.hour) * 60 + Number(p.minute);
}

function phutTuChuoi(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) throw new Error(`Giờ không đúng dạng HH:MM: ${hhmm}`);
  return Number(m[1]) * 60 + Number(m[2]);
}

// Trong khung [tu, den) theo giờ VN
export function trongKhungGio(khung, date = new Date()) {
  const bay = phutTrongNgayVn(date);
  return bay >= phutTuChuoi(khung.tu) && bay < phutTuChuoi(khung.den);
}

export function dinhDangVn(date = new Date()) {
  const p = phan(date, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}
