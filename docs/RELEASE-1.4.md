# ClaudeBase 1.4 cho Windows x64

Kiểm tra trên Windows ngày 22/12/2026 với Claude Code 2.1.355, SDK 0.3.355, Electron 45.8.2 và Node 26.13.1. [Hướng dẫn](HUONG-DAN.md) · [Tài sản Clawd](CLAWD.md) · [Giấy phép](THIRD-PARTY.md) · [Kết quả lịch sử 1.3](VERIFICATION.md)

## Thay đổi chính

- **Một Clawd ở ô nhập.** Trước đây trình đọc chỉ thử một đường dẫn và ẩn linh vật khi thiếu dữ liệu. Bản này kiểm tra ba vị trí và cho chọn lại tệp từ giao diện. Đã sửa lỗi truy cập phần tử đã tháo khi đổi phiên. Khi rảnh, Chromium chạy dải hình đi bộ ở tốc độ gốc, không cập nhật React theo khung hình. Khi Windows thu nhỏ cửa sổ, ứng dụng dừng hoạt ảnh ngay cả khi Chromium vẫn báo trang đang hiển thị.
- **Model và Context.** Hai bảng nhỏ mở ngay cạnh nút bấm. Model giữ nguyên ID khi gửi. Context đọc dữ liệu cửa sổ của CLI, tách biệt với tổng token của phiên. Từ bản CLI đã kiểm tra, chỉ dùng chế độ summary trên tiến trình hiện có, tối đa 350 ms sau khi có kết quả. Với bản cũ, dùng số liệu có sẵn hoặc lệnh /context. Nén thủ công cần xác nhận.
- **Files.** Một bộ theo dõi cho tab Files trong dự án đang chọn. Gom sự kiện trong 180 ms và xử lý chậm nhất sau khoảng 950 ms khi thay đổi liên tục. Đọc lại thư mục liên quan và tệp xem trước. Dùng định danh tệp trên ổ đĩa để theo dõi đổi tên. Git đọc theo đường dẫn, gộp kết quả vào trạng thái chưa commit. Đọc lại toàn bộ trạng thái khi đổi HEAD, index, quy tắc Git, lô lớn hoặc yêu cầu làm mới. Review giữ ba phạm vi riêng.
- **Hội thoại.** Bỏ avatar, tên và Raw ở đầu câu trả lời. Thu gọn công cụ và Agent Team khi kết thúc. Giữ câu trả lời, thông báo quan trọng và số lỗi. Nút sao chép dưới câu trả lời dùng cầu nối ghi clipboard giới hạn cho cửa sổ chính. Reply tạo đoạn trích có thể bỏ trước khi gửi. KaTeX kết xuất MathML cục bộ khi cần.

## Kết quả hồi quy

| Phạm vi | Kết quả quan sát |
| --- | --- |
| Mã nguồn và CLI | TypeScript qua, 28/28 kiểm thử qua, không bỏ qua. Lượt có Write và phản hồi nhận đúng hai yêu cầu /v1/messages. Có số liệu ngữ cảnh, không phát sinh yêu cầu đếm token. |
| Clawd | EXE có đúng một linh vật chính. Kiểm tra di chuyển hai chiều, chạm, giảm chuyển động, thu nhỏ và khôi phục, xin phép, laptop, dừng và hai lần đổi màu 700 ms. Kiểm tra tự động 25 sprite, 1.093 khung và 26 clip với hai bảng màu. Kiểm tra thêm hồ sơ thiếu tài sản và chọn lại nguồn. |
| Điều khiển | Model mở không lớp phủ, điều hướng phím, CLI default, ID tùy chọn. Effort ẩn mức không hỗ trợ, kéo, bấm, phím và Ultracode. Full access yêu cầu xác nhận riêng. /compact có hủy và thực thi trong phiên thử với sự kiện compact_boundary. |
| Files và Git | Tạo tệp từ CLI và ứng dụng ngoài, sửa +2 −1, xóa −2, đổi tên theo Git, thư mục thu gọn, nhị phân, lưu thay thế, đổi tên thư mục đang mở, di chuyển tệp đang chọn, 65 tệp tạo liên tiếp, giữ vị trí cuộn, đổi dự án ngoài Git, đóng tab và dừng theo dõi. |
| Trò chuyện | Khoảng cách 6 px trước chân câu trả lời. Kiểm tra Markdown, bảng, tô màu mã, công thức, vị trí Copy và nội dung gửi tới hàm ghi clipboard. Reply giữ mã nội dòng, mã nhiều dòng, TeX của công thức trọn vẹn và nội dung ô bảng. Kiểm tra đoạn trích và câu hỏi thực sự tới CLI sau khi gửi. |
| Tiến trình | Yêu cầu cấp quyền vẫn hiện. Khi từ chối Write, tệp không được tạo và có cảnh báo một lỗi công cụ. Có trạng thái Failed khi máy chủ trả 401 và Stopped khi ngắt. Hai Explore khởi chạy qua CLI, xác minh running và completed sau khi mở phần hoạt động. |
| Chức năng cũ | Khôi phục phiên, đổi tên, tìm kiếm, ảnh dán và kéo thả qua sự kiện Chromium, chọn nhiều ảnh, truyền byte và dọn ảnh, mở liên kết, menu tệp, Review, PowerShell, Claude terminal, di chuyển và đóng tab, Settings sáng và tối. Browser có kiểm tra localhost, HTTPS, điều hướng, lỗi và Retry. |

