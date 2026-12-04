# Bàn điều khiển MCU (kiểu Polycom RMX Manager)

Console vận hành hội nghị truyền hình cho Vinteo (Pexip sẽ thêm sau, cùng giao diện).
Backend Node.js điều khiển MCU qua API; giao diện React đẩy cập nhật trực tiếp qua Server‑Sent Events.

```text
vinteo-rest-web/
  shared/                 Single Source of Truth TypeScript contracts (rbac, mosaics, vinteo, constants)
  server/                 Node.js ESM TypeScript Backend (Clean Architecture, zero runtime deps; optional mysql2)
    src/domain/           Domain errors & core primitives
    src/application/      Auth/RBAC service, Audit service, Meeting Scheduler
    src/mcu/              Vendor-neutral McuAdapter + VinteoClient/VinteoAdapter/webhookHandler
    src/services/         McuHub (polling + SSE diff push) & LDAP org-tree groups
    src/http/             Router, SSE hub, static server & 7 REST route modules
    src/infra/            Atomic jsonStore, userStore (async scrypt), NDJSON auditLogger
    src/store/            fileStore & mysqlStore (groups + audit)
    sql/schema.sql        MySQL schema (conf_groups, group_members, audit_log)
    scripts/              hash-password.js, check-vinteo.js, demo.js
    test/                 Integration tests + Vinteo 2.42 HTTP simulator
  web/                    React 19 + Vite 5 + TypeScript (Feature-Sliced Design v2.1)
    src/pages/            ops-cockpit, admin-console, portal
    src/features/         10 isolated feature slices (auth, cluster, directory, groups, monitor, operations, participants, stage, workspace, admin)
    src/context/          Split React contexts + 60ms coalesced useSyncExternalStore room store
    src/styles/           3-layer CSS design tokens (Light Precision & Dark Studio)
```

## Chạy nhanh

Cần Node.js 18.17 trở lên.

```bash
# Cài đặt dependencies & build cả backend + frontend
npm install
npm --prefix server install
npm --prefix web install
npm run build

# Cấu hình server
cd server
cp config.example.json config.json      # điền MCU, mật khẩu, tài khoản vận hành, webhookToken
npm run hash-password -- "matkhau"      # tạo chuỗi mật khẩu scrypt cho auth.users
npm start                               # http://localhost:8080
```

Chạy chế độ phát triển (server + web đồng thời):

```bash
npm run dev                             # web :5173 (proxy /api -> :8080)
```

Kiểm tra typecheck, lint và integration tests:

```bash
npm run typecheck
npm run lint
npm --prefix server test
```

Mật khẩu MCU có thể đặt qua biến môi trường thay vì ghi trong file: `VINTEO_HN1_PASSWORD=...` (theo `id` của MCU).

Không có MCU trong tay vẫn chạy thử được sau khi `npm --prefix server run build`: `node server/scripts/demo.js` rồi mở http://localhost:8080.

## Kiểm tra với server Vinteo thật

```bash
cd server
npm run check-vinteo                    # chỉ đọc
npm run check-vinteo -- --write 1001    # thử ghi trên hội nghị thử nghiệm, trả lại như cũ
```

Lệnh `--write` bật hội nghị (nếu đang tắt), đổi layout rồi trả lại, gửi một thông báo lên màn hình, tắt lại hội nghị.
Chỉ chạy trên hội nghị thử nghiệm: người đang họp sẽ thấy layout thay đổi.

## Đã xác nhận trên Vinteo 2.42.11 (192.168.100.26, ngày 29/10/2026)

- Đăng nhập API: `POST /api/v1/auth/jwt` → `token`, `refreshToken`.
- Layout luôn có **150 vị trí**, ô tự động là `"auto"`; `positionsCanBecomeLecturer` là 150 cờ 0/1; có thêm `nowOnScreen`.
- Danh sách hội nghị có `participants: {total, online}`.
- 38 mã mosaic; hình học từng ô đo từ ảnh `/assets/img/mosaic3/{mã}.png` của server, kể cả số thứ tự ô
  (ví dụ mã 27 = 1+11, mã 15/22/23 có ô 1 phủ nền cả khung, mã 40 có ô 26 nằm đè lên ô 2).
