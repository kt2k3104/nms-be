# Network Monitoring System — Backend v0.2.0

Bản nâng cấp trên source Git commit `5098aaeff16a545ebf6e88155b194bf5982bf52c` của Backend hiện tại. NestJS 10, Node.js 22, TypeORM, PostgreSQL 16, Yarn Classic. **Không thay đổi dependencies, yarn.lock, Dockerfile, deploy.sh, auth JWT hoặc CORS hiện có.**

## Tính năng

- Collector management: đăng ký, danh sách, trạng thái kết nối, heartbeat, key riêng (SHA-256 hash của key ngẫu nhiên 256-bit), rotate key, bật/tắt, polling interval.
- Device management: CRUD, assignment tới Collector, source/profile/SNMP port/credential reference, pause, archive/restore, giữ lịch sử cũ. Tối đa 100 thiết bị đang bật cho mỗi Collector managed.
- Pull configuration + push metrics. Collector tự kết nối tới Backend; không mở port cho Collector. Managed API kiểm tra đúng Collector ID/key và assignment, reject revision cũ. Vẫn tương thích với Collector v0.2.0 tĩnh dùng key chung đối với thiết bị chưa được phân công.
- History theo thời gian, thống kê count/min/avg/max và series theo bucket. Dữ liệu thiếu không gán bằng 0. Tỷ lệ khả dụng tính theo mẫu có trạng thái xác định, không phải SLA theo thời gian.
- Alert rules toàn hệ thống (CPU/RAM/latency/loss), lịch sử incident, xác nhận, khôi phục có bằng chứng, xử lý mẫu lặp và mẫu đến trễ. STALE_DATA vẫn là điều kiện suy ra khi truy vấn, chưa phải incident chạy bằng cron.
- Swagger + HTML dashboard cũ giữ tương thích; dashboard chính thức Next.js chưa được thay đổi.

## 1. Đọc trước khi nâng cấp

**Không chạy `./deploy.sh` hoặc push Docker Hub trước khi kiểm thử local và chuẩn bị database Cloud.** Bản mới có thay đổi schema. Hướng dẫn chi tiết: [docs/UPGRADE.md](docs/UPGRADE.md). Mô tả API: [docs/API.md](docs/API.md). Tài liệu MVP cũ: [docs/README-v0.1.md](docs/README-v0.1.md), chỉ để tham khảo lịch sử.

- Giữ `.git`, `.env`, lịch sử Git và dữ liệu PostgreSQL volume.
- Database đã có dữ liệu: backup, chạy `sql/upgrade-v0.2.0.sql`, rồi `DB_SYNC=false`. Script nâng cấp chỉ thêm bảng/cột/chỉ mục và cho phép `last_seen_at` null; không xóa mẫu cũ. Không backfill incident từ dữ liệu cũ.
- Database hoàn toàn mới: `DB_SYNC=true` có thể tạo schema lần đầu. Sau đó đặt false. Không bật synchronize trên database Production có dữ liệu quan trọng.
- Local compose sử dụng external network `nms-cloud` để Collector kết nối `http://backend:9000/api/v1`. Nếu repo local của bạn đã thay đổi network khác, đối chiếu trước khi áp dụng. Không dùng compose local cho Droplet.
- SNMP credential thật nằm ở Collector, không lưu trong Backend. `credential_ref` chỉ là tên tham chiếu (ví dụ `lab-public`).

## 2. Kiểm thử

```bash
yarn install --frozen-lockfile
yarn build
yarn test --runInBand
yarn test:pure
```

Sau khi backend chạy và dùng **database local riêng dùng để test** (tạo collector và thiết bị thử nghiệm, sau đó archive/disable, vẫn giữ lịch sử):

```bash
node --env-file=.env scripts/smoke-test.mjs
```

Smoke test yêu cầu `COLLECTOR_LEGACY_ENABLED=true` và local admin/key hợp lệ. Không chạy trên production. Smoke test xác minh login, isolation, key, config, heartbeat, dedup, alert lifecycle, late sample, analytics, revision, archive và legacy compatibility. Test chưa chạy được trong môi trường tạo ZIP.

## 3. URL local

- Health: http://localhost:9000/api/v1/health — `{"status":"ok","version":"0.2.0"}` (liveness, không phải DB readiness).
- Swagger: http://localhost:9000/api/docs
- Dashboard dự phòng: http://localhost:9000/api/v1/dashboard
- Cloud API hiện tại: https://network-monitoring-system.duckdns.org/api/v1 (chỉ nâng cấp sau khi local đạt).

## 4. Giới hạn đã biết

Collector managed cần patch v0.3 (file ZIP riêng). Collector v0.2.0 không tự lấy config/heartbeat, tiếp tục hoạt động ở legacy mode. Không dùng legacy key cho thiết bị đã phân công. Bản này vẫn giữ SNMPv2c, không hỗ trợ ICMP-only, SNMPv3, thông báo email, cảnh báo stale tự chạy, per-device threshold, hàng đợi bền vững, phân quyền theo tenant hay HA. Các API write chỉ dành cho ADMIN; read dành cho tài khoản đăng nhập. Cần kiểm thử tích hợp thực trước khi dùng với thiết bị doanh nghiệp. Không dùng `public` ngoài mạng lab cô lập.

Kết quả kiểm thử khi tạo ZIP: 8/8 pure rule tests và kiểm tra transpile 37 file TypeScript đạt; không có npm registry, Docker hoặc PostgreSQL server trong môi trường này, do đó chưa xác nhận full type-check, NestJS build, migration trên DB thực hoặc smoke test. Không phải bản release đã được nghiệm thu production.
