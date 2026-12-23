# ClaudeBase 2.0 RC2 · Nghiệm thu Windows

## Mức sẵn sàng

**PARTIAL.** Luồng hội thoại thống nhất, kiểm tra ảnh thật qua hai runtime, bàn giao, Usage Center và bộ nhớ theo dự án đã chạy trên bản Windows giải nén. Tài liệu phân biệt kiểm thử với model thật, hồi quy cục bộ và phần chưa xác minh. Checkpoint Git trước thay đổi là `claudebase-pre-2.0-rc2` tại `5a63ccf`. Bản sao SQLite nhất quán và phần cấu hình sao chép cục bộ nằm trong thư mục thử bị Git bỏ qua. Không đưa nội dung riêng tư hoặc bản sao hồ sơ vào bản phát hành.

## Bản phát hành cuối

Tổng ngân sách đã dùng hết 9 lượt Claude Code và 6 lượt AGY, gồm 2 lượt Claude dùng làm đối chứng RC1 và 2 lượt bổ sung được duyệt sau bản vá. Sau khi đóng gói lại, chạy hồi quy trên chính EXE đã giải nén, bao gồm mở lại transcript thật có hai thông báo task. Không sinh thêm người dùng giả hoặc nhân đôi phản hồi. Claude tiếp tục phiên đã khôi phục và tự đặt mã kiểm tra mới. AGY trong cùng tab nhắc lại đúng mã và tên agent, với Gemini Neon và Effort Medium đã lưu. Các bài ảnh và thực thi sub-agent chạy trên bản đóng gói trước bản vá nhập lịch sử. Hai lượt trên ZIP cuối kiểm tra lại phần chịu tác động của bản vá. Hash của EXE và app.asar trên đĩa trùng với bản giải nén.

Typecheck đạt. Bộ kiểm thử gồm 57 bài, 55 đạt, 2 kiểm thử CLI tùy chọn bỏ qua. Không có lỗi ở lần chạy cuối.

## Kiểm tra di trú

Dùng SQLite Online Backup API với hồ sơ thực đang có và chạy bản mới trên bản sao tách biệt. Thấy một liên kết hội thoại, hai lượt, không có ghi chú hay bản xuất Markdown trong snapshot. So sánh đầy đủ trường của các bản ghi hiện có và cấu hình đã lưu. `quick_check` trả về ok trước và sau. Bản sao trước di trú giữ schema 1, hồ sơ thử lên schema 2. Danh sách AGY chưa thiết lập được chuẩn hóa thành mảng rỗng khi đọc. Hồ sơ thật chưa được nâng cấp. Kiểm tra corruption và recovery dùng dữ liệu vứt bỏ. Hồ sơ có nhiều phiên archived, ghi chú lâu năm hoặc tài nguyên native không còn truy cập được vẫn cần kiểm tra riêng.

## Token và phạm vi số đo

Số 215.257 input trong RC1 xuất hiện ở lượt có **0 ký tự bàn giao**. Hai lượt sau có 1.996 và 760 ký tự bàn giao lần lượt báo 80.207 và 40.618 input. RC1 ghi 0 ở hai nhóm cache trong ba lượt này. Không thể truy ngược chính xác từng request hoặc hóa đơn từ các dòng đó.

Theo định nghĩa SDK đang cài, `result.usage` là số per-turn của vòng lặp chính. `num_turns` là số vòng model trong lượt, không phải số lần người dùng bấm gửi hoặc số yêu cầu HTTP thực tế sau retry. `modelUsage` bao gồm những tác vụ phụ mà pipeline báo và có thể cộng dồn từ phiên trước sau resume. `total_cost_usd` là estimate cùng phạm vi cộng dồn. Usage Center hiển thị hai loại riêng. Tổng các lượt dùng số vòng chính, tránh cộng lại theo model, cache hoặc sub-agent. Không có giá thực trả, số request phụ đầy đủ, mức dùng AGY hoặc phân bổ chi phí phía gateway. Estimate theo bảng giá người dùng nhập chỉ tính phần main loop với các trường quan sát được. CSV/JSON dùng số thứ tự dự án và hội thoại, bỏ lịch sử, đường dẫn và mã phiên.

