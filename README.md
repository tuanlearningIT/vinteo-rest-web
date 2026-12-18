# Vinteo Operations Console

Hệ thống bàn điều khiển vận hành hội nghị truyền hình tập trung cho **Vinteo MCU** (theo phong cách trung tâm điều hành Polycom RMX Manager), hỗ trợ chuẩn **Vinteo REST API v1/v2 (2.42.x)** và Webhook. Kiến trúc adapter tách rời cho phép quản trị nhiều máy chủ MCU song song trên cùng một giao diện thời gian thực (**Server-Sent Events — SSE**).

---

## Tính năng chính

### 1. Bàn điều hành phòng họp trực tiếp (Operations Cockpit)
- **Đa MCU & Đa phòng họp**: Quản lý đồng thời nhiều máy chủ Vinteo MCU, theo dõi tải hệ thống, chi tiết giấy phép (FullHD / HD / SD / WebRTC / Spectator) và danh sách phòng họp có ảo hóa cuộn mượt.
- **Điều khiển phòng họp**: Bật/tắt phòng, khóa phòng & đặt/sinh mã PIN, cho phép cuộc gọi ẩn danh, tắt/mở mic hàng loạt khách (giữ nguyên Chủ tọa & Giảng viên), bật/tắt **Ghi hình (Recording)** ngay trên thanh công cụ với cập nhật trạng thái tức thì.
- **Sân khấu & Bố cục (Mosaic / Stage)**: Hỗ trợ đầy đủ 38 mẫu bố cục Vinteo (tự động & cố định), kéo-thả điểm cầu vào ô sân khấu, hoán đổi giữa 2 ô, bỏ ghim từng ô hoặc toàn bộ, hỗ trợ chế độ cảm ứng (Touch Mode).
- **Quản lý điểm cầu quy mô lớn**: Bảng điểm cầu ảo hóa mượt cho hàng trăm điểm cầu cùng lúc; lọc nhanh (kết nối, sân khấu, đang nói, bật/tắt mic, mạng yếu, đã ngắt), chọn nhiều dòng (`Shift + Click`), thao tác hàng loạt (gọi/ngắt/xóa/mic/camera/loa/nhận hình), điều chuyển phòng, xử lý yêu cầu **Xin phát biểu (Raise Hand)**.
- **Điều khiển nâng cao điểm cầu**: Bố cục cá nhân (Personal Layout), băng thông/độ phân giải TX/RX, âm lượng mic/loa, ẩn/hiện trên bố cục, nhãn tên (Titer), thanh trạng thái, chữ đóng dấu (Watermark), ảnh chụp luồng trực tiếp và kênh âm thanh phiên dịch.
- **Cấu hình phòng tập trung**:
  - **Banner & Chạy chữ**: Gửi/tắt chữ chạy với tùy chọn cỡ chữ, vị trí, tốc độ, số lần lặp, độ mờ và màu sắc (toàn phòng hoặc theo điểm cầu đã chọn).
  - **Media & Kênh âm thanh**: Cấu hình băng thông/độ phân giải/FPS khách, hiển thị biểu tượng ghi hình, quản lý kênh âm thanh phiên dịch.
  - **Ghi hình (Recording)**: Bật/tắt ghi hình, cấu hình độ phân giải, băng thông, chỉ ghi âm thanh (`onlyAudio`), ghi kèm biên bản/giao thức (`recordProtocols`).
  - **Điều phối & Trò chuyện**: Chỉ định điều phối viên phòng họp và trò chuyện nội bộ phòng họp.
- **Giám sát trực tiếp, Danh bạ & Mẫu họp**: Khung giám sát hình ảnh trực tiếp từ `/client`, danh bạ dùng chung phân cấp thư mục, danh bạ thiết bị MCU, cây nhóm tổ chức (đồng bộ từ LDAP/MCU) và khởi chạy nhanh mẫu cuộc họp.

### 2. Lịch họp trực quan (Calendar & Scheduler)
- Giao diện lịch họp đa góc nhìn (**Ngày / Tuần / Tháng / Năm / Lịch trình**), tìm khung giờ trống (Find a Time), đặt lịch lặp lại (Recurrence), đặt lịch phòng họp tạm trên MCU và tự động chạy kịch bản theo lịch.

