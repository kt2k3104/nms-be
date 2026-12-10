# Hướng dẫn nâng cấp v0.1 → v0.2 (WSL Ubuntu)

## A. Bảo toàn phiên bản cũ

Tại repo Backend, commit các thay đổi cần giữ, kiểm tra `git status`, sau đó `git switch -c feat/backend-management`. Giải nén ZIP vào thư mục tạm và copy các file vào repo; không thay `.git`, `.env` hoặc volume PostgreSQL. Source ZIP đặt ở root, không có secret mới. Đừng chạy deploy.sh ở giai đoạn này.

## B. Build và nâng cấp database Local đã có dữ liệu

```bash
yarn install --frozen-lockfile
yarn build
yarn test --runInBand
yarn test:pure
```

Nếu lỗi, giữ nguyên backend cũ đang chạy và xem lỗi trước. Nếu đạt, đảm bảo `.env` local vẫn là database của NMS (không phải database dự án khác).

```bash
docker compose stop backend
# External network dùng chung với collector; chỉ tạo nếu chưa có.
docker network inspect nms-cloud >/dev/null 2>&1 || docker network create nms-cloud
docker compose up -d --wait postgres
# Backup SQL ở ngoài repo để tránh commit dữ liệu người dùng.
docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > ../nms-before-v020.sql
test -s ../nms-before-v020.sql
# Chỉ khi backup thành công:
docker compose exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < sql/upgrade-v0.2.0.sql
```

Nếu câu lệnh migration báo lỗi, **dừng lại**, không xóa volume. Script dùng transaction. Chỉ áp dụng vào DB đã có các bảng v0.1; với DB rỗng, không chạy script này, dùng `DB_SYNC=true` lần đầu.

Mở `.env` (không commit), đặt:

```dotenv
DB_SYNC=false
COLLECTOR_LEGACY_ENABLED=true
```

Giữ nguyên `COLLECTOR_KEY`, `TOKEN_JWT_SECRET_KEY`, thông tin DB, tài khoản admin. Tiếp tục:

```bash
docker compose up -d --build backend
docker compose ps
docker compose logs --tail=80 backend
curl -fsS http://localhost:9000/api/v1/health
```

Health version phải là 0.2.0. Mở dashboard, Collector v0.2.0 vẫn gửi bằng key cũ và hiển thị 3 thiết bị, miễn là chưa được gán vào Collector managed. Lịch sử cũ vẫn ở bảng `metric_samples`.

Có thể xác minh schema bằng `docker compose exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "\\dt"'`. Các bảng mới `collectors`, `alerts`, `alert_rules`. Nếu có database local riêng, chạy smoke test theo README.

## C. Chuyển sang Collector managed (tùy chọn sau khi B chạy thành công)

Collector patch v0.3.0 cung cấp file thay đổi, không ghi đè package-lock.json, compose hiện tại hoặc file cấu hình thật. Copy patch vào repo Collector, đọc `MANAGED.md`. Patch có 2 mode: static như cũ và managed bằng `COLLECTOR_ID`.

### C1. Swagger: đăng ký Collector

1. Vào http://localhost:9000/api/docs → `POST /auth/login` → Try it out → nhập email/password local → Execute. Copy `data.access_token` vào Authorize (Bearer). Không copy mật khẩu/key vào Git.
2. `POST /collectors`, body:

```json
{"id":"collector-01","name":"Local Lab Collector","poll_seconds":15}
```

HTTP 201 trả `key` một lần. Lưu key local để dùng ở C3. `GET /collectors` không trả key hoặc hash. Nếu mất key, `POST /collectors/collector-01/rotate-key` tạo key mới và vô hiệu key cũ.

### C2. Gán 3 thiết bị cũ

Dừng collector tĩnh trước khi gán để không liên tục gửi request bị từ chối:

```bash
# Trong repo Collector, dùng cùng compose files với lúc chạy Linux lab.
docker compose --env-file .env.local -f compose.yaml -f compose.linux.yaml stop collector
```

Dùng `PATCH /devices/{id}` với ID hiện có để giữ toàn bộ lịch sử (không POST tạo trùng ID). Kiểm tra `GET /devices` trước. Ví dụ:

- `router-01`: `{"collector_id":"collector-01","profile":"cisco-ios","credential_ref":"lab-public"}`
- `router-02`: tương tự.
- `linux-01`: `{"collector_id":"collector-01","profile":"linux","credential_ref":"lab-public"}`

Giữ nguyên host, source và tên nếu đã đúng. Nếu chưa có một device, dùng `POST /devices` với đầy đủ `id,collector_id,name,host,source,profile`.

Sau khi phân công, Collector v0.2.0 dùng key chung không thể gửi metric cho 3 device này nữa. `config_version` sẽ tăng; status UNKNOWN cho tới mẫu đầu tiên đúng version. Dữ liệu lịch sử không xóa.

### C3. Chạy patch managed

Tại repo Collector đã copy patch:

```bash
cp .env.local .env.managed.local
cp config/credentials.example.json config/credentials.local.json
chmod 600 .env.managed.local config/credentials.local.json
```

