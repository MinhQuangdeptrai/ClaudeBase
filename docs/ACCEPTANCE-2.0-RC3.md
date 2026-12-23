# ClaudeBase 2.0 RC3 · Nghiệm thu Windows

**PARTIAL.** Bản phát hành giữ schema SQLite 2, mã hội thoại và mã phiên native. Checkpoint trước khi sửa là `claudebase-pre-2.0-rc3` tại `cfd47fa`. Hồ sơ làm việc của người dùng được giữ nguyên. Các lần thử dùng thư mục Git và hồ sơ vứt bỏ, có một bản sao nhất quán của hồ sơ thử để kiểm tra nâng cấp và khởi động lại.

## Giao diện và tài khoản

- Claude Code và Antigravity dùng chung danh sách model tìm kiếm được và slider effort rời. Claude Code giữ Thinking và Ultracode theo năng lực đã báo. Antigravity dùng các mức ACP trả về và chỉ ghi lựa chọn được xác nhận. Gemini Carbon trong lần thử có Low, Medium và High. Ứng dụng giữ mức cũ khi ACP từ chối. Thanh điều khiển dùng màu #D97757 cho Claude Code và #8AB4F8 cho Antigravity. Nội dung và nhãn lịch sử giữ nguồn gốc từng phản hồi.
- Vilao dùng đúng cơ chế GET tracking đã quan sát trong statusline. Trước khi thử, thông tin xác thực hiệu lực của Claude Code khớp statusline. Main process chỉ gọi máy chủ HTTPS Vilao cố định, chặn đổi hướng và gửi về giao diện số dư VND đã kiểm tra. Usage Center tách số dư tài khoản, chi phí phiên ước lượng, token và cache.
- Antigravity CLI 1.6.3 báo hai nhóm “Gemini Models” và “Claude and GPT models” qua `agy usage --json`. UI theo nhóm dùng chung do CLI khai báo và hiển thị thời điểm reset khi có. Kết quả không có tên gói thuê bao. Một cửa sổ quota không có thời điểm reset. Hai trường đó được hiển thị Unavailable. RC3 giữ nguyên quy tắc thống kê RC2, không chuyển quota thành token.
- Main process hợp nhất các refresh đồng thời, giữ giá trị cuối khi lỗi và tăng thời gian chờ thử lại. Khoảng làm mới mặc định là năm phút. Dữ liệu tài khoản tồn tại trong bộ nhớ tiến trình, ngoài transcript, SQLite, log và tệp xuất. Unit test mô phỏng mất kết nối và xác minh giá trị cũ, dấu stale, backoff và cách ly khóa cache giữa các tài khoản.

## Tài nguyên thương hiệu

Đã đối chiếu logo/favicons trên trang Antigravity chính thức, Brand Resource Center của Google, repo Gemini CLI, Claude Code và DeepSeek-V3. Các repo mã nguồn có điều khoản riêng. Chưa xác nhận được quyền đóng gói lại các logo sản phẩm được yêu cầu. Release dùng tên nguồn và dấu chỉ màu trung tính. Thay model trong Antigravity không đổi nhận diện runtime.

Upstream AgyPet công bố MIT và chứa Minimal Orb. Chưa tìm được Classic Antigravity Skin với quyền sử dụng đã xác minh. Clawd chạy từ thư viện đã thiết lập ngoài repo trên EXE portable. NOTICE của Claude Pet loại trừ artwork và clip khỏi MIT nên ZIP giữ đường dẫn cấu hình cho tài sản do người dùng cung cấp. Antigravity không hiện Clawd hoặc báo lỗi của nó. Giữ hành vi giảm chuyển động và dừng hoạt ảnh khi cửa sổ bị ẩn. Kiểm tra tài nguyên trong [hướng dẫn phát hành](RELEASE-2.0-RC3.md) và [hướng dẫn Clawd](CLAWD.md).

## Luồng đã chạy với model thật

Trên gói đầu, Claude Code chọn Haiku 5.5 và Medium, đọc đúng ảnh dán rồi tạo tệp thử. Antigravity chuyển sang Gemini Carbon và Medium qua popover, tiếp tục cùng tab, nhắc đúng ID và mã ảnh, rồi sửa đúng một dòng sau Allow once. Bản vá tiếp theo truyền model và effort có đối ứng CLI chính xác khi mở terminal Antigravity. ACP Extra không được suy diễn thành một mức CLI khác.