Một snapshot native trong phép đo RC2 báo system prompt 2.544 token, system tools 18.650, MCP tools 797, MCP instructions 145, custom agents 5.675, memory files 717, skills 9.818, messages 6 và 33.000 token dự trữ autocompact. Số này là ước lượng thành phần context tại thời điểm runtime kiểm tra. Các mục deferred và buffer không phải lượng gửi thêm. Không xác định được phần chi phí riêng từng plugin hoặc tỷ lệ overhead thực sự được gateway tính phí. Không thay system prompt, tool hay cấu hình MCP toàn cục.

### Đối chiếu qua GUI

Cùng máy, dự án Git thử tương đương, cùng gateway, cùng model mặc định và hai prompt kiểm tra ngắn. Mỗi bản chạy một chuỗi gồm hai lượt. Hai lượt đầu có cùng nội dung bộ nhớ. Sau khi gửi thành công, RC2 đã đánh dấu nội dung đó cho riêng phiên runtime đích.

| Lượt | RC1 ký tự chèn | RC2 ký tự chèn | RC1 input | RC2 input |
|---|---:|---:|---:|---:|
| Lần đầu | 493 | 493 | 23.356 | 23.356 |
| Hỏi tiếp cùng hội thoại | 493 | 0 | 37.772 | 37.460 |

Lượt hai giảm 312 input token theo số SDK báo, khoảng 0,83%. Tính riêng đoạn chèn giảm 493 ký tự. Kết quả nhỏ này không dự báo chi phí ở dự án khác. Câu trả lời và độ dài output thay đổi tự nhiên. Trong lượt có sub-agent, SDK báo riêng 5 input, 57.322 cache read và 7.971 cache creation của main loop. Việc chỉ đọc cột input có thể bỏ sót phần lớn khối lượng native xử lý.

## Kết quả qua giao diện

| Hạng mục | Kết quả và bằng chứng |
|---|---|
| Claude ⇄ AGY | PASS. Giữ hội thoại, tab và tệp nháp. AGY tiếp nhận ảnh mới và đọc yêu cầu trước đó. Claude quay lại cùng phiên native, đọc tệp do AGY chỉnh và nhận đúng trạng thái. So sánh ba ID cho thấy UUID hội thoại, SDK và ACP độc lập. |
| Context Inspector và Usage Center | PASS cho đường chính. Inspector hiện phần ghi chú khoảng 77 token trước lượt đầu và bỏ đoạn đã gửi ở lượt hai. Payload ghi nhận 493 rồi 0 ký tự. Usage Center hiện tổng 60.816 input của hai lượt RC2 và số cache đúng bằng 0. Kiểm thử cục bộ bao phủ tùy chọn bỏ ghi chú, ngừng chia sẻ, bảng giá, export và số thiếu. |
| Ảnh thật | PASS cho nội dung ảnh. Claude đọc đúng mã, vòng tròn xanh và màu nền từ ảnh chọn qua hộp thoại. Transcript SDK có dữ liệu base64 khớp SHA256 tệp thử. AGY đọc đúng một mã khác và tam giác xanh từ ảnh clipboard chuyển qua Runtime. Đã xem ảnh trước gửi, và kiểm tra gỡ ảnh bằng hồi quy GUI. Không nghiệm thu toàn bộ tổ hợp nguồn ảnh × runtime. Ảnh trong lịch sử chỉ bàn giao tham chiếu. |
| Sub-agent | PASS cho hai tác vụ native trong cùng lượt. Amber và Birch có ID riêng. Stop agent dừng Amber. Birch vẫn chạy, hoàn tất sau 56 giây và hiển thị dữ liệu tool cùng kết quả trong tab Output. Panel giữ trạng thái khi chuyển sang AGY. |
| Duyệt và hủy | PASS ở AGY. Allow once sửa đúng một dòng. Từ chối lần hai giữ nội dung. Stop and switch trở về Claude với lịch sử. Một lượt AGY khác được hủy khi yêu cầu quyền đang mở và file vẫn giữ nội dung đã duyệt. Đã so đối chiếu diff Git +1/−1. Chưa nghiệm thu mọi chế độ quyền Claude trong RC2. |
| Manager và Side Chat | PASS. Kết quả phép tính xuất hiện ở phiên tương ứng. Side Chat gửi được khi phiên chính còn chạy. Hai bản ghi Usage Center không sao chép prompt của hai phiên vào timeline chính. |
| Khởi động lại | PASS cho khôi phục tab, model Gemini Neon và Effort Medium. AGY nêu chính xác thay đổi đã duyệt và sub-agent hoàn thành từ hội thoại đã lưu, không dùng công cụ. RC2 cũng phát hiện lỗi nhập thông báo native khi mở lại, được sửa dựa vào trường nguồn gốc từ SDK. |
| Browser và Native CLI | PASS hồi quy cục bộ. Browser nhận HTTP 200 từ máy chủ loopback, mở được các panel. Claude Native CLI giữ tiến trình qua chuyển sang Chat chỉ đọc và trở lại. Chưa nghiệm thu đầy đủ nhập terminal/resume AGY ở RC2. |
| Markdown | PASS trên EXE cho xuất Markdown, theo dõi và nhập chỉnh sửa có debounce, bỏ ghi chú ở lượt kế tiếp và truyền thao tác xóa sang tệp xuất. Bộ kiểm thử cục bộ xác nhận xung đột và giữ bản Markdown gốc. Đã kiểm tra vault bị di chuyển và bảo vệ thư mục chuyển hướng. Obsidian không xuất hiện trong các vị trí cài đặt và danh sách ứng dụng Windows đã kiểm tra. Actual Obsidian NOT VERIFIED. |
| AgyPet | NOT VERIFIED. Upstream công bố MIT và có ví dụ Minimal Orb. Không tìm được tài nguyên Classic Antigravity Skin với nguồn và giấy phép rõ ràng trong cây repo hoặc tham chiếu đã kiểm tra. Giao diện giữ icon AGY. |
| Computer Use | UNSUPPORTED trong bản này theo phạm vi bỏ DeskDive. |

