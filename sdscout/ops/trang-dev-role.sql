-- Chỉ cho Postgres dev của trang (ops/docker-compose.trang-dev.yml): mở đăng nhập hai role với mật khẩu DEV công khai.
ALTER ROLE trang_day LOGIN PASSWORD 'dev-trang-day';
ALTER ROLE trang_ung_dung LOGIN PASSWORD 'dev-trang-ung-dung';
