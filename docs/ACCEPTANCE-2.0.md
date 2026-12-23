# ClaudeBase 2.0 RC1 · Kết quả nghiệm thu Windows x64

**Luồng chính PASS. Toàn đợt PARTIAL.** Phần mềm chạy từ bản ZIP giải nén với hồ sơ riêng và hai thư mục Git thử. Không ghi đè hồ sơ làm việc. Không gắn lại DeskDive. Các lượt thử thật đều gửi ở ô chat, không gửi qua API, không viết hộ câu trả lời. Không công bố lịch sử, ảnh màn hình, mã phiên hoặc đường dẫn riêng.

- Trước khi thêm Obsidian đã dùng 2 lượt Claude Code và 1 lượt AGY. AGY nhớ bí danh Claude tự đặt và hai ràng buộc, rồi tạo mã độc lập. Claude đọc đúng mã khi quay lại. Mở lại vẫn còn ba lượt.
- Sau đóng gói cuối đã dùng 8 lượt Claude Code và 7 lượt AGY, gồm một lần hủy AGY. Nhật ký phiên có tám lần Claude khởi tạo và hoàn thành, sáu lượt AGY hoàn thành, một lượt AGY dừng. Năm lần ACP nạp cấu hình không gửi prompt. Tổng cộng 10/10 và 8/8 lượt gửi qua giao diện. Mỗi lượt có thể có nhiều lần gọi nội bộ.
- Claude Code 2.1.355 dùng deepseek-v4.1-flash-1214 qua cấu hình hiện có. AGY dùng Gemini Neon. Người thử chọn Medium và thấy sự kiện ACP xác nhận.

| Hạng mục | Kết quả | Bằng chứng kiểm tra |
|---|---|---|
| A · Claude → AGY | PASS | Claude tạo rồi sửa mô-đun CommonJS. Lần ghi đầu bị hook từ chối và một lần Glob dùng sai đường dẫn. Claude tự xử lý và hoàn tất. Chọn Wait khi đang chạy. AGY chỉ khởi động sau khi Claude kết thúc, nhắc đúng mã, ràng buộc, chức năng và phần chưa làm mà không đọc tệp trước khi trả lời. |
| B · AGY → Claude | PASS | Duyệt đúng một lệnh sửa tệp của AGY. Kích thước tăng từ 212 lên 295 byte. Bốn kiểm tra độc lập đạt cho số nguyên dương, 0, phân số và số âm. Bản nháp giữ nguyên qua chuyển đổi. Claude đọc tệp và nhận ra loại lỗi cùng thông báo mới. SDK xác nhận các lượt Claude thuộc cùng phiên, khác mã ACP và mã hội thoại. Lượt AGY thứ hai không chèn lại ngữ cảnh. |
| C · Mở lại | PASS | Sau khi đóng cửa sổ và chạy lại cùng bản đã giải nén, bốn lượt hiện đúng thứ tự, cùng model và Medium. Cả AGY và Claude tiếp tục được. Sau sáu lượt vẫn một tab, một cặp phiên, sáu bản ghi. |
| D · Bộ nhớ | PASS | Tạo ghi chú dự án, bật chia sẻ ở dự án thử. Claude trong hội thoại mới nhận đúng mã. AGY nhận lần lượt hai bản cập nhật. Xóa ghi chú đã đồng bộ cũng xóa tệp xuất. Hội thoại mới không nhận dữ liệu đã xóa, kích thước ngữ cảnh bằng 0 và Claude báo không biết. |
| E · Markdown | PASS cho đồng bộ thủ công | Đã dùng thư mục riêng trong hồ sơ thử. Kiểm tra YAML, chỉ một ghi chú dự án, sửa nội dung ngoài ứng dụng và nhập lại. AGY nhận giá trị mới dù câu trả lời trước còn trong lịch sử. Khi hai bên cùng sửa, ứng dụng báo xung đột và giữ cả hai bản. Khi đổi tên thư mục, đồng bộ báo lỗi, sau khi khôi phục xuất được. Kiểm thử cục bộ xác minh lọc chuỗi bí mật mẫu, liên kết thư mục, đồng bộ lặp. Không kiểm chứng ứng dụng Obsidian hay hẹn giờ dài hạn. |
| F · Cách ly và phục hồi | PARTIAL | Hai dự án có mã khác nhau, cùng từ khóa và đều bật chia sẻ. Claude ở dự án thứ hai chỉ thấy mã của nó. Hủy một lượt AGY, bản nháp trở lại, gửi lại thành công với cùng mốc và 523 ký tự. Bài kiểm tra GUI phụ xác minh thiếu agy.exe và model không tồn tại trong bản sao hồ sơ thử không làm mất lịch sử. Kiểm thử SQLite xác minh khởi động sau gián đoạn. Chưa nghiệm thu mất điện thật hoặc hỏng toàn bộ cơ sở dữ liệu. |
| G · Hồi quy | PARTIAL | Manager và Side Chat trả lời đúng hai phép tính riêng, không sinh lượt trong bảng hội thoại chính. Clawd hiển thị. Kiểm tra bổ sung trên EXE xác nhận Browser tải trang cục bộ HTTP 200, Files, bảng Sub-agents trống, giữ ảnh nháp qua đổi runtime, xem và gỡ ảnh, chuyển Native CLI → Chat chỉ đọc → Native CLI. Đã thấy thống kê thay đổi tệp và duyệt sửa AGY. Chưa gửi ảnh tới model, chưa chạy sub-agent thật hay xác minh mọi dòng diff trong đợt này. Computer Use không được hỗ trợ theo yêu cầu loại DeskDive. |