### 3. Trung tâm Quản trị & Cổng thông tin (Admin Console & Portal)
- **Quản trị MCU Vinteo**: Phòng họp, Tài khoản & Danh bạ MCU, Lịch họp MCU, **Kho bản ghi (Recordings — xem ảnh thu nhỏ, tải về, xóa/xóa hàng loạt, chuyển đổi định dạng theo danh sách hỗ trợ từ MCU, tải biên bản/giao thức)**, Chẩn đoán CDR & gói SIP BYE, Báo cáo CDR, Cổng kết nối (Gateways), Webhooks v2 & tiến trình nền, Trạng thái hệ thống, Bản quyền (Licenses), Cấu hình hệ thống MCU.
- **Quản trị Console**: Người dùng & phân quyền RBAC, OAuth 2.0 / API Keys, Mẫu cuộc họp dùng chung, Nhật ký thao tác (Audit), Nhật ký bảo mật, Nhật ký kỹ thuật API & Webhook, Tùy biến thương hiệu (tên hệ thống, màu chủ đạo, logo, hình nền).
- **Cổng thông tin (Portal)**: Giao diện gọn nhẹ dành riêng cho vai trò **Người xem bản ghi** (`user`) và **Kiểm toán viên** (`auditor`).
- **Trải nghiệm người dùng**: Hỗ trợ song ngữ **Tiếng Việt / Tiếng Anh**, giao diện **Sáng / Tối**, tùy chỉnh tỉ lệ phóng to/thu nhỏ, bố cục kéo đổi kích thước lưu tự động và tương thích nhiều kích cỡ màn hình.

---

## Kiến trúc dự án

```text
vinteo-rest-web/
  .env.example              Mẫu biến môi trường
  package.json              Workspace root (server + web), lint, typecheck, build, test
  shared/                   Single Source of Truth TypeScript contracts (vinteo, rbac, mosaics, constants)
  scripts/                  Script tiện ích (dev-all.mjs, start-all.mjs)
  server/                   Backend Node.js ESM + TypeScript + Express (optional mysql2)
    config.example.json     Mẫu cấu hình kết nối MCU thật, RBAC, store & polling
    src/domain/             Domain errors & kiểu nền tảng
    src/application/        Auth/RBAC (Cookie, Basic, X-API-Key scrypt), AuditService, Scheduler
    src/mcu/                McuAdapter trung lập + VinteoClient / VinteoAdapter / webhookHandler
    src/services/           McuHub (polling + SSE delta push) & đồng bộ cây nhóm LDAP/MCU
    src/http/               Router, SSE hub, static server & các module REST routes
    src/infra/              jsonStore nguyên tử, userStore (scrypt), auditLogger (NDJSON)
    src/store/              memory / fileStore / mysqlStore
    sql/schema.sql          Lược đồ MySQL (conf_groups, group_members, audit_log)
    scripts/                hash-password.js, check-vinteo.js, demo.js
    test/                   28 test tích hợp & bảo mật + bộ mô phỏng Vinteo 2.42.4
  web/                      React 19 + Vite 8 + Tailwind CSS 4 + TanStack Query + Zustand + i18next
    src/pages/              ops-cockpit (3 cột kéo thả), admin-console, portal
    src/features/           auth, cluster, directory, groups, monitor, operations,
                            participants, stage, workspace, calendar, admin
    src/context/            Split React contexts + useSyncExternalStore room store
    src/queries/            React Query hooks & invalidation keys
    src/i18n/               Từ điển đa ngôn ngữ (vi / en)
    src/styles/             Hệ thống design tokens (Light & Dark)
```

---

## Cài đặt & Chạy nhanh

Yêu cầu **Node.js >= 18.17** (khuyến nghị Node 20 hoặc 22).

```bash
# 1. Cài đặt toàn bộ dependencies cho cả workspace (root + server + web)
npm install

# 2. Build cả backend & frontend rồi khởi chạy tại http://localhost:3000
npm run dev
```

- **Chế độ mô phỏng tích hợp (Simulator)**: Khi chưa có file `server/config.json`, hệ thống tự động chạy máy chủ mô phỏng **Vinteo 2.42.4** tích hợp đầy đủ dữ liệu (phòng họp, 258 thiết bị/điểm cầu, bố cục mosaic, xin phát biểu, ghi hình & chuyển đổi định dạng, CDR, lịch họp, giám sát) tại `http://localhost:3000`.
- **Build & chạy Production**:

```bash
npm run build
npm start
```

- **Chạy dev tách riêng backend watch + Vite frontend**:

```bash
node scripts/dev-all.mjs
```

- **Kiểm tra chất lượng mã nguồn & kiểm thử tự động**:

```bash
npm run typecheck                                                           # Kiểm tra TypeScript (server + web)
npm run lint                                                                # Kiểm tra ESLint toàn dự án
npm test                                                                    # Chạy 28 test tích hợp & bảo mật backend
node --experimental-strip-types --test web/src/utils/participantList.test.ts # Chạy 6 unit test logic sân khấu/điểm cầu
```

---

