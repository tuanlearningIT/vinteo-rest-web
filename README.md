# Vinteo Operations Console (kiểu Polycom RMX Manager)

Hệ thống bàn điều khiển vận hành hội nghị truyền hình tập trung cho **Vinteo MCU** (kiến trúc adapter tách rời để mở rộng thêm các MCU khác trên cùng giao diện). Backend Node.js/TypeScript điều khiển MCU qua REST API v1/v2 & Webhook; giao diện React 19 cập nhật trạng thái trực tiếp qua **Server-Sent Events (SSE)**.

## Kiến trúc dự án

```text
vinteo-rest-web/
  .env.example              Mẫu biến môi trường (copy sang .env khi cấu hình)
  shared/                   Single Source of Truth TypeScript contracts (rbac, mosaics, vinteo, constants)
  scripts/                  Script tiện ích (dev-all.mjs, start-all.mjs)
  server/                   Backend Node.js ESM + TypeScript + Express (Clean Architecture; optional mysql2)
    config.example.json     Mẫu cấu hình kết nối MCU thật, RBAC, store & polling
    src/domain/             Domain errors & core primitives
    src/application/        Auth/RBAC (Cookie, Basic, X-API-Key scrypt), Audit service, Meeting Scheduler
    src/mcu/                Vendor-neutral McuAdapter + VinteoClient / VinteoAdapter / webhookHandler
    src/services/           McuHub (polling + SSE diff push) & LDAP org-tree groups
    src/http/               Router, SSE hub, static server & 8 REST route modules
    src/infra/              Atomic jsonStore, userStore (async scrypt), NDJSON auditLogger
    src/store/              memory / fileStore / mysqlStore (groups + audit)
    sql/schema.sql          MySQL schema (conf_groups, group_members, audit_log)
    scripts/                hash-password.js, check-vinteo.js, demo.js
    test/                   20 integration & security tests + Vinteo 2.42 HTTP simulator
  web/                      React 19 + Vite 5 + Tailwind CSS + TypeScript (Feature-Sliced Design)
    src/pages/              ops-cockpit (bố cục 3 cột ngang có thanh kéo), admin-console, portal
    src/features/           10 feature slices (auth, cluster, directory, groups, monitor, operations,
                            participants, stage, workspace, admin — gồm cả Recordings & System Status)
    src/context/            Split React contexts + coalesced useSyncExternalStore room store
    src/styles/             3-layer CSS design tokens (Light Precision & Dark Studio)
```

## Chạy nhanh

Yêu cầu **Node.js >= 18.17** (khuyến nghị Node 20/22).

```bash
# Cài đặt toàn bộ dependencies cho workspaces (root + server + web)
npm install

# Build cả backend và frontend, sau đó chạy server tại http://localhost:3000
npm run dev
```

- **Chế độ mô phỏng tự động (Simulator)**: Nếu chưa tạo `server/config.json`, server tự động khởi chạy bộ mô phỏng **Vinteo 2.42** tích hợp (đầy đủ phòng họp, bố cục mosaic, khóa phòng, xin phát biểu, CDR, bản ghi cuộc họp, giám sát trực tiếp) tại `http://localhost:3000`.
- **Chạy production sau khi đã build**:

```bash
npm run build
npm start
```

- **Chạy tách riêng backend watch + Vite frontend dev** (khi phát triển giao diện cục bộ):

```bash
node scripts/dev-all.mjs
```

- **Kiểm tra typecheck, lint và toàn bộ 20 test tích hợp/bảo mật**:

```bash
npm run typecheck
npm run lint
npm test
```

## Cấu hình `.env` và `server/config.json`

### 1. Chạy bằng file `.env`

Sao chép `.env.example` thành `.env` ở thư mục gốc (hoặc `server/.env`). Khi khởi động, `server/src/index.ts` tự động nạp `.env` nếu file tồn tại (biến môi trường đặt sẵn trong shell/container luôn được ưu tiên cao hơn).

| Biến môi trường | Mặc định | Tác dụng |
|---|---|---|
| `PORT` | `3000` (hoặc `port` trong `config.json`) | Cổng lắng nghe HTTP của server (ghi đè `config.json`) |
| `HOST` | `0.0.0.0` (hoặc `host` trong `config.json`) | Địa chỉ bind của server (ghi đè `config.json`) |
| `NODE_ENV` | `development` | Đặt `production` để ẩn thông báo lỗi chi tiết nội bộ |
| `CONSOLE_CONFIG` | `server/config.json` | Đường dẫn tới file cấu hình MCU JSON (cũng có thể truyền qua `argv[2]`) |
| `AUTH_ENABLED` | `false` (chỉ áp dụng khi tự chạy simulator) | Đặt `true` để bật màn hình đăng nhập RBAC ở chế độ mô phỏng |
| `SIMULATOR_ENDPOINTS` | `250` (`0..2000`) | Số điểm cầu giả lập bổ sung trong chế độ mô phỏng (phân bố theo 3 miền & ban chuyên môn) |
| `ADMIN_INITIAL_PASSWORD` | *(trống)* | Mật khẩu khởi tạo cho tài khoản `admin` lần đầu khi chưa có `users.json` |
| `VINTEO_<MCU_ID>_PASSWORD` | *(trống)* | Ghi đè mật khẩu đăng nhập Vinteo MCU theo `id` (viết HOA, ký tự đặc biệt đổi thành `_`, ví dụ `vinteo-hq` → `VINTEO_VINTEO_HQ_PASSWORD`) |
| `VINTEO_<MCU_ID>_APIKEY` | *(trống)* | Ghi đè API Key cho Vinteo MCU tương ứng |
| `VITE_BACKEND_URL` | `http://127.0.0.1:8080` | Địa chỉ backend cho Vite dev proxy (`/api`) khi chạy `web` độc lập |
| `VITE_SOURCEMAP` | `false` | Đặt `true` nếu muốn sinh sourcemap khi build frontend |