Mở `.env.managed.local`, giữ URL `http://backend:9000/api/v1`, thay `COLLECTOR_KEY` bằng **key riêng** từ POST /collectors và thêm `COLLECTOR_ID=collector-01`. Không dùng key chung của backend cho managed. File credential JSON chỉ dành cho lab, map `lab-public` → `public`; với thiết bị thật, tạo tham chiếu khác và secret tương ứng trên Collector.

```bash
npm test
docker compose --env-file .env.managed.local -f compose.yaml -f compose.linux.yaml -f compose.managed.yaml up -d --build collector linux1 router1 router2
docker compose --env-file .env.managed.local -f compose.yaml -f compose.linux.yaml -f compose.managed.yaml logs -f collector
```

Log mong muốn: `Configuration synchronized: 3 devices`, `uploaded`. `GET /collectors/collector-01` cho ONLINE và version 0.3.0, `GET /devices` có 3 thiết bị cập nhật. Không cần mở port Collector.

### C4. Thực nghiệm nghiệp vụ

- PATCH router-02 `{"enabled":false}`. Collector bỏ khỏi danh sách ở lần sync tiếp theo; Backend từ chối mẫu cũ. `GET /devices/router-02` có DISABLED. PATCH `{"enabled":true}` để tiếp tục. Không restart collector.
- `POST /collectors` không dùng để thêm thiết bị; dùng `POST /devices`. Thử thêm một thiết bị mới có IP của một agent thực sự tồn tại trong lab, ID mới. Tạm ngừng/Archive thiết bị qua DELETE. Restore trả trạng thái paused; PATCH enable sau khi rà soát cấu hình.
- Dừng router1 (cùng compose files, chỉ stop router1), xem `/alerts?device_id=router-01`, sau đó start router1 để kiểm chứng recovery. Nếu dừng collector, thiết bị UNKNOWN sau ngưỡng stale, không kết luận router hỏng. `STALE_DATA` không tạo incident riêng.
- Mở `/devices/router-01/analytics?bucket=5m` bằng JWT; `summary` và `series` phản ánh mẫu lịch sử trong 1h gần nhất. CPU/RAM simulator không đại diện tải thực. Linux Agent có thể phản ánh host.

### C5. Legacy và rollback

Nếu chỉ cần kiểm thử Backend, đừng gán thiết bị ở C2, giữ Collector v0.2.0 như cũ. Sau khi tất cả thiết bị đã managed, có thể tắt `COLLECTOR_LEGACY_ENABLED=false` và recreate backend; nếu dùng Compose trên Cloud, phải thêm env mapping tương ứng. Key legacy vẫn cần khai báo vì startup kiểm tra như phiên bản cũ.

Rollback ứng dụng không rollback schema. Backup SQL giữ riêng. Không chạy lại backend v0.1 khi thiết bị đã managed mà Collector v0.3 đang gửi (DTO cũ không chấp nhận revision). Việc trở về static mode sau khi adopt cần kế hoạch admin/DB và dừng ghi trước, không chỉ đổi key. An toàn nhất là dùng database test riêng hoặc restore backup khi đã xác nhận có thể bỏ dữ liệu sinh ra sau backup. Không dùng `docker compose down -v`.

## D. Production (chỉ sau khi local đạt)

Không copy `compose.yaml` local lên Droplet. Dùng file cloud hiện tại với Caddy và volume hiện hữu. Backend tự động update từ Docker Hub, nên cần **dừng timer** trước khi push image có schema mới:

1. SSH vào Droplet, `systemctl stop nms-update.timer`, xác nhận updater không đang chạy (`systemctl is-active nms-update.service`). Nếu active, chờ lần chạy hiện tại kết thúc trước khi tiếp tục.
2. Sao chép `sql/upgrade-v0.2.0.sql` từ laptop lên `/opt/network-monitoring-system/` bằng scp. Trên Droplet tại thư mục đó: stop backend, backup DB như phần B, áp dụng SQL với `ON_ERROR_STOP=1`, đặt `DB_SYNC=false` trong `.env`. Nếu migration lỗi, không deploy; dữ liệu backup cần bảo toàn.
3. Sau khi local tests thành công, commit source và chạy `./deploy.sh` trên WSL. Trên Droplet: `docker compose pull backend && docker compose up -d --no-deps --wait --wait-timeout 90 backend`. Xác minh HTTPS health v0.2.0 và dashboard. `systemctl start nms-update.timer` khi hệ thống ổn định. Không restart PostgreSQL/Caddy vô cớ.
4. Chỉ khi cần dùng managed collector Cloud mới tạo Collector riêng trên Cloud và gán device ở DB Cloud. Key và cấu hình local không tự đồng bộ Cloud. Giữ `.env.managed.local` và `.env.managed.production` riêng, không commit. `CORS_ORIGIN` Cloud giữ `http://localhost:3000,https://network-monitoring-n28.vercel.app` nếu đây là domain hiện dùng.

**Cảnh báo:** backend v0.2 chưa được chạy PostgreSQL/Compose tại môi trường tạo ZIP; hãy hoàn tất B và kiểm tra smoke trước D. Khi schema thay đổi trong tương lai, phải có migration mới, không chỉ push image.