## Kiểm thử và hiệu năng

Node 26.13.1 trên Windows. Typecheck đạt. Trước sửa 44 đạt, sau sửa 50 đạt. Hai kiểm thử CLI tùy chọn bỏ qua ở cả hai lần. Các phép đo dưới đây là quan sát cục bộ, không phải cam kết tốc độ.

- IPC chọn runtime mất 0–3 ms. Năm lần nạp hoặc khởi tạo cấu hình ACP mất 2.517–3.099 giây. Claude chỉ nối lại khi gửi. Không tính thời gian chờ người dùng vào thời gian chuyển.
- Chuỗi bàn giao chính theo thứ tự chứa 0, 3296, 0, 1996, 1292 và 760 ký tự, tổng 7344 ký tự, xấp xỉ 1836 token theo quy ước 4 ký tự/token. Claude báo input toàn lượt lần lượt 215257, 80207 và 40618 token ở ba lượt chính. Không có số đo token riêng cho đoạn chèn hoặc mức dùng AGY. Không suy ra chi phí từ số ước lượng.
- SQLite trong hồ sơ thử có kích thước logic 139264 byte sau 13 lượt chính thuộc bốn hội thoại. Một bài đo cục bộ khác với 100 ghi chú và 100 lượt giả lập dữ liệu, không gọi model, tăng 253952 byte sau checkpoint. Trên 200 mẫu, FTS truy vấn hai từ p50/p95 6.360/7.128 ms, tạo gói bàn giao một từ 3.473/3.923 ms. IPC Memory trong lần chạy thật 0–5 ms. Mở bảng bằng hai lần bấm tự động mất 43–176 ms, không tính tải trang web.
- Nhật ký EXE thật từ app start tới renderer ready mất 304 ms và 204 ms khi chạy lại. Số này không tính toàn bộ thời gian Windows tạo tiến trình.

Ba lần khởi chạy mỗi bản bằng Playwright với hồ sơ trống, luôn chạy 1.9 trước rồi 2.0. Từ lúc gọi launch đến khi thấy ô Prompt, trung vị là 964 ms với 1.9 và 1802 ms với 2.0, chậm hơn 838 ms trong phép đo này. Sau 3,5 giây, lấy sáu mẫu cách nhau một giây mỗi lần chạy. Trung vị của mức trung bình working set cộng các tiến trình Electron là 576,2 và 425,9 MiB, CPU do Electron báo là 0,55% và 0,52%. Thư mục phát hành 1.9 và thư mục giải nén 2.0 khác vị trí. Chưa tách được ảnh hưởng của bộ nhớ đệm, quét tệp, công cụ đo hay chi phí riêng SQLite. Không kết luận nguyên nhân hoặc cải thiện hiệu năng.

## Phạm vi và cách khôi phục

Xem [kiến trúc, lược đồ và cách quay lui](RELEASE-2.0.md). Mốc trước thay đổi là thẻ claudebase-pre-2.0 tại 3370dff, mốc hội thoại là 6a59bfd. Luôn giữ thư mục đầy đủ bên cạnh EXE. Không dùng riêng tệp EXE. So sánh ba giá trị trong tệp SHA256 đi kèm, gồm cả resources/app.asar chứa mã ứng dụng.

Bộ nhớ chỉ chia sẻ khi bật. Lịch sử bàn giao chứa dữ liệu đã gửi, vẫn có thể giữ nội dung ghi chú cũ. Không bảo đảm phát hiện hết bí mật. Handoff qua Chat không đồng bộ bộ nhớ nội bộ, suy luận ẩn, ảnh gốc hoặc mọi thao tác trong terminal riêng. Nhập các phiên AGY cũ phụ thuộc dữ liệu ACP cung cấp và chưa nghiệm thu trên hồ sơ người dùng. Không có thử nghiệm trên dữ liệu sản xuất.