### 2. Kết nối server Vinteo thật (`server/config.json`)

```bash
cp server/config.example.json server/config.json
npm --prefix server run hash-password -- "mat-khau-manh"
```

Sau đó điền thông tin MCU (`baseUrl`, `username`, `webhookToken`), dán hash `scrypt` vào `auth.users`, và nên truyền mật khẩu MCU qua biến môi trường `VINTEO_<MCU_ID>_PASSWORD` trong `.env` thay vì lưu plaintext trong `config.json`.

Kiểm tra kết nối tới Vinteo thật:

```bash
npm --prefix server run check-vinteo                      # chỉ đọc
npm --prefix server run check-vinteo -- --write 1001      # thử ghi trên phòng thử nghiệm rồi trả về như cũ
```

> Lưu ý: lệnh `--write` sẽ bật phòng (nếu đang tắt), đổi layout rồi khôi phục lại, gửi tin nhắn thử và tắt phòng — chỉ chạy trên phòng thử nghiệm.

## Bảo mật & Xác thực

- **RBAC 3 cơ chế**: Cookie phiên đăng nhập (`HttpOnly`, `SameSite`), HTTP Basic Auth, và `X-API-Key` (lưu hash `scrypt`, phân quyền theo scope `console`, `audit.view`, `recordings.view`, `admin`).
- **Chống CSRF cho Cookie**: Mọi yêu cầu thay đổi dữ liệu (`POST`/`PUT`/`PATCH`/`DELETE`) xác thực bằng cookie tới `/api/*` đều kiểm tra `Sec-Fetch-Site` / `Origin` / `Referer` cùng nguồn.
- **Kiểm tra dữ liệu đầu vào**: Chặn URL webhook ngoài `http:`/`https:`, kiểm tra magic bytes cho ảnh logo PNG/JPEG/WebP và lọc script/event handler/foreignObject trên SVG.

## Ghi nhận tương thích Vinteo 2.42.11

Đã đối chiếu trên server Vinteo `2.42.11`:
- Đăng nhập JWT qua `POST /api/v1/auth/jwt` → `token`, `refreshToken`.
- Layout gồm **150 vị trí** (`"auto"` cho ô tự động), `positionsCanBecomeLecturer` (150 cờ 0/1), `nowOnScreen`.
- 38 mã mosaic đã khớp hình học & thứ tự ô từ ảnh `/assets/img/mosaic3/{mã}.png`.
- Backend tự loại bỏ `VoIPSecret` của danh bạ trước khi gửi lên trình duyệt.
- API v2 trả JSON trực tiếp; webhook hỗ trợ 23 loại sự kiện (nếu chưa cấu hình webhook tại `POST /hooks/<mcuId>`, hệ thống tự fallback sang polling định kỳ).

Các hạng mục cần đối chiếu thêm khi triển khai có phiên họp thật trên Vinteo:
1. Trường dữ liệu đang trình chiếu & packet loss của thành viên khi có đầu cầu đang gọi thật.
2. Kiểm thử các lệnh ghi (bật/tắt phòng, ghim ô, mời, điều chuyển) trên hội nghị thử nghiệm thật.
3. Cấu hình chứng chỉ HTTPS & chính sách nhúng `/client` cho khung giám sát trực tiếp.
4. Đồng bộ cây nhóm đơn vị từ `ldapInfo` khi MCU có kết nối LDAP.

## Lưu trữ

- `"store": { "type": "memory" }`: lưu trong RAM (mặc định của chế độ mô phỏng).
- `"store": { "type": "file", "file": "./data/console.json" }`: lưu nhóm và nhật ký ra file JSON (phù hợp 1 node console).
- `"store": { "type": "mysql", "host": "...", "user": "...", "password": "...", "database": "mcu_console" }`: nạp `server/sql/schema.sql` và cài `mysql2` trong `server/`.

## API chính

| Nhóm chức năng | Endpoint |
|---|---|
| Sức khỏe & Xác thực | `GET /api/health`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` |
| Danh sách MCU & Trạng thái | `GET /api/mcus`, `GET /api/mcus/:mcu/system/status`, `GET /api/mcus/:mcu/licenses` |
| Hội nghị & Điều khiển phòng | `GET/POST /api/mcus/:mcu/conferences`, `GET /api/mcus/:mcu/conferences/:conf`, `POST …/start`, `…/stop`, `…/lock`, `…/recording` |
| Thành viên & Mời/Điều chuyển | `POST …/participants/action`, `POST …/invite`, `POST …/dial`, `POST …/move` |
| Bố cục (Mosaic & Layout) | `PUT …/mosaic`, `POST …/layout/place`, `POST …/layout/swap`, `POST …/layout/clear` |
| Giám sát, Danh bạ & Nhóm | `GET …/monitor`, `GET /api/mcus/:mcu/directory`, `/api/groups`, `/api/addressbook` |
| Bản ghi, CDR & Nhật ký | `GET/DELETE /api/mcus/:mcu/recordings`, `GET /api/mcus/:mcu/cdr`, `GET /api/audit` |
| Quản trị mở rộng | `/api/webhooks`, `/api/oauth-keys`, `/api/users`, `/api/branding`, `/api/schedule` |
| Realtime & Webhook | `GET /api/events?watch=<mcu>:<conf>` (SSE), `POST /hooks/:mcu` (Bearer = `webhookToken`) |
