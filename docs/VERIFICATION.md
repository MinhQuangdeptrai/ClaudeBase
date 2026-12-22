# Báo cáo kiểm thử ClaudeBase 1.3

Windows x64 · 22/12/2026 · Claude Code 2.1.355 · SDK 0.3.355 · Electron 45.8.2 · Node 26.13.1

Xem [đo hiệu năng và dữ liệu gốc](PERFORMANCE.md), [kiến trúc](PLAN.md), [nguồn Clawd](CLAWD.md), [thư viện và giấy phép](THIRD-PARTY.md) và [hướng dẫn sử dụng](HUONG-DAN.md).

## Đã hoàn thành và kiểm tra

| Phạm vi | Bằng chứng |
| --- | --- |
| Một lõi thực thi | Engine chuyển prompt và quyền cho CLI đã cài qua SDK. Thử nghiệm có máy chủ loopback tách cấu hình, không kèm theo bản cài. Không có yêu cầu model khi mở Effort. Không có prompt phụ để đặt tên, định dạng hoặc tóm tắt. |
| Độ trễ | Bỏ dò transcript cho UUID mới. Kiểm thử 80 khối SSE, nhập trong lúc phát, lịch sử 1.200 bản ghi, hai Explore chạy đồng thời, Browser và Terminal. Xem số đo gốc. |
| Ô nhập và quyền | Kiểm tra chiều cao mặc định 88–110 px, tràn sau sáu dòng, kéo và bấm slider, phím mũi tên, mức theo model, không có lớp phủ, Escape và bấm ngoài. Kiểm tra Full access có xác nhận riêng và bị xóa khi đổi phiên. |
| Hình ảnh | Trình chọn, sự kiện Chromium paste và kéo thả, xóa, phóng to, 3 khối ảnh PNG đúng từng byte qua CLI, dọn tệp tạm và nạp lại sau khi mở ứng dụng. Mẫu thật qua Vilao ở bên dưới. |
| Claude Pet | Kiểm tra trên bản clone riêng và khi thiếu tài sản. Kiểm tra 25 sprite, 1.093 khung, 26 clip, chạm chuột, vị trí ở viền ô nhập, laptop, dừng khi xin phép hoặc ngắt, đổi màu mỗi chiều một lần trong 700 ms. CLI xác nhận cấu hình và công bố Workflow trên cấu hình thử. Avatar cũ giữ màu sau khởi động lại. |
| Agent Team | Trình thử phản hồi bằng hai yêu cầu Agent. Chính CLI tạo hai Explore, cả hai có trạng thái running rồi completed. Đã kiểm tra thu gọn, mở rộng và xem chi tiết. Không có logic phân công trong ClaudeBase. |
| Markdown và hoạt động | Bảng GFM, chữ đậm, tô màu mã, Raw, chặn script, mở chi tiết Write, đường dẫn hello.txt:1, menu chuột phải, nhảy tới dòng và mở trang sau khi bấm liên kết. Nội dung công cụ được mở theo nhu cầu. |
| Git | Kiểm tra đối chiếu nhánh, đổi tên, xóa, tệp mới, nhị phân, Unicode, staged và unstaged, thư mục con và ngoài Git. Một dòng sửa trước lượt và một dòng thêm trong lượt cho kết quả +2 và +1. Git index giống từng byte sau khi đọc. |
| Token | Hiển thị cạnh endpoint, chi tiết cache. Sau khi mở lại nhận 30 input và 24 output ở phiên fixture đầu, 45 và 36 sau lượt kế tiếp. Khôi phục theo ID thông điệp. Chi phí là số gần nhất CLI báo nếu có, không suy ra giá của gateway. |
| Panel và Settings | Các tab dự án, đóng riêng, chuột giữa, kéo đổi chỗ, thu phóng, giữ hoặc kết thúc shell, PowerShell tính 100 + 23, Claude terminal, trang cài đặt tìm kiếm, chẩn đoán, tắt Clawd, giao diện sáng và tối, bật hiển thị Computer Use không có máy chủ. |
| Browser | Tái hiện bản 1.2 mất URL khi renderer bị dừng. Bản mới giữ URL, báo lỗi và tải lại sau Retry. Đã chạy HTTPS example.com và localhost, JavaScript, cookie và sessionStorage khi tải lại, chuyển hướng, Back, Forward, Reload, Home, popup bị chặn, ngắt trang treo, đổi tab, thay đổi kích thước, kiểm tra biên và thu hồi WebContents. Từ chối file URL và xác nhận không có cầu nối ứng dụng hoặc Node trên trang. Không tắt TLS. |
| Hồi quy | npm run typecheck thành công. 28 kiểm thử được bật, 28 qua và 0 bỏ qua. Kiểm tra thêm giao diện bản đóng gói bằng Playwright với hộp thoại chọn dự án và xác nhận được giả lập trong môi trường tạm. Kiểm tra thực thi lệnh và đóng cây tiến trình bằng ConPTY và Windows Job. |

## Lần thử ảnh qua nhà cung cấp thật