## Cấu hình `.env` & Kết nối Vinteo MCU thật

### 1. Biến môi trường (`.env`)

Sao chép `.env.example` sang `.env` ở thư mục gốc (hoặc `server/.env`). Khi khởi động, backend tự động nạp `.env` nếu tồn tại (biến môi trường đã đặt sẵn trong hệ thống luôn được ưu tiên cao hơn).

| Biến môi trường | Mặc định | Mô tả |
|---|---|---|
| `PORT` | `3000` (hoặc `port` trong `config.json`) | Cổng lắng nghe HTTP của server |
| `HOST` | `0.0.0.0` (hoặc `host` trong `config.json`) | Địa chỉ bind của server |
| `NODE_ENV` | `development` | Đặt `production` để ẩn chi tiết lỗi nội bộ |
| `CONSOLE_CONFIG` | `server/config.json` | Đường dẫn tới file cấu hình JSON (có thể truyền qua `argv[2]`) |
| `AUTH_ENABLED` | `false` *(chỉ áp dụng cho chế độ mô phỏng)* | Đặt `true` để bật đăng nhập RBAC khi chạy simulator |
| `SIMULATOR_ENDPOINTS` | `250` (`0..2000`) | Số điểm cầu giả lập bổ sung trong chế độ mô phỏng |
| `ADMIN_INITIAL_PASSWORD` | *(trống)* | Mật khẩu khởi tạo cho tài khoản `admin` khi chưa có `users.json` |
| `VINTEO_<MCU_ID>_PASSWORD` | *(trống)* | Ghi đè mật khẩu MCU theo `id` (viết HOA, ký tự đặc biệt đổi thành `_`, VD: `vinteo-hq` → `VINTEO_VINTEO_HQ_PASSWORD`) |
| `VINTEO_<MCU_ID>_APIKEY` | *(trống)* | Ghi đè API Key cho MCU tương ứng |
| `VITE_BACKEND_URL` | `http://127.0.0.1:8080` | Địa chỉ backend proxy cho Vite khi chạy `web` độc lập |
| `VITE_SOURCEMAP` | `false` | Đặt `true` để xuất sourcemap khi build frontend |

### 2. Kết nối máy chủ Vinteo thật (`server/config.json`)

```bash
cp server/config.example.json server/config.json
npm --prefix server run hash-password -- "mat-khau-manh"
```

1. Điền thông tin MCU (`baseUrl`, `username`, `webhookToken`, tùy chọn `insecureTLS` nếu dùng chứng chỉ nội bộ) trong `server/config.json`.
2. Dán chuỗi hash `scrypt` vừa tạo vào danh sách `auth.users`.
3. Nên cấu hình mật khẩu MCU bằng biến môi trường `VINTEO_<MCU_ID>_PASSWORD` thay vì lưu plaintext trong `config.json`.

Kiểm tra kết nối trực tiếp tới Vinteo thật trước khi đưa vào vận hành:

```bash
npm --prefix server run check-vinteo                    # Chỉ đọc (an toàn)
npm --prefix server run check-vinteo -- --write 1001    # Thử ghi trên phòng thử nghiệm rồi khôi phục lại
```

> Lưu ý: cờ `--write` sẽ bật phòng thử nghiệm, đổi bố cục, gửi thông báo thử rồi hoàn nguyên — chỉ sử dụng trên phòng thử nghiệm.

---

## Phân quyền RBAC & Bảo mật

### Bảng vai trò (RBAC)

| Vai trò | Nhãn hiển thị | Quyền hạn |
|---|---|---|
| `admin` | Quản trị hệ thống | `console`, `recordings.view`, `recordings.edit`, `recordings.delete`, `audit.view`, `admin` |
| `operator` | Vận hành hội nghị | `console`, `recordings.view`, `recordings.edit`, `audit.view` |
| `auditor` | Kiểm toán viên | `recordings.view`, `audit.view` |
| `user` | Người xem bản ghi | `recordings.view` |

### Cơ chế bảo vệ tích hợp
- **3 phương thức xác thực**: Phiên Cookie (`HttpOnly`, `SameSite`), HTTP Basic Auth và `X-API-Key` (lưu hash `scrypt`, kiểm soát phạm vi quyền theo scope).
- **Chống CSRF cho Cookie**: Mọi yêu cầu ghi (`POST`/`PUT`/`PATCH`/`DELETE`) xác thực qua cookie đều kiểm tra `Sec-Fetch-Site` / `Origin` / `Referer` cùng nguồn.
- **Chống dò mật khẩu & khóa IP**: Giới hạn số lần đăng nhập sai (hỗ trợ cấu hình `trustProxy`).
- **Kiểm soát dữ liệu & bí mật**:
  - Xác thực chặt tham số cấu hình Ghi hình (Recording) và loại bỏ `VoIPSecret` khỏi danh bạ trước khi gửi lên trình duyệt.
  - Chặn URL webhook không hợp lệ/loopback (tùy chọn `allowPrivateWebhooks` cho mạng LAN nội bộ), kiểm tra magic bytes cho tệp ảnh PNG/JPEG/WebP và lọc script/event handler trên SVG.