- Tài khoản có trường `VoIPSecret`: backend loại bỏ trước khi gửi lên trình duyệt.
- API v2 trả JSON trần (không có `status/data`); webhook có 23 loại sự kiện.

## Còn phải thử trên server thật

1. **Dữ liệu thành viên khi đang họp.** Lúc kiểm tra không có hội nghị nào đang chạy. Chạy `check-vinteo` khi có đầu cầu kết nối
   để xem trường nào cho biết ai đang trình chiếu và tỉ lệ mất gói, rồi thêm cột tương ứng.
2. **Lệnh ghi** (bật/tắt hội nghị, đặt ô, gọi, chuyển người): đã chạy trên mô phỏng, chưa chạy trên server thật.
3. **Khung giám sát.** Nhúng web client Vinteo (`/client?...&call=true`). Trình duyệt cần tin chứng chỉ HTTPS của MCU,
   và MCU có thể chặn nhúng; khi đó dùng nút "Cửa sổ riêng". Hội nghị nên đặt "Chế độ kết nối WebRTC" là *theo thiết bị client*
   để đầu cầu giám sát (mic, camera tắt) vào với vai trò khán giả.
4. **Cây nhóm theo đơn vị.** Lấy OU từ trường `ldapInfo` của tài khoản LDAP. Server hiện chỉ có tài khoản nội bộ nên cây sẽ trống
   cho tới khi đồng bộ LDAP; vẫn tạo nhóm tay và kéo thả được.
5. **Webhook.** Tạo subscriber trên Vinteo trỏ về `http://<máy console>:8080/hooks/<id MCU>` với token = `webhookToken`.
   Không có webhook thì console vẫn chạy nhờ thăm dò định kỳ (3 giây cho hội nghị đang mở).

## Lưu trữ

- `"store": {"type": "file"}`: lưu nhóm và nhật ký vào `data/console.json` (một máy chủ console).
- `"store": {"type": "mysql", "host": ..., "user": ..., "password": ..., "database": "mcu_console"}`:
  chạy `sql/schema.sql`, rồi `npm install mysql2` trong `server/`. Phần MySQL chưa được chạy thử trong môi trường build.

## API chính

| Việc | Lệnh |
|---|---|
| Danh sách MCU, hội nghị | `GET /api/mcus`, `GET /api/mcus/:mcu/conferences` |
| Chi tiết hội nghị (thành viên + layout) | `GET /api/mcus/:mcu/conferences/:conf` |
| Bật/tắt, ghi hình | `POST …/start`, `…/stop`, `…/recording {on}` |
| Thao tác thành viên | `POST …/participants/action {action, ids, on}`: mic, camera, audioOut, videoOut, disconnect, call, remove, lecturer, giveFloor, stopPresentation |
| Mời, gọi ngoài, chuyển | `POST …/invite {numbers}`, `…/dial {address, protocol}`, `…/move {from, ids}` |
| Layout | `PUT …/mosaic {mosaic}`, `POST …/layout/place {cell, source}`, `…/layout/swap {a,b}`, `…/layout/clear {cell}` |
| Giám sát | `GET …/monitor` → URL web client |
| Danh bạ | `GET /api/mcus/:mcu/directory` |
| Nhóm hội nghị | `GET/POST /api/groups`, `PATCH/DELETE /api/groups/:id`, `POST /api/groups/:id/members`, `POST /api/groups/sync-org`, `POST /api/groups/:id/invite` |
| Nhật ký thao tác | `GET /api/audit` |
| Cập nhật trực tiếp | `GET /api/events?watch=<mcu>:<conf>` (SSE) |
| Webhook từ MCU | `POST /hooks/:mcu` (Bearer = webhookToken) |