Một lượt riêng qua giao diện bản 1.3, CLI đã cài, endpoint api.vilao.ai và model cy/deepseek-v4.1-flash-1214. Tệp sample.png rộng 840 px, 15.727 byte, chứa mã ngẫu nhiên 661232 chỉ ở điểm ảnh. Model trả đúng 661232, không có sự kiện gọi công cụ. Sau khi khởi động lại, mở được bản xem trước rộng 840 px từ phiên CLI và đọc lại câu trả lời. Sau phép thử đã đổi cách co ảnh thu nhỏ để hiện đủ hai mép. Không lặp lại yêu cầu có tính phí cho thay đổi CSS. Thư mục làm việc và hồ sơ UI dùng thử đã dọn. Claude Code có thể giữ transcript theo chính sách riêng. Không sửa khóa, endpoint, hook, quyền hoặc cấu hình CLI của người dùng.

## Hoàn thành một phần hoặc có giới hạn

- CLI không gửi khung spinner và động từ TUI theo từng nhịp. Biểu tượng ✳, thời gian và trạng thái lấy từ vòng đời thật. Đồng hồ hiển thị từ init và dừng khi cần tương tác. Không đọc màn hình terminal để tạo sự kiện.
- Super Clawd biểu thị cờ đã được CLI nhận và có Workflow. Không thể xác minh việc model thực thi workflow chỉ từ cờ. Không suy ra chế độ của sub-agent. Avatar phiên ngoài không có mã băm xác nhận dùng màu thường. Hình Clawd nằm ngoài ZIP theo giấy phép.
- Thẻ Agent Team chỉ hiện khi có sự kiện tác vụ thực trong phiên đang mở. Sau khi mở lại, lịch sử chỉ dựng lại dữ liệu gốc CLI còn cung cấp. Kết quả tool giữ văn bản và tham số đã che bí mật. Không hiển thị suy luận ẩn hoặc dữ liệu nhị phân tùy ý. ANSI SGR cơ bản hiển thị bằng React, mã điều khiển lạ hoặc bảng vẽ bằng ký tự được giữ như văn bản. Ảnh từ xa hiện thành liên kết để tránh tải tài nguyên ngầm.
- Đường dẫn phải nằm trong dự án tin cậy. Không chạy tệp thực thi qua liên kết. Open with và mở mặc định giới hạn ở nhóm định dạng tài liệu hoặc ảnh, mở có chủ ý. Save as tạo bản sao mới. Không ghi đè. Tệp bí mật và tệp lớn có hạn chế xem trước. Chỉ hiện thẻ website sau khi Browser tải thành công địa chỉ có trong phiên.
- Uncommitted so sánh nội dung ròng với HEAD. Branch dùng merge-base với HEAD mặc định của remote hoặc nhánh main, master, trunk có sẵn, ghi rõ mốc. Đổi tên không xác định có thể hiện thành xóa và thêm. Last turn là so sánh cục bộ hai thời điểm, có thể gồm thay đổi đồng thời của người khác. Không khẳng định tác giả và không có Undo tự động. Chỉ giữ lượt mới nhất trong bộ nhớ. Không có bản so sánh nếu thiếu Git, chụp trước lượt quá muộn hoặc vượt giới hạn. Tối đa 256 đường dẫn, 1 MiB mỗi tệp làm việc, 12 MiB mỗi ảnh chụp, 1 Mi ký tự bản vá. Bỏ qua đường dẫn riêng tư và tệp không an toàn. Thống kê thiếu đánh dấu sao.
- Cookie Browser nằm trong phiên bộ nhớ riêng. Không giữ đăng nhập qua lần khởi động ứng dụng. Bản kiểm tra không chứng minh mọi trang, SSO, popup hoặc ứng dụng web đều tương thích.

## Chưa xác minh hoặc không hỗ trợ

DeskDive chỉ có bảng quan sát tùy chọn. Chưa cài, kích hoạt, xác minh tệp phát hành hoặc thử điều khiển thật. Không có luồng màn hình, tiếp quản hay xác nhận thay thế. Chưa thử mọi loại ảnh trên Vilao, thao tác dán vật lý từ mọi ứng dụng Windows, đăng nhập MCP từ xa, mọi liên kết mở bằng ứng dụng bên ngoài, hoặc kiểm tra rò rỉ nhiều giờ. Bản portable chưa ký số. Cần giữ cả thư mục cạnh EXE.

## Chạy lại

```powershell
npm run typecheck
$env:CLAUDEBASE_NATIVE_TEST='1'
npm test
npm run package
$env:CLAUDEBASE_HTTPS_TEST='1'
npm run test:desktop -- release/ClaudeBase-1.3/ClaudeBase.exe
node tests/browser.mjs release/ClaudeBase-1.3/ClaudeBase.exe
```

tests/vision.mjs có chốt CLAUDEBASE_LIVE_VISION=1 riêng vì gửi một ảnh tới dịch vụ thật và có thể phát sinh chi phí. Các kiểm thử còn lại dùng cấu hình thử riêng. Nguồn đối chiếu gồm [CLI](https://code.claude.com/docs/en/cli-reference), [hooks](https://code.claude.com/docs/en/hooks), khai báo kiểu SDK đã cài và đầu ra thực của phiên bản 2.1.355.
