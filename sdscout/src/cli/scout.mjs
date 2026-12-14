#!/usr/bin/env node
// CLI `scout` cho chủ và launchd (ADR 0001 mục 6). Chi tiết: src/cli/CLAUDE.md
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { napEnv } from '../chung/env.mjs';

const TRO_GIUP = `scout — SDScout (máy tìm khách làm web: Agent 1 tìm cơ sở, Agent 2 soi + chấm doanh nghiệp)

  scout luot mo --nganh <mã> --khu-vuc <mã> [--muc-tieu-phut N]  mở lượt (ngành phải có phân khúc + nhóm ngành trong config/nganh/; mục tiêu thời gian chỉ để báo cáo)
  scout luot ap-loi-suat <lượt>               áp luật dừng theo lợi suất cho lượt đã quét trước T-010 (ước lượng từ thời điểm tìm thấy)
  scout luot quet-them <lượt> [--tu-khoa X]   mở lại các ô đã bỏ qua vì lợi suất để quét thêm cho chắc
  scout luot dat-lai-o-loi <lượt>             đưa các ô 'loi' của lượt về hàng chờ, đặt lại số lần lỗi (vd lỗi oan do trình duyệt chết)
  scout chay tim [--luot N] [--toi-da-phut N] chạy Agent 1 tiếp lượt Đang chạy: quét Maps, KHÔNG mở web, KHÔNG tự Hoàn tất (mặc định ≤ 12 phút)
  scout chay soi [--luot N] [--toi-da-phut N] [--so-luong N]  chạy Agent 2: gom doanh nghiệp, soi web một lần, bước AI, cổng lọc, chấm 8 tiêu chí; Hoàn tất khi đầy đủ
  scout tiep <lượt>                           chạy tiếp lượt Bị chặn (sau ≥ 24 giờ) / Vượt trần
  scout xem <lượt> [--csv] [--day-du]         bảng xếp hạng (mặc định bản rút gọn: không liên hệ, không W9; --day-du ghi file quyền 600, không in)
  scout xem <lượt> --phieu <mã doanh nghiệp>  phiếu một doanh nghiệp: 8 tiêu chí, lý do điểm 0, đếm kết luận theo mức chứng cứ
  scout xac-nhan <lượt> <mã doanh nghiệp> [--bac --ghi-chu "…"]  xác nhận hoặc bác hồ sơ hạng A đang chờ xem lại
  scout bao-cao <lượt> [--day-du] [--ra <file>]  một file HTML tự chứa (không tải gì từ mạng, quyền 600) trong SCOUT_DATA_DIR/xuat; mặc định bản rút gọn
  scout day-trang --mau [--thu] | --go-mau    ghi / gỡ lượt MẪU (dữ liệu giả) ở kho của trang theo dõi (F-003); --thu chỉ kiểm lô, không nối kho
  scout day-trang --go-luot <mã> --xac-nhan   gỡ hẳn một lượt thật khỏi trang
  scout day-trang <lượt> [--day-du] [--thu]   đẩy lượt thật từ DB scout lên trang (mặc định rút gọn; --day-du cần config trang_theo_doi.day_lien_he; cần trang_theo_doi.bat)
  scout day-trang --thu-hoi [--thu]           thu hồi toàn cục lên trang (doanh nghiệp L4, liên hệ đã xoá)
  scout thuong-hieu go-logo <mã doanh nghiệp> gỡ bản sao logo của một doanh nghiệp ở Mac mini (QD-041); lần đẩy sau gỡ ở trang
  scout dung-khan bat|tat|xem                 công tắc dừng khẩn
  scout khoi-phuc <cơ sở>                     đưa cơ sở Đã loại về Đã tìm thấy
  scout xoa-lien-he <SĐT|email|URL>           xử lý yêu cầu xoá: xoá liên hệ cơ sở khớp, lưu dấu băm, đặt cờ không liên hệ
  scout xoa-lien-he --co-so <mã cơ sở>        xoá liên hệ + hồ sơ soi của doanh nghiệp chứa cơ sở theo mã (khi người nhận không đưa được SĐT/email)
  scout xoa-lien-he --hoan-tat <mã yêu cầu>   hoàn tất yêu cầu xoá còn dở (vd sao lưu lỗi lúc xoá); thêm --nhan-luc <ISO> nếu nhận yêu cầu từ trước
  scout go-lien-he-sai-nguon <tên miền> [--xac-nhan]  gỡ liên hệ trích từ tên miền khác tên miền web đã khai (R21); mặc định chỉ đếm; từ chối Maps/mạng xã hội/web cơ sở
  scout don [--thu]                           dọn theo hạn lưu (liên hệ cá nhân 6 tháng, ảnh + nhật ký 90 ngày); --thu chỉ đếm
  scout db up                                 tạo file env (nếu thiếu) + bật Postgres Docker riêng
  scout db migrate [--lui N --xac-nhan <tên DB>] áp / lùi migration (lùi = XOÁ DỮ LIỆU, phải gõ lại tên DB)
  scout db sao-luu                            sao lưu DB ra file quyền 600, giữ số bản gần nhất theo config (launchd gọi hằng ngày)
`;

// Cờ dạng --ten giá_trị | --ten (true). Còn lại là tham số vị trí.
export function phanTichDoiSo(argv) {
  const co = {};
  const vitri = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const ten = a.slice(2);
      const tiep = argv[i + 1];
      if (tiep !== undefined && !tiep.startsWith('--')) { co[ten.replace(/-/g, '_')] = tiep; i++; } else co[ten.replace(/-/g, '_')] = true;
    } else vitri.push(a);
  }
  return { co, vitri };
}

async function main() {
  const [lenh, ...phan] = process.argv.slice(2);
  if (!lenh || lenh === '--help' || lenh === 'help') { console.log(TRO_GIUP); return; }
  const tham = phanTichDoiSo(phan);
  napEnv({ admin: lenh === 'db', trang: ['day-trang', 'xoa-lien-he', 'don'].includes(lenh) });
  switch (lenh) {
    case 'db': return (await import('./lenh-db.mjs')).lenhDb(tham);
    case 'luot': return (await import('./lenh-luot.mjs')).lenhLuot(tham);
    case 'chay': return (await import('./lenh-chay.mjs')).lenhChay(tham);
    case 'tiep': return (await import('./lenh-chay.mjs')).lenhTiep(tham);
    case 'khoi-phuc': return (await import('./lenh-co-so.mjs')).lenhKhoiPhuc(tham);
    case 'xoa-lien-he': return (await import('./lenh-co-so.mjs')).lenhXoaLienHe(tham);
    case 'go-lien-he-sai-nguon': return (await import('./lenh-co-so.mjs')).lenhGoLienHeSaiNguon(tham);
    case 'don': return (await import('./lenh-co-so.mjs')).lenhDon(tham);
    case 'bao-cao': return (await import('./lenh-bao-cao.mjs')).lenhBaoCao(tham);
    case 'xem': return (await import('./lenh-xem.mjs')).lenhXem(tham);
    case 'xac-nhan': return (await import('./lenh-xem.mjs')).lenhXacNhan(tham);
    case 'day-trang': return (await import('./lenh-day-trang.mjs')).lenhDayTrang(tham);
    case 'thuong-hieu': return (await import('./lenh-thuong-hieu.mjs')).lenhThuongHieu(tham);
    case 'dung-khan': return (await import('./lenh-dung-khan.mjs')).lenhDungKhan(tham);
    default: console.error(`Lệnh lạ: ${lenh}\n`); console.log(TRO_GIUP); process.exitCode = 2;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(`LỖI: ${e.message}`); process.exitCode = 1; });
}