---

## Lưu trữ dữ liệu

Cấu hình trường `"store"` trong `server/config.json`:

- **RAM (mặc định simulator)**: `"store": { "type": "memory" }`
- **Tệp JSON (phù hợp triển khai 1 node)**: `"store": { "type": "file", "file": "./data/console.json" }`
- **MySQL**: `"store": { "type": "mysql", "host": "...", "user": "...", "password": "...", "database": "mcu_console" }` (khởi tạo bảng bằng `server/sql/schema.sql` và cài gói `mysql2` trong `server/`).

---

## Danh mục API chính

| Nhóm chức năng | Endpoint tiêu biểu |
|---|---|
| Sức khỏe & Xác thực | `GET /api/health`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/password` |
| MCU, Trạng thái & Bản quyền | `GET /api/mcus`, `GET /api/mcus/:mcu/system/status`, `GET /api/mcus/:mcu/licenses`, `GET/PATCH /api/mcus/:mcu/system/settings` |
| Hội nghị & Điều khiển phòng | `GET/POST /api/mcus/:mcu/conferences`, `GET/PATCH/DELETE …/:conf`, `POST …/start`, `…/stop`, `…/lock`, `…/mute-guests`, `PUT …/media-config` |
| Ghi hình (Recording) | `POST …/:conf/recording`, `GET/PATCH …/:conf/recording-config`, `GET/DELETE /api/mcus/:mcu/recordings/:id`, `POST …/recordings/bulk-delete`, `GET/POST …/recordings/:id/conversions`, `DELETE/GET …/recording-conversions/:cid(/download)`, `GET …/recordings/:id/protocols` |
| Điểm cầu & Bố cục | `POST …/participants/action`, `GET/PATCH …/participants/:pid/settings`, `POST …/participants/:pid/layout`, `POST …/invite`, `…/dial`, `…/move`, `PUT …/mosaic`, `POST …/layout/place`, `…/swap`, `…/clear`, `…/clear-all` |
| Giám sát, Danh bạ & Nhóm | `GET/POST …/monitor(/stop)`, `GET /api/mcus/:mcu/directory`, `/api/groups`, `/api/addressbook`, `/api/mcus/:mcu/accounts`, `/api/mcus/:mcu/account-groups` |
| Lịch họp, Mẫu & CDR | `/api/schedule`, `/api/mcus/:mcu/schedules`, `/api/templates`, `GET /api/mcus/:mcu/cdr`, `GET …/cdr/bye-packets/:id`, `GET/POST/DELETE …/cdr/reports` |
| Quản trị & Nhật ký | `/api/mcus/:mcu/gateways`, `/api/mcus/:mcu/webhooks`, `/api/oauth-keys`, `/api/users`, `/api/branding`, `/api/audit`, `/api/security-logs`, `/api/developer-logs` |
| Thời gian thực & Webhook | `GET /api/events?watch=<mcu>:<conf>` (SSE), `POST /hooks/:mcu` (`Authorization: Bearer <webhookToken>`) |

---

## Tương thích Vinteo 2.42.x & Lưu ý triển khai

- Xác thực JWT qua `POST /api/v1/auth/jwt` (tự động làm mới bằng `refreshToken`).
- Bố cục sân khấu hỗ trợ 150 vị trí (`"auto"` cho ô tự động), `positionsCanBecomeLecturer`, `nowOnScreen` và 38 mã mosaic khớp hình học chuẩn Vinteo.
- Tương thích đúng hợp đồng OpenAPI Vinteo 2.42.4 cho Ghi hình (`/api/v1/recording/{conf}`, `/api/v2/recordings/bulkDelete` với khóa `recordings`, `/api/v2/recordings/{id}/conversions` trả về `availableFormats`, `/api/v2/recordingProtocols/{id}/download`).
- Nếu chưa cấu hình Webhook từ Vinteo về `POST /hooks/<mcuId>`, hệ thống tự động đồng bộ trạng thái qua cơ chế polling định kỳ.
- Khi triển khai thực tế: cần đảm bảo chứng chỉ HTTPS hợp lệ và chính sách nhúng `/client` (CSP / `X-Frame-Options`) trên máy chủ Vinteo nếu sử dụng khung **Giám sát trực tiếp**.
