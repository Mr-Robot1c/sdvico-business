// Nhịp theo tên miền dùng chung Agent 1 (hàng đợi web) và Agent 2 (R34).
import { tenMien } from './chuan-hoa.mjs';

// ≤ 1 điều hướng đồng thời mỗi tên miền (chạy tuần tự) và cách nhau >= khoảng nhỏ nhất (R34, AC-85). now/ngu tiêm được để test.
export class NhipTenMien {
  constructor({ khoangGiay = [3, 6], now = () => Date.now(), ngu = (ms) => new Promise((r) => setTimeout(r, ms)), rnd = Math.random } = {}) {
    Object.assign(this, { khoangGiay, now, ngu, rnd });
    this.lanCuoi = new Map();
    this.hang = new Map(); // hàng chờ theo tên miền: nhiều luồng soi cùng gọi cho() vẫn lần lượt, không hai luồng cùng thấy 'chưa ai vào' (AC-178)
  }
  async cho(url) {
    const mien = tenMien(url) ?? url;
    const truocHang = this.hang.get(mien) ?? Promise.resolve();
    let xong;
    this.hang.set(mien, new Promise((r) => { xong = r; }));
    await truocHang;
    try { await this.choTuan(mien); } finally { xong(); }
  }
  async choTuan(mien) {
    const [nho, lon] = this.khoangGiay;
    const can = (nho + this.rnd() * (lon - nho)) * 1000;
    const truoc = this.lanCuoi.get(mien);
    if (truoc != null) {
      const doi = truoc + can - this.now();
      if (doi > 0) await this.ngu(doi);
    }
    this.lanCuoi.set(mien, this.now());
  }
}
