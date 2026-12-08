# ZaloManager

Claude Code, Codex và Antigravity cùng dùng một thư mục dự án và một kho lịch sử. Một tiến trình nhận tin Zalo cá nhân và nhóm, kể cả tin của chính chủ tài khoản. Các agent đọc database khi tra cứu. Việc mở lại một hội thoại đã lưu tạo **0 yêu cầu tới Zalo**.

## Cài cùng agent

Mở thư mục này trong agent rồi nhập **“Cài ZaloManager cho tôi”**. Codex và Antigravity đọc AGENTS.md. Claude Code đọc CLAUDE.md, trong đó có tham chiếu đến cùng hướng dẫn.

1. Kiểm tra `node -v` và `npm -v`. Dùng Node.js 22.13 trở lên có npm. Chạy `npm install` ở thư mục chứa package.json để cài SDK Zalo và driver cho hai loại server SQL.
2. Hỏi **“Bạn muốn dùng SQLite trên máy này, MySQL hay SQL Server?”** Nếu đã có .env, xác nhận dùng cấu hình hiện tại trước khi đổi database.
3. Thực hiện dòng tương ứng trong bảng. Chạy `npm run threads` sau khi setup thành công. Kết quả `[]` là bình thường với database mới.
4. Chạy `npm run sync` trong terminal riêng. Lần đầu tiên người dùng quét mã trong `data/qr.png` bằng điện thoại. Sau khi thấy thông báo đang đồng bộ, gửi một tin nhắn kiểm tra bằng điện thoại rồi dùng lệnh tra cứu bên dưới từ terminal khác.

| Database | Cách thiết lập |
| --- | --- |
| SQLite | Chạy `npm run setup -- sqlite`. Chương trình hỏi trước khi tạo database và chỉ tải driver dự phòng nếu Node thiếu SQLite. Agent đã nhận đồng ý rõ ràng có thể chạy `npm run setup -- sqlite --accept-sqlite`. Dữ liệu mặc định ở `data/history.sqlite`. |
| MySQL | Chuẩn bị database trên server. Sao chép .env.example thành .env, đặt `DB_KIND=mysql`, điền các trường kết nối rồi chạy `npm run setup -- mysql`. |
| SQL Server | Chuẩn bị database trên server. Sao chép .env.example thành .env, đặt `DB_KIND=mssql`, điền các trường kết nối rồi chạy `npm run setup -- mssql`. |

Với server SQL, điền `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` trong .env tại máy. Đặt mật khẩu trong dấu nháy nếu có dấu #. Có thể điền `DB_PORT` nếu dùng cổng riêng. Tài khoản cần quyền tạo bảng, chỉ mục và đọc/ghi trong database đã chọn. SQL Server mặc định dùng TLS với chứng chỉ tin cậy. MySQL có thể bật `DB_TLS=true`.

## Đọc lịch sử

**Khi bật hook riêng tư cho agent, hãy chạy các lệnh dưới đây trong terminal cá nhân trên máy.** Kết quả chứa dữ liệu thật. Giữ kết quả ở terminal đó.

```sh
npm run --silent threads
npm run --silent history -- ACCOUNT_ID THREAD_TYPE THREAD_ID 100 0
```

Lấy ba giá trị đầu từ cùng một dòng trong kết quả threads. Hai số cuối là số sự kiện mỗi trang (1–1000) và số dòng bỏ qua. Kết quả JSON được sắp mới nhất trước. Mỗi bản ghi giữ nguyên dữ liệu JSON của SDK, gồm nội dung, ID, thông tin người gửi, thời gian và liên kết tệp khi có. Sự kiện thu hồi và cảm xúc được lưu riêng. URL đính kèm có thể hết hạn. Chương trình không tải bản sao tệp.

## Khi tắt máy hoặc mất kết nối

Để nhận tin liên tục, duy trì một tiến trình sync cho mỗi tài khoản trên máy đang bật. Nhiều agent có thể đọc lịch sử đồng thời. Dừng bằng Ctrl+C. Phiên đăng nhập được lưu ở `data/session.json`. Nếu Zalo báo phiên hết hạn, dừng sync, đổi tên tệp phiên rồi chạy lại để quét QR mới.

`npm run sync -- --recent` yêu cầu **một đợt tin cũ cho hội thoại cá nhân và một đợt cho nhóm** khi kết nối sẵn sàng, rồi tiếp tục nghe tin mới. Tin có cùng ID trong cùng tài khoản và hội thoại được loại trùng. Phạm vi tin cũ phụ thuộc Zalo và phiên đăng nhập. Lệnh này không bảo đảm bù được mọi tin trong thời gian máy tắt.

zca-js là thư viện không chính thức. Nhà phát triển cảnh báo tài khoản có thể bị khóa và chỉ một web listener có thể hoạt động trên một tài khoản tại một thời điểm. Giữ .env, thư mục data và bản sao database ở nơi riêng tư. [Mã nguồn zca-js](https://github.com/RFS-ADRENO/zca-js) · [Giải thích của maintainer về lịch sử](https://github.com/RFS-ADRENO/zca-js/issues/213)

## Kiểm tra

### Kiểm tra hook bảo mật trên Windows

Mở đúng thư mục `E:\Coding\ZaloManager`. Trong Claude Code, Codex và Antigravity CLI, dùng `/hooks` để kiểm tra hook `PreToolUse`. Trong Antigravity IDE, mở Customizations → Hooks. Với Codex, duyệt hook của dự án sau khi kiểm tra lệnh và tệp `.agents/guard.cjs`; chọn profile `zalo-source` trong phiên mới. Nếu di chuyển dự án hoặc Node.js, cập nhật đường dẫn tuyệt đối trước khi dùng.

Hook chỉ cho phép công cụ thao tác các tệp mã nguồn và README có tên trong `.agents/guard.cjs`. Codex chỉ cho phép bản vá cập nhật tệp hiện có. Shell, web, MCP, công cụ chưa nhận diện, thao tác vào kho lịch sử và cấu hình hook đều bị từ chối khi đi qua hook. Chủ dự án chạy cài đặt, đồng bộ, đọc lịch sử và kiểm thử từ terminal cá nhân.

Để xử lý dữ liệu Zalo thật với yêu cầu cách ly bắt buộc, dùng tài khoản hoặc máy ảo riêng cho agent, chỉ cấp một bản sao mã nguồn đã duyệt, và kiểm soát mạng từ bên ngoài tiến trình agent. Client có thể tự lập chỉ mục hoặc gửi ngữ cảnh tới nhà cung cấp mô hình. Hook của dự án chỉ kiểm tra những thao tác client chuyển qua nó.

### Kiểm tra ứng dụng

Chạy `npm test` trên Node có SQLite tích hợp để kiểm tra lưu, mở lại, phân trang và chống trùng bằng dữ liệu giả lập.
