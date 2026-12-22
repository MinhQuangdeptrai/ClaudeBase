# Clawd trong ClaudeBase

ClaudeBase đọc bộ hiển thị có sẵn từ [Clawd Buddy 1.4.0](https://github.com/zhanbodev/clawd-buddy/tree/78673f1773552ab794487c1e5df30bd325b1f6bb) của zhanbodev. Bản tham chiếu này không có tệp giấy phép cho phép phân phối lại. Hai gói ZIP chỉ chứa mã tích hợp của ClaudeBase. Không cài plugin vào Claude Code.

Máy phát triển đã có bản clone tại `%LOCALAPPDATA%\ClaudeBase\clawd-buddy`. Nếu chuyển sang máy khác, có thể dùng bản clone của chính bạn ở vị trí đó hoặc trong thư mục `clawd-buddy` cạnh ClaudeBase.exe. Với thư mục đích mới, có thể dùng PowerShell như sau.

```powershell
$folder = Join-Path $env:LOCALAPPDATA 'ClaudeBase\clawd-buddy'
git clone https://github.com/zhanbodev/clawd-buddy.git $folder
git -C $folder checkout --detach 78673f1773552ab794487c1e5df30bd325b1f6bb
```

Khởi động lại ứng dụng. Trong **Settings → Appearance**, chọn **Show Clawd above the prompt** để hiện hoặc ẩn. Tùy chọn được lưu trên máy. Khi thiếu tệp hoặc nội dung không khớp phiên bản đã kiểm tra, khung chat và Effort vẫn dùng được.

## Phạm vi tích hợp

ClaudeBase dùng chế độ desktop có sẵn với khung cảnh tắt, tương đương `/clawd scene off`. Mã gốc tự chọn hình, chuyển động, thời gian và chú thích theo [các hook của Clawd Buddy](https://github.com/zhanbodev/clawd-buddy/blob/78673f1773552ab794487c1e5df30bd325b1f6bb/hooks/register.js). Nhấp trái gửi cùng tín hiệu như ở giao diện terminal của kho gốc.

| Tình huống | Hành vi gốc |
| --- | --- |
| Chờ | Đứng ở viền trên bên phải, chớp mắt và nhìn hai bên. |
| Nhấp trái khi rảnh | Nhảy, giơ tay, nháy mắt và đảo mắt. Trong khi làm việc hoặc ăn mừng, Clawd bỏ qua thao tác này. |
| CLI bắt đầu lượt | Chuyển sang suy nghĩ và kết thúc phản ứng trước đó. |
| Read | Đọc tài liệu. |
| Edit, Write, NotebookEdit | Gõ trên máy tính và hiện bong bóng mã. |
| Bash | Chạy. |
| Grep, Glob, WebSearch, WebFetch | Tìm kiếm bằng kính lúp. |
| Công cụ khác hoặc sau 3 giây không có lời gọi mới | Trở về tư thế suy nghĩ. |
| Hoàn tất | Lượt kéo dài ít nhất 5 giây được ăn mừng ngẫu nhiên bằng tiệc hoặc pháo hoa trong 30 khung hình. Lượt ngắn trở về chờ. |
| Dừng hoặc lỗi | Hủy trạng thái làm việc. |

Thành phần chỉ nhận sự kiện của phiên đang xem. Mỗi lần rời phiên, bộ hiển thị và đồng hồ được giải phóng. Khi quay lại lượt đang chạy, ứng dụng truyền thời điểm bắt đầu và thông tin công cụ gần nhất. Lịch sử cũ không phát lại hoạt ảnh. Chú thích đọc và sửa chỉ nhận tên tệp. Không truyền nội dung chat, đối số công cụ đầy đủ hay khóa tài khoản. Mức Effort và Ultracode không đi qua thành phần này.

Kho gốc còn có cảnh thành phố theo giờ với câu cá, gõ máy, chăm cây và ngủ, trò chơi chạy, nghe nhạc trên macOS, gợi ý lệnh và chat phụ có model riêng. Các chế độ này nằm ngoài phần hiển thị Clawd đơn lẻ trên viền khung nhập. ClaudeBase không mở chat phụ, thu âm hay đăng ký lệnh của mod. Mô-đun hiển thị chạy trong Web Worker riêng, chỉ nạp ba tệp theo mã kiểm tra SHA-256. Hai tệp cho cảnh và trò chơi là các import tĩnh bắt buộc của bộ hiển thị gốc.
