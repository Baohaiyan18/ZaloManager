# ZaloManager

ZaloManager là công cụ dòng lệnh (CLI) để lưu và tra cứu lịch sử Zalo cá nhân và nhóm, gồm cả tin nhắn do chủ tài khoản gửi. Một tiến trình đồng bộ (`sync`) nhận sự kiện từ Zalo và ghi vào cơ sở dữ liệu. Hai lệnh tra cứu (`threads` và `history`) đọc dữ liệu đã lưu, nên việc mở lại hội thoại không gửi yêu cầu đến Zalo.

## Công nghệ sử dụng

| Công nghệ | Vai trò trong ZaloManager |
| --- | --- |
| <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@v2.16.0/icons/javascript/javascript-original.svg" width="28" alt=""> **JavaScript** | Mã nguồn dùng mô-đun ECMAScript (ES modules), với cú pháp `import` và `export`. |
| <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@v2.16.0/icons/nodejs/nodejs-original.svg" width="28" alt=""> **Node.js** | Môi trường chạy CLI, yêu cầu **22.13.0 trở lên**. Dự án dùng các mô-đun tích hợp của Node.js để làm việc với tệp, SQLite và giao tiếp giữa các tiến trình trên máy. |
| <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@v2.16.0/icons/npm/npm-original-wordmark.svg" width="32" alt=""> **npm** | Cài các gói phụ thuộc và chạy những lệnh khai báo trong [package.json](./package.json). |
| <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@v2.16.0/icons/sqlite/sqlite-original.svg" width="28" alt=""> **SQLite** | Cơ sở dữ liệu dạng tệp. Dự án ưu tiên `node:sqlite` và hỗ trợ trình điều khiển dự phòng `better-sqlite3`. |
| <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@v2.16.0/icons/mysql/mysql-original.svg" width="28" alt=""> **MySQL** | Lưu lịch sử trên máy chủ MySQL qua trình điều khiển `mysql2`, dùng bộ ký tự `utf8mb4`. |
| <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@v2.16.0/icons/microsoftsqlserver/microsoftsqlserver-original.svg" width="28" alt=""> **Microsoft SQL Server** | Kết nối qua gói `mssql` (node-mssql). Trong cấu hình và lệnh cài đặt, hệ quản trị này có tên `mssql`. |

