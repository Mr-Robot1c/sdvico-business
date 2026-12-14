# SDScout — agent tìm và chấm khách hàng tiềm năng

Bản sạch (chỉ code chạy) của agent scout. Node >= 22, ESM, không build. Phụ thuộc: `pg`, `playwright`.

- **Agent 1** (`scout chay tim`): quét Google Maps theo ngành và khu vực, lưu cơ sở.
- **Agent 2** (`scout chay soi`): gom doanh nghiệp, soi web một lần, chấm 8 tiêu chí, xếp hạng A/B/C.
- Thu thông tin thương hiệu (tên, màu, logo) khi soi web; tải logo mặc định tắt.
- `scout day-trang`: đẩy kết quả lên trang theo dõi (repo riêng `sdscout-trang`); mặc định tắt.

## Chạy
```
npm ci
node src/cli/scout.mjs db up        # tạo file env + Postgres Docker riêng
node src/cli/scout.mjs db migrate
node src/cli/scout.mjs --help
```
Test: `npm test`, `npm run test:integration` (cần `SCOUT_TEST_DATABASE_URL`).

## Cấu trúc
`src/` code · `config/` ngành, khu vực, điểm · `db/migrations/` · `ops/` Docker, launchd (sửa đường dẫn mẫu trước khi dùng) · `tests/` · `web/chung/` phần dùng chung với trang theo dõi.

Tài liệu thiết kế, spec và review bảo mật nằm ở repo làm việc gốc, không kèm theo đây.