## Đo hiệu năng

Cùng bộ đo tests/bench.mjs, cùng máy, EXE đóng gói, hai lần mỗi bản. CLI thật nối máy chủ thử cục bộ phát 80 khối SSE, ID claude-sonnet-4-6, hai lịch sử mỗi phiên 1.200 bản ghi. Mỗi cặp là hai lần chạy theo thứ tự. CPU cộng tỷ lệ của các tiến trình Electron, MiB cộng working set nên có tính trùng trang dùng chung. Khoảng phát và độ trễ nhập là phân vị 95 trong từng lượt.

| Chỉ số | 1.3 đo lại | 1.4 |
| --- | --- | --- |
| Mở tới ô nhập, ms | 1.848 / 1.763 | 1.506 / 1.261 |
| CPU rảnh, % | 0,26 / 0,02 | 0,66 / 0,36 |
| Bộ nhớ rảnh, MiB | 396 / 390 | 400 / 397 |
| Mở lịch sử, ms | 230 / 175 | 191 / 183 |
| Đổi phiên, ms | 83 / 83 | 78 / 84 |
| Quay lại phiên đã mở, ms | 79 / 88 | 72 / 71 |
| CLI trực tiếp tới chữ đầu, ms | 2.608 / 2.651 | 2.139 / 2.031 |
| Giao diện tới chữ đầu, ms | 2.628 / 2.609 | 2.210 / 2.138 |
| Khoảng phát p95, ms | 34 / 34 | 34 / 34 |
| Nhập p95, ms | 9 / 13 | 14 / 9 |
| CPU khi phát, % | 1,90 / 1,74 | 2,55 / 1,80 |
| Bộ nhớ lúc phát, MiB | 489 / 484 | 487 / 480 |
| Yêu cầu mỗi lượt thường | 1 / 1 | 1 / 1 |

[Dữ liệu 1.3 trước khi sửa](measurements/1.3-refinement.json) · [Đo lại 1.3](measurements/1.3-recheck.json) · [Bản 1.4](measurements/1.4.json) · [Files khi giảm chuyển động](measurements/files-1.4.json)

Lần đo 1.3 ban đầu mở trong 960 / 973 ms và dùng 563 / 556 MiB lúc rảnh. Khi đo lại cùng EXE, cả thời gian mở và bộ nhớ đều khác đáng kể. Thời gian của CLI trực tiếp cũng thay đổi. Vì vậy các con số chưa chứng minh ứng dụng khởi động hoặc trả lời nhanh hơn. CPU lúc rảnh cao hơn khi Clawd di chuyển. Phép đo riêng mở Files với chế độ giảm chuyển động ghi nhận khoảng 0,02% CPU trong ba giây yên tĩnh, không phát sinh thêm lô sự kiện. Chưa đo dài hạn về pin hoặc tải ổ đĩa mạng.

## Giới hạn và phần chưa xác minh

- Bản portable chưa ký số. Phải giải nén đủ thư mục. Theo NOTICE của Claude Pet, cả hai ZIP không kèm hình hoặc dữ liệu chuyển động. Cần bản tài sản được phép dùng, đúng mã băm. Kiểm tra dữ liệu của toàn bộ khung không thay thế việc xem thủ công từng chuyển động trong mọi điều kiện.
- Các thử nghiệm AI lần này dùng CLI thật với máy chủ mô phỏng trong hồ sơ riêng. Không xác minh lại chất lượng suy luận, thị giác, giá, khả năng Ultracode hoặc hạn mức của nhà cung cấp thật. Không thay đổi cấu hình đăng nhập. Kiểm thử tự động thay thế hộp thoại chọn tệp, xác nhận và đầu ghi clipboard để giữ nguyên clipboard của người dùng.
- CLI có thể chỉ báo một phần số liệu. Dung lượng khả dụng loại trừ phần dự phòng nếu CLI tách riêng. Không tự tách token của tệp, kết quả công cụ và hội thoại khi thiếu thông tin. Thông tin nén chỉ có cho sự kiện đã quan sát. Sau khi mở lại, chờ báo cáo mới. Trạng thái mở rộng lưu trong bộ nhớ phiên. Lịch sử không có kết quả cuối chỉ dùng nhãn Activity.
- Mỗi lần trích dẫn lấy một vùng trong một phản hồi. Công thức TeX có dấu đô la dùng nguồn gốc khi xác định được toàn biểu thức. Vùng chọn một phần hoặc hỗn hợp dùng văn bản trình duyệt cung cấp. Chưa thử mọi cú pháp toán học, trình đọc màn hình hay mọi mức DPI.
- Nếu hệ thống tệp không gửi sự kiện, hãy dùng Refresh. Định danh có thể thay đổi khi sao chép qua ổ đĩa, đổi tên trong nhiều lô, thư mục quá lớn hoặc dùng liên kết. Hiển thị tối đa 2.000 mục mỗi thư mục. Số dòng có thể thiếu đối với tệp nhạy cảm, nhị phân, quá lớn hoặc vượt giới hạn đọc. Git có thể báo cặp xóa và thêm cho tệp đổi tên chưa stage. Không quy mọi thay đổi trong khoảng thời gian một lượt cho Claude.