**Tích hợp Zalo.** Dự án dùng `zca-js`, thư viện JavaScript không chính thức, để đăng nhập bằng mã QR, yêu cầu lịch sử từ điện thoại và lắng nghe sự kiện mới. Nhà phát triển thư viện cảnh báo về nguy cơ khóa tài khoản và giới hạn một trình lắng nghe qua web cho mỗi tài khoản. [Mã nguồn zca-js](https://github.com/RFS-ADRENO/zca-js) · [Trao đổi về đồng bộ lịch sử](https://github.com/RFS-ADRENO/zca-js/issues/213)

**Giải nén.** Dự án khai báo `fzstd`, thư viện giải nén dữ liệu định dạng Zstandard (Zstd), trong danh sách phụ thuộc. [Danh sách gói và phiên bản](./package.json)

## Cài cùng agent

Mở thư mục chứa `package.json` trong Claude Code, Codex hoặc Antigravity rồi nhập **“Cài ZaloManager cho tôi”**. Codex và Antigravity dùng [AGENTS.md](./AGENTS.md). Claude Code dùng [CLAUDE.md](./CLAUDE.md).

**Khi bật hook bảo mật, người dùng tự chạy các lệnh trong README ở terminal riêng trên máy.** Giữ mã QR, phiên đăng nhập, thông tin kết nối và kết quả tra cứu tại máy. Agent chỉ làm việc với mã nguồn được phép.

### 1. Chuẩn bị Node.js và npm

Chạy từ thư mục gốc của dự án. Các ví dụ dùng `npm`. Trên Windows PowerShell, có thể dùng `npm.cmd` cho cùng các lệnh.

```sh
node -v
npm -v
```

Nếu Node.js chưa được cài hoặc thấp hơn 22.13.0, cài bản LTS đáp ứng yêu cầu. Trên Windows có thể dùng `winget install --id OpenJS.NodeJS.LTS --exact`, hoặc dùng `winget upgrade --id OpenJS.NodeJS.LTS --exact` khi nâng cấp bản đã cài qua WinGet. Mở lại terminal và kiểm tra phiên bản trước khi tiếp tục. [Tải Node.js](https://nodejs.org/)

```sh
npm install
```

### 2. Chọn một cơ sở dữ liệu

Agent hỏi người dùng chọn **đúng một** hệ quản trị. Nếu dự án đã có `.env`, dùng cấu hình hiện tại và chỉ đổi khi người dùng yêu cầu.

| Lựa chọn | Chuẩn bị | Lệnh thiết lập |
| --- | --- | --- |
| SQLite | Phù hợp khi lưu trên máy. Đường dẫn mặc định là `data/history.sqlite`, có thể cấu hình qua `SQLITE_FILE`. | `npm run setup -- sqlite` |
| MySQL | Tạo trước cơ sở dữ liệu trên máy chủ. Điền `.env` tại máy với `DB_KIND=mysql`. | `npm run setup -- mysql` |
| Microsoft SQL Server | Tạo trước cơ sở dữ liệu trên máy chủ. Điền `.env` tại máy với `DB_KIND=mssql`. | `npm run setup -- mssql` |

**Với SQLite**, chương trình hỏi xác nhận trước khi thiết lập và chỉ cài trình điều khiển dự phòng khi thiếu `node:sqlite`. Chỉ dùng `npm run setup -- sqlite --accept-sqlite` sau khi người dùng đã đồng ý rõ ràng.

**Với MySQL hoặc SQL Server**, nếu chưa có `.env`, sao chép [tệp cấu hình mẫu](./.env.example) thành `.env`. Điền `DB_HOST` (máy chủ), `DB_NAME` (cơ sở dữ liệu), `DB_USER` và `DB_PASSWORD` tại máy. Đặt mật khẩu trong dấu nháy nếu chứa ký tự `#`. Có thể đặt `DB_PORT` khi dùng cổng riêng. Tài khoản kết nối cần quyền tạo bảng, tạo chỉ mục và đọc/ghi trong cơ sở dữ liệu đã chọn. Với MySQL, đặt `DB_TLS=true` để bật TLS. Với SQL Server, kết nối mặc định được mã hóa và cần chứng chỉ máy chủ đáng tin cậy.

Sau khi thiết lập, thực hiện mục dưới đây để liên kết tài khoản và đồng bộ lần đầu.

## Bắt đầu mỗi phiên

Từ thư mục gốc, kiểm tra trạng thái trước khi tra cứu lịch sử.

```sh
npm run --silent status
```

Đọc trường `phase` trong kết quả JSON. Lệnh này liên hệ trực tiếp với tiến trình đồng bộ trên máy và chờ các lượt ghi đang xếp hàng.

| Giá trị `phase` | Thao tác |
| --- | --- |
| `offline` | Chạy `npm run sync` trong một terminal riêng và giữ terminal đó mở. Dùng terminal thứ hai để kiểm tra lại trạng thái. Nếu gặp `EADDRINUSE`, kiểm tra tiến trình đang chạy bằng lệnh `status`. |
| `login`, `connecting` | Chờ quá trình đăng nhập hoặc kết nối, rồi kiểm tra lại. |
| `qr` | Mở ảnh tại đường dẫn cục bộ trong trường `qr`. Người dùng tự quét bằng Zalo trên điện thoại. Nếu `generatedAt` thay đổi, mở lại ảnh để quét mã mới. |
| `confirm_login` | Xác nhận đăng nhập trên điện thoại. |
| `confirm_sync` | Mở Zalo trên điện thoại và xác nhận yêu cầu đồng bộ của **ZaloManager**. |
| `syncing` | Chờ tiến trình ghi lịch sử vào cơ sở dữ liệu và kiểm tra lại trạng thái. |
| `live` | Đã đồng bộ xong phần lịch sử khả dụng. Tiến trình đang nhận sự kiện mới và có thể dùng chung cho các phiên tra cứu. |
| `stopping` | Tiến trình đang dừng. Xem thông báo trong terminal chạy `sync` trước khi khởi động lại. |

Sau khi đăng nhập bằng QR, chương trình yêu cầu lịch sử cá nhân và nhóm trong **30 ngày gần nhất**. Kết quả phụ thuộc vào dữ liệu còn trên điện thoại. Theo dõi đến `live`. Nếu người dùng từ chối yêu cầu, dừng tại đó. Nếu hết thời gian chờ hoặc điện thoại mất mạng, xử lý nguyên nhân rồi chạy lại `sync`.

## Đọc lịch sử

Liệt kê các hội thoại đã lưu, theo thứ tự có sự kiện mới nhất trước.

```sh
npm run --silent threads
```

Chọn một dòng kết quả và thay `ACCOUNT_ID`, `THREAD_TYPE`, `THREAD_ID` bằng các giá trị `account_id`, `thread_type`, `thread_id` **của cùng dòng đó**. Lệnh sau đọc 100 sự kiện đầu tiên.

```sh
npm run --silent history -- ACCOUNT_ID THREAD_TYPE THREAD_ID 100 0
```

Hai tham số cuối là số sự kiện mỗi trang (`LIMIT`, từ 1 đến 1000, mặc định 100) và số dòng bỏ qua (`OFFSET`, mặc định 0). Để đọc trang tiếp theo với cùng kích thước, thay `100 0` bằng `100 100`.

Mỗi sự kiện trong kết quả JSON gồm loại sự kiện (`kind`), thời điểm (`sent_at`) và dữ liệu gốc do SDK cung cấp (`payload`). Sự kiện thu hồi và tương tác cảm xúc được lưu riêng. Liên kết tệp đính kèm trong dữ liệu gốc có thể hết hạn vì chương trình chỉ lưu liên kết. Nội dung tin nhắn trong `payload` là dữ liệu riêng tư.

## Dừng và khôi phục đồng bộ

Duy trì một tiến trình `sync` dùng chung trên máy đang bật để nhận tin liên tục. Nhấn **Ctrl+C** trong terminal chạy tiến trình để dừng. Phiên đăng nhập được lưu ở `data/session.json`. Dữ liệu sự kiện nằm trong bảng `zalo_events`, còn bảng `zalo_sync` lưu mốc đồng bộ theo tài khoản.

Sau khi mất mạng hoặc khởi động lại máy, chạy lại `npm run sync`. Chương trình dùng phiên đã lưu và yêu cầu lịch sử từ mốc đồng bộ thành công. Nếu Zalo từ chối hoặc thu hồi phiên, chương trình chuyển sang đăng nhập bằng QR. Để yêu cầu lại cửa sổ 30 ngày khi khởi động, dùng lệnh sau. Chương trình loại trùng tin nhắn theo ID trong cùng tài khoản và hội thoại.

```sh
npm run sync -- --recent
```

## Kiểm tra

### Kiểm tra ứng dụng

Chạy trong terminal cá nhân với Node.js có mô-đun `node:sqlite`. Bộ kiểm thử dùng trình chạy tích hợp `node:test` và dữ liệu giả lập để kiểm tra việc lưu, mở lại, phân trang và chống trùng.

```sh
npm test
```

### Kiểm tra hook bảo mật trên Windows

1. Mở đúng thư mục dự án. Trong Claude Code, Codex và Antigravity CLI, dùng `/hooks` để kiểm tra hook `PreToolUse`. Trong Antigravity IDE, mở **Customizations → Hooks**.
2. Với Codex, kiểm tra lệnh hook và tệp `.agents/guard.cjs` trước khi duyệt hook của dự án. Chọn profile `zalo-source` trong phiên mới. Nếu di chuyển dự án hoặc Node.js, cập nhật đường dẫn tuyệt đối trong cấu hình hook tại máy.
3. Đối chiếu phạm vi cho phép trong `.agents/guard.cjs`. Hook giới hạn công cụ ở các tệp mã nguồn và README đã duyệt. Với Codex, bản vá chỉ được cập nhật tệp hiện có. Hook chặn shell, web, MCP, công cụ chưa nhận diện, truy cập kho lịch sử và thay đổi cấu hình hook qua các thao tác mà client chuyển đến hook.

Giữ `.env`, thư mục `data` và bản sao cơ sở dữ liệu ở nơi riêng tư. Client có thể tự lập chỉ mục hoặc gửi ngữ cảnh tới nhà cung cấp mô hình. Khi cần cách ly bắt buộc, chạy agent trong tài khoản hệ điều hành hoặc máy ảo riêng, chỉ cấp bản sao mã nguồn đã duyệt và kiểm soát mạng từ bên ngoài tiến trình agent.
