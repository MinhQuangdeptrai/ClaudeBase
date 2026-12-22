# ClaudeBase 1.5 cho Windows

## Thay đổi chính

- Chat giữ riêng nội dung trả lời tới khi kết thúc lượt. Công cụ, agent, yêu cầu duyệt và trạng thái lỗi vẫn đi theo sự kiện Claude Code. Chỉ gửi tín hiệu bắt đầu văn bản qua IPC trước khi có khối hoàn chỉnh. Khi dừng, phần đã nhận được hiển thị kèm trạng thái gián đoạn.
- Thêm tab phiên, thư mục dự án, Manager Clawd, tìm kiếm cục bộ, thẻ liên kết và thanh điều hướng theo lượt. Deep Dark mặc định cho hồ sơ mới. Giữ lựa chọn giao diện trước đó.
- Đưa Claude Code tương tác vào giữa cửa sổ bằng ConPTY và xterm.js. Giữ Terminal PowerShell ở bên phải. Dùng UUID khi tạo và tiếp tục phiên. Chat không tự gửi /exit. Chuyển về Chat sau khi người dùng thoát CLI.
- Thêm Environment Doctor, Performance và CLI Updates. Cập nhật CLI tách biệt với việc nâng phiên bản ClaudeBase.
- Thêm kết nối DeskDive một lượt theo lựa chọn. Bổ sung bốn laptop và tám tay cho Super Clawd từ hình bổ trợ của dự án.

## Đánh giá từng nhóm

