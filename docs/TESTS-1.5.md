# Kiểm thử và tái hiện

Chạy trên Windows x64, dùng thư mục tạm, CLI 2.1.355 đã cài và máy chủ Messages cục bộ. Bản portable chưa ký số. Không suy ra tính sẵn sàng triển khai từ việc biên dịch thành công. Đóng các phiên thử nghiệm cũ trước khi chạy. Tham khảo lệnh cài đặt trong README.

```powershell
npm run typecheck
$env:CLAUDEBASE_NATIVE_TEST='1'
npm test
node --import tsx tests/compatibility.ts
npm run package
$exe='release/ClaudeBase-1.5/ClaudeBase.exe'
node --import tsx tests/upgrade.ts $exe
node tests/live-files.mjs $exe
node tests/browser.mjs $exe
$env:CLAUDEBASE_HTTPS_TEST='1'
npm run test:desktop -- $exe
```

| Bài thử | Kết quả |
| --- | --- |
| TypeScript và npm test | 32/32 qua, gồm ca CLI thật với máy chủ cục bộ, mã thoát ConPTY, Unicode, cây tiến trình, ảnh mã hóa, SDK, Git, tìm kiếm, buffer, thẻ và so sánh phiên bản. |
| compatibility.ts | Hai lần chạy Bash giống nhau. Xem [kết quả 49](ENVIRONMENT-1.5.md). |
| desktop.ts | Qua trên EXE. Kiểm tra một Clawd đi lại, giảm chuyển động, laptop đơn, bốn laptop, hai lần đổi màu 700 ms, Effort, model, quyền và ảnh, trích dẫn, Activity, sao chép, Markdown, bảng, code, MathML, file, Git, Browser HTTPS, PowerShell, lệnh native, khôi phục, dừng, từ chối, lỗi và compact. |
| upgrade.ts | Qua trên EXE. Kiểm tra Ctrl+Tab và bản nháp, link, cùng UUID qua /exit, không ghi song song, tìm đoạn trích và mở phiên, duyệt MCP của Manager, lỗi nguồn phiên bản giả lập và thử lại, năm thư mục cùng chạy, đóng tab và gửi một tin sau thành công. |
| live-files.mjs | Qua trên EXE. Tạo từ ngoài, đổi tên, ghi nguyên tử, di chuyển, giữ vị trí, Git và hủy watcher. |
| browser.mjs | Qua trên EXE. Chuyển hướng, JS, cookie, kích thước, popup, dừng, lỗi và phục hồi sau khi chủ động làm dừng renderer thử nghiệm. |
| bench.mjs và profile.mjs | Hai lịch sử 1.200 tin, bảng 140 hàng, burst 700 tệp và hai Explore trong ca riêng. Xem [số đo](PERFORMANCE-1.5.md). |
| DeskDive | Cargo test --locked --test mcp_suite --test authority_suite, 31 và 24 ca qua trên harness giả lập. Không chạy thao tác trên màn hình người dùng. |

## Ca cần lưu ý

- Mở một phiên mới rồi chọn Native CLI khi dự án chưa được Claude tin cậy. Chọn No tại bước trust sẽ làm CLI thoát. Chat báo mã thoát và giữ lịch sử. Ứng dụng không tự chọn Yes. Bài thử chỉ chọn Yes cho thư mục fixture tự tạo.
- Để gặp lỗi 49 trên máy có cấu hình tương ứng, chạy bài compatibility với WindowsApps đứng trước Python. Lệnh py và trình thông dịch thật có thể hoạt động độc lập.
- Kiểm tra CLI Updates khi nguồn phiên bản không phản hồi bằng bài upgrade. Fixture thay đúng một phản hồi thành HTTP 503, sau đó khôi phục fetch và dùng nguồn công khai. Không thực hiện cập nhật thật.
- Chưa có kiểm thử tương tác đầy đủ cho mọi tổ hợp sắp xếp tab, lưu trữ, thiếu bộ nhớ, thay đổi Git toàn kho, nhiều màn hình, provider có giới hạn hình ảnh hoặc thay đổi cấu hình trong lúc chạy.
- Ảnh chụp cửa sổ thật nằm trong bộ bằng chứng riêng. Nội dung hội thoại, tên dự án và ảnh ghim trong các ảnh chụp là dữ liệu thử nghiệm. Không có khóa truy cập hay lịch sử người dùng.