## Khởi động và hiệu năng

Dùng cùng máy và thư mục giải nén dưới vùng thử, cấu hình thử tương đương và đổi thứ tự phiên bản sau mỗi cặp chạy. Đo từ lệnh Playwright launch đến lúc hiện Prompt. Ba lần đầu dùng hồ sơ mới, ba lần sau dùng lại hồ sơ. Kiểm tra này không xóa bộ nhớ đệm cấp hệ điều hành.

| Điều kiện | RC1 trung vị | RC2 trung vị |
|---|---:|---:|
| Hồ sơ mới | 1.888 ms | 1.813 ms |
| Mở lại hồ sơ | 1.794 ms | 1.830 ms |

Mỗi nhóm chỉ có ba lần nên không báo p95. Bộ nhớ working set nhàn rỗi trong 12 lần nằm trong 409–424 MiB, CPU mẫu nằm trong 0,41–1,36%. Chưa có cải thiện startup ổn định theo cả hai điều kiện. Mốc riêng DB xác minh và mở mất 9 ms ở lần chạy GUI mới và 3 ms khi mở lại. IPC chọn runtime 1–2 ms, ngoài thời gian ACP nạp runtime. Với benchmark cục bộ 100 ghi chú và 100 lượt, thêm 253.952 byte sau SQLite checkpoint. Trong 200 mẫu đã làm ấm, retrieval p50/p95 là 6,228/7,345 ms và tạo context là 3,358/3,524 ms. So với số RC1 tương ứng 6,360/7,128 và 3,473/3,923 ms, chênh lệch chưa đủ để kết luận thay đổi hiệu năng.

## Kiến trúc

`continuity.ts` giữ nguyên ID và cursor, dùng cùng bộ dựng cho preview và gửi, theo dõi hash nội dung ghi chú đã nhận trên từng runtime. `storage.ts` kiểm tra dữ liệu, sao lưu bằng SQLite và khôi phục giữ lại bản trước. `usage.ts`, `UsageCenter.tsx` và `ContextInspector.tsx` cung cấp trang xem, lọc và xuất cục bộ. `engine.ts` ghi trường usage native với phạm vi định nghĩa bởi SDK. `entries.ts` loại thông báo task nội bộ có nguồn đã xác thực khỏi lịch sử người dùng. `vault.ts` theo dõi thư mục đã chọn và chỉ thay đổi ghi chú theo các quy tắc kiểm tra của vault. Các thay đổi do người dùng làm sẵn được giữ nguyên.

Hướng dẫn sao lưu và quay lui có trong [tài liệu phát hành](RELEASE-2.0-RC2.md). ZIP chứa đầy đủ tài nguyên cần cho EXE. Hãy kiểm tra SHA256 của ZIP và mã ứng dụng được giải nén.