Trên ZIP cuối, ứng dụng khôi phục cùng hội thoại, Gemini Carbon và Medium. Native CLI nạp đúng lịch sử, hiển thị Gemini Carbon / medium, và nhận phím mở shortcuts. Khi xem Chat trong lúc terminal đang giữ phiên, Chat báo chỉ đọc. Mở lại ứng dụng giải phóng terminal thử và giữ liên kết phiên. Antigravity đọc chính xác ảnh thứ hai chọn từ file picker và nhắc đúng trạng thái công việc. Khi chuyển về Claude Code, model và Medium quay lại, Claude đọc tệp thật và nêu đúng nội dung Antigravity đã nhận từ ảnh thứ hai. Các mã fixture và số tài khoản đầy đủ không được đưa vào báo cáo.

## Kết quả đối chiếu và giới hạn

| Hạng mục | Kết quả |
|---|---|
| Vilao live | PASS cho truy xuất số dư. Đối chiếu cùng lúc qua đúng cơ chế của statusline, khớp giá trị VND hiển thị. Hành vi mất mạng, dấu stale và backoff đã chạy bằng dữ liệu thử. Số dư thực được che trong ảnh nghiệm thu. |
| Antigravity live | PASS cho nhóm quota do CLI báo, bao gồm giá trị 0 và reset thiếu. Tên gói thuê bao UNSUPPORTED trên giao diện native đã kiểm tra. |
| Hội thoại thống nhất | PASS. Một mã hội thoại chứa chín lượt GUI thuộc hai runtime trong bản sao kiểm tra, giữ model và effort khi mở lại, không tạo hội thoại trùng. Bàn giao đo được 3.092 ký tự đi, 1.585 ký tự về, 0 ký tự giữa hai lượt Antigravity không đổi ngữ cảnh. |
| Model và effort | PASS cho model cả hai runtime và effort Antigravity. UI Claude giữ Medium và chuyển cấu hình này vào SDK, nhưng lượt thử Haiku qua gateway hiện tại không trả trường xác nhận effort. Native readback Claude NOT VERIFIED. Chọn Claude Sonnet trong Antigravity giữ runtime và accent xanh. |
| Quyền | PASS cho Allow once, Deny và hủy Claude khi hộp duyệt đang mở. Khi yêu cầu chuyển runtime, UI hiện lựa chọn chờ/hủy trước khi chuyển. Nút Stop turn hủy được lượt khi quyền đang chờ, sau đó vẫn chọn runtime được. Chưa xác minh đầy đủ mọi nhánh của Stop and switch ở trạng thái duyệt Claude. Antigravity Allow once và Claude Ask vẫn hoạt động riêng. Bản cuối lưu mode từ lượt đã ghi, thử mở lại thấy Full access đã lưu, không thay quy tắc quyền của CLI. |
| Sub-agent | PASS trên bản RC3 đóng gói. Hai tác vụ native chạy song song. Stop agent cho Cedar thành công, Maple vẫn đọc tệp, đợi rồi hoàn tất. Panel dùng trạng thái và kết quả thật. Chưa bổ sung điều khiển sub-agent Antigravity qua ACP. |
| Browser | PASS. Claude gọi MCP Browser trong ứng dụng, thực hiện click và đọc mã kết quả từ máy chủ loopback. Fixture lần đầu xử lý URL đích không đầy đủ, sau khi sửa fixture trang trả kết quả và model đọc đúng mã ngay trong lượt đang chạy. Antigravity nhớ mã mới từ gói bàn giao. |
| Native CLI và ảnh | Chạy được terminal Claude và Antigravity, trạng thái Chat chỉ đọc khi terminal sở hữu phiên. Antigravity tiếp tục lịch sử với cấu hình chính xác và nhận phím mở trợ giúp. Chưa chứng minh thao tác terminal được nhập ngược vào transcript hợp nhất. Cả hai model đọc đúng ảnh thực. Hồi quy GUI kiểm tra chuyển runtime giữ nháp ảnh, xem và gỡ ảnh, xử lý khi thiếu Antigravity. |
| Manager, Side Chat, Memory, Obsidian | Đường tích hợp và kiểm thử tự động RC2 được giữ. Hai luồng hội thoại riêng chưa gửi lại model thật trong RC3. Tích hợp với ứng dụng Obsidian NOT VERIFIED do chưa phát hiện cài đặt. |
| Logo sản phẩm và AgyPet Classic | NOT VERIFIED về quyền phân phối tài nguyên. Giữ chỉ báo nhận diện trung tính và logo riêng của ClaudeBase. |

Tổng ngân sách đã dùng 6/6 lượt Claude Code và 3/4 lượt Antigravity, qua ô chat của EXE giải nén. Một số ca chạy trên bản trước thay đổi sửa terminal và xác thực. ZIP cuối được kiểm tra lại bằng lượt native Browser, bàn giao Antigravity, mở lại hội thoại và kiểm tra GUI không dùng model. Typecheck đạt. Suite cuối gồm 62 bài, 60 đạt, 2 tùy chọn bỏ qua, 0 lỗi.