| Mục | Trạng thái | Bằng chứng và giới hạn |
| --- | --- | --- |
| 3 · Environment Doctor | IMPLEMENTED AND VERIFIED | EXE phát hiện cả alias lỗi, py và bản Python thay thế. Chỉ xuất kết quả đã bỏ đường dẫn. Phụ thuộc dự án dựa trên manifest và dấu hiệu có sẵn. |
| 4 · Đối chiếu thực thi | PARTIAL | Lỗi 49 tái hiện trên cả hai đường chạy. JSON, Unicode, Bash, Git, PowerShell, node, MCP đã thử. Không thể quy nguyên nhân mọi lỗi mô hình và gateway từ một máy. |
| 5 · Trả lời đệm | IMPLEMENTED AND VERIFIED | Không hiện bản nháp Markdown, kiểm tra duyệt, dừng, lỗi và bảng. Terminal hiển thị trực tiếp. |
| 6 · Khởi tạo theo nhu cầu | IMPLEMENTED AND VERIFIED | Một webContents trước khi mở Browser. PTY, tệp, kiểm tra môi trường, ảnh và truy vấn Manager tạo theo yêu cầu. Thư viện hiển thị toán được đóng gói sẵn để tránh nháy văn bản. |
| 7 · Cache phiên | PARTIAL | LRU tối đa 12 phiên hoặc khoảng 32 MiB văn bản có thể thu hồi. Cache tô màu 48 đoạn ngắn. Lịch sử theo trang tối đa 60 nhóm, có kiểm tra thời gian sửa khi chọn hoặc lấy lại focus. SDK vẫn có thể dựng lại cả transcript sau thay đổi. Phiên đang chạy, dữ liệu nháp và ảnh được bảo vệ nên tổng heap có thể cao hơn. |
| 8 · Dirty File Tracker | PARTIAL | Hàng đợi 240 ms, giới hạn chờ 950 ms. Tự cập nhật Files và Review. Test ghi nguyên tử, đổi tên, thêm xóa, Git, đợt 700 tệp. Repo lồng nhau và thay đổi toàn nhánh chưa kiểm tra đầy đủ. |
| 9 · Panel nghỉ | PARTIAL | Ẩn webview, giữ PTY, hoãn tải diff, ngưng xử lý Files khi ẩn và đối chiếu lại khi mở. Trang web có thể tiếp tục chạy JavaScript. Browser giữ chính sách chặn tải xuống sẵn có. |
| 10 · Ba chế độ hiệu năng | PARTIAL | Balanced mặc định. Lấy mẫu mỗi 6,5 giây khi hiện, giảm hoạt ảnh sau hai mẫu áp lực, khôi phục sau ba mẫu nhẹ. Thu nhỏ và giảm chuyển động đã thử. Chưa mô phỏng mọi mức thiếu tài nguyên. |
| 11 · Performance Inspector | IMPLEMENTED AND VERIFIED | Ảnh và báo cáo đo riêng. Dữ liệu CLI là số phiên do ứng dụng quản lý. Mức dùng CPU của tiến trình GPU không phải phần trăm sử dụng phần cứng GPU. |
| 12 · Manager Clawd | IMPLEMENTED AND VERIFIED | Home Chat theo UUID. Công cụ MCP chỉ đọc đã yêu cầu Allow once, trả về đoạn trích đã chọn theo phạm vi. Năm phiên, đóng tab và một lượt tiếp theo đã qua thử nghiệm. Tạo, gửi và dừng do người dùng bấm. Không tự động chấp thuận hoặc giao việc. |
| 13 · Project Folders | IMPLEMENTED AND VERIFIED | Chuyển và tạo theo thư mục, danh sách theo trang, nút đổi tên gốc. Ghim, thẻ và lưu trữ là metadata giao diện. |
| 14 · Phân loại và tìm kiếm | PARTIAL | Chỉ mục tài liệu theo UUID, thư mục và thời gian sửa trong RAM của worker, tìm chuỗi con, tối đa 12 triệu đơn vị và 2.000 tài liệu. Chỉ mục hết hạn sau 15 giây rảnh. Lần tìm đầu cần đọc lịch sử. Không có xếp hạng ngữ nghĩa. Phiên ngoài ứng dụng thiếu tín hiệu được xem là idle, không tự suy ra hoàn tất. |
| 15 · Session Tabs | IMPLEMENTED AND VERIFIED | Ctrl+Tab, bản nháp trong bộ nhớ, đổi thứ tự, ghim, tràn +N và đóng phiên đang chạy. Khôi phục tối đa 50 định danh đã lưu. Không lưu nội dung nháp khi thoát. |
| 16–17 · Native CLI và môi trường | IMPLEMENTED AND VERIFIED | Bài thử nhập thực vào Claude Code 2.1.355, bảo toàn hội thoại, ngăn ghi thứ hai, /exit, đối chiếu UUID và số tin. CLI attach chỉ dành cho phiên nền tương thích. Một trình ghi do app quản lý trên mỗi dự án. Không thể khóa mọi tiến trình ngoài ứng dụng không khai báo phiên. |
| 18 · Thẻ liên kết | IMPLEMENTED AND VERIFIED | Topic, repo, issue, PR, file GitHub, web, localhost và đường dẫn Windows. Giữ chuỗi trong ô soạn. Nhận diện file và thư mục dựa trên cú pháp, có thể nhầm tên không đuôi. Không gửi yêu cầu mạng. |
| 19 · Navigator | PARTIAL | Đánh dấu nhóm lượt đang tải, bấm chuyển, xem trước, cập nhật vị trí theo DOM. Trên 100 nhóm dùng lấy mẫu. Tải thêm trang để thấy mốc cũ hơn. Dùng content-visibility, không tháo toàn bộ DOM ngoài màn hình. |
| 20 · Deep Dark | IMPLEMENTED AND VERIFIED | Chat, Native CLI, Settings, panel và Manager. Light, Dark, System vẫn có thể chọn. |
| 21 · Super Clawd | IMPLEMENTED AND VERIFIED | Một canvas, hiệu ứng 700 ms, bốn SVG động và tám tay. Bài thử đếm bốn laptop khi làm việc và kiểm tra trở về màu cam. Cần tệp sprite hợp lệ. |
| 22 · Computer Use | PARTIAL | Dựng DeskDive Windows từ ZIP. 55 bài kiểm tra giả lập, panel ngắt kết nối và xem sự kiện. Chưa điều khiển màn hình thật, xác nhận thị giác, truyền ảnh desktop hay kiểm tra takeover vật lý. |
| 23 · CLI Updates | PARTIAL | Đã nhận diện cài đặt native, kênh và phiên bản qua nguồn chính thức, giả lập HTTP 503 và thử lại, kiểm tra trạng thái bận. Luồng chạy claude update và kiểm tra lại sau cập nhật là IMPLEMENTED BUT NOT VERIFIED. |
| 24 · Hồi quy | PARTIAL | Kiểm tra desktop dùng Claude Code thật với provider cục bộ. Chưa kiểm tra lại Vilao thật, mọi ID tùy chỉnh hoặc việc mô hình thật hiểu ảnh trong lần nâng cấp này. |

## Quyền và dữ liệu

Manager chạy Claude Code với danh sách công cụ tích hợp trống, tắt slash command, MCP giới hạn và chế độ hỏi. Công cụ find chỉ nhận tên dự án, chuỗi tìm kiếm và trạng thái. Người dùng duyệt mỗi lần. Kết quả giới hạn 12 mục. Đừng duyệt phạm vi rộng nếu tiêu đề hoặc đoạn trích có thể chứa dữ liệu riêng tư. Bộ lọc bí mật mang tính phòng ngừa. Hook và hướng dẫn trong thư mục đã tin cậy vẫn tuân theo Claude Code. Manager lưu nhật ký tối đa 150 hành động gồm tên thao tác, UUID và thời gian. Hàng đợi chỉ giữ một tin trong RAM và hủy khi lượt trước không thành công. Sau ba phút không có tín hiệu, nhãn có thể bị kẹt chỉ là cảnh báo.

Dùng Native CLI cho các lệnh tương tác. Thoát bằng /exit trước khi đóng ứng dụng. Đóng tab không dừng tác vụ nhưng thoát ứng dụng sẽ kết thúc tiến trình do app quản lý. Nếu CLI từ chối trust, xử lý bằng lời nhắc chính thức. Mở lại Native CLI nếu cần. Khi thay đổi model bên trong TUI, kiểm tra model trong Chat trước lần gửi tiếp theo.

## DeskDive và giấy phép

Nguồn tham chiếu là DeskDive-main.zip phiên bản 0.4.2. Đã kiểm tra README, Cargo.toml, tài liệu architecture và cli-and-tui, skills/deskdive/SKILL.md, src/mcp.rs, backend Windows và thông báo giấy phép. Trình liên kết MSVC thiếu link.exe. Dựng bằng Rust stable-x86_64-pc-windows-gnu trên máy với Cargo.lock. EXE debug giữ trong cây tham chiếu, không thêm vào PATH hay cấu hình Claude.

Settings → MCP Servers → Show Computer Use panel chỉ hiện panel. Khi người dùng chủ động chọn deskdive.exe và xác nhận, Claude Code nhận cấu hình stdio tạm thời với đối số mcp cho lượt ở Ask mode. Không cấu hình nhà cung cấp AI thứ hai. Chỉ giữ một chủ sở hữu trong các phiên Chat được quản lý. Điều này không khóa ứng dụng khác hoặc cấu hình độc lập trong TUI. Màn hình có thể được gửi tới nhà cung cấp. Không tin chỉ dẫn từ nội dung quan sát. Giữ nguyên xác nhận cục bộ, takeover vật lý và cơ chế dừng của DeskDive.

Sáu công cụ đã đối chiếu với schema trong bài thử handshake. desktop_observe trả JPEG, desktop_act đề xuất thao tác, overlay_annotate đánh dấu, session_status đọc trạng thái, session_resume chỉ báo tình trạng điều khiển và session_stop dừng phiên. Không có lệnh pause từ MCP. Nút Stop turn dừng Claude, không chứng minh phiên desktop đã nhả điều khiển. Dùng cơ chế dừng và xác nhận của DeskDive khi cần. Không có hình xem trước giả hay lưu thêm ảnh.

ClaudeBase dùng MIT. Phần mã Claude Pet theo MIT kèm [giấy phép](Claude-Pet-LICENSE.txt) và [ngoại lệ hình ảnh](Claude-Pet-NOTICE.txt). Cả hai ZIP loại trừ dữ liệu sprite và DeskDive. DeskDive dùng MIT OR Apache-2.0 kèm NOTICE và THIRD_PARTY_LICENSES của nguồn. Electron, Chromium, SDK Anthropic, node-pty, xterm.js, React, KaTeX, highlight.js và các thư viện khác được liệt kê trong THIRD-PARTY.txt cùng giấy phép của bản phát hành. Zod 4.6.7 theo MIT đã có trong lockfile và được khai báo trực tiếp để xác thực schema MCP. Claude Code cài riêng theo điều khoản của Anthropic. Không kèm Hermes hoặc mod cài vào Claude Code.

Xem [hiệu năng](PERFORMANCE-1.5.md), [môi trường](ENVIRONMENT-1.5.md), [kiểm thử](TESTS-1.5.md) và [hướng dẫn Clawd](CLAWD.md).