## Ảnh nghiệm thu

12 ảnh của EXE đóng gói, tách khỏi ZIP ứng dụng. Số dư, phần trăm quota và thời gian reset thực được che. Hội thoại trên ảnh là fixture được tạo cho nghiệm thu. Các màn hình gồm composer, runtime, model, effort, cửa sổ 850 px, hai runtime trong cùng hội thoại và popover tài khoản. Clawd idle được thấy trên EXE có nguồn tài sản local. Chưa có ảnh riêng từng trạng thái hoạt ảnh.

## Hiệu năng

Trên ZIP cuối, phép đo giao diện lấy khoảng thời gian từ click đến lúc control xuất hiện. Model/Effort lần lượt là 36/44 ms ở Claude Code và 30/30 ms ở Antigravity. Chuyển Claude → Antigravity mất 3.459 ms, gồm nạp phiên qua ACP. IPC kiểm tra trạng thái nhà cung cấp ghi nhận 766 ms và 196 ms cho Claude Code, 4.123 ms và 3.878 ms cho Antigravity. Đối chiếu thủ công Vilao trả về sau 197 ms. Các số này là mẫu đơn lẻ gồm thời gian SDK và IPC. Sau làm mới lại, hai nhóm và bốn cửa sổ quota khớp toàn bộ với CLI.

So sánh khởi động dùng hai bản ZIP đã giải nén dưới cùng thư mục thử, cùng máy, cùng workspace và cùng cấu hình CLI tối thiểu. Đảo thứ tự mỗi cặp. Mỗi nhóm ba lần, đo đến khi hiện Prompt. Hồ sơ mới không đồng nghĩa với đĩa mất cache.

| Chỉ số | RC2 | RC3 |
|---|---:|---:|
| Khởi động với hồ sơ mới, trung vị | 1.801 ms | 1.857 ms |
| Mở lại cùng hồ sơ, trung vị | 1.763 ms | 1.835 ms |
| Working set cộng các tiến trình, khoảng | 419–425 MiB | 428–435 MiB |
| CPU mẫu, khoảng | 0,45–1,11% | 0,41–1,22% |

Không so p95 khi mỗi nhóm chỉ có ba lần. RC3 chậm hơn 56 và 72 ms ở hai trung vị cục bộ. Kết quả chạy RC2 từ vị trí cài sẵn khác biệt rõ nên không được dùng làm mốc. Cấu hình benchmark vô hiệu nguồn tài khoản để không tạo dồn request. Trong GUI bình thường, lịch chỉ làm mới runtime đang xem, năm phút mặc định, kiểm tra lại khi quay lại và khi hoàn tất lượt. Main process chặn yêu cầu tài khoản trong 30 giây sau lần trước, kể cả khi bấm Refresh.

Bài đo SQLite dùng 100 ghi chú, 100 lượt cục bộ và 200 phép đo sau làm nóng. Retrieval p50/p95 6,223/7,222 ms, dựng context 3,267/3,774 ms, tăng 253.952 byte sau checkpoint. RC2 tham chiếu lần lượt 6,228/7,345 ms và 3,358/3,524 ms. Không kết luận tăng hiệu năng từ các chênh lệch nhỏ này.

## Phạm vi kỹ thuật

- `Controls.tsx`, `RuntimeSelector.tsx`, `ui.tsx`, `AgyView.tsx`, `runtime.css` dùng chung model, effort và token màu. `Messages`, Sessions và panel giữ nguồn gốc runtime. Clawd chỉ xuất hiện ở Claude Code.
- `agy.ts` xác nhận model và effort qua ACP, lưu mức theo từng model trong metadata phiên. Native terminal truyền model và các giá trị effort đã được CLI công bố.
- `provider-usage.ts`, `ProviderUsage.tsx`, `main.ts` và preload dùng một IPC chỉ nhận workspace, runtime và cấu hình nhịp refresh. IPC giữ nguyên kiểm tra sender và dự án hợp lệ. Không đọc credential từ ứng dụng khác, không đổi MCP hay thực hiện prompt để làm mới số dư.
- `UsageCenter.tsx` mở rộng trang hiện có. Mô hình dữ liệu báo cáo và CSV/JSON không thêm account hoặc quota. SQLite giữ schema 2. Trường effort đa model là bổ sung trong preference của phiên native. RC2 có thể bỏ qua trường này khi rollback.
