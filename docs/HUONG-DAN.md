# ClaudeBase 1.1 trên Windows

Nếu bản 1.0 đang chạy, hãy lưu nội dung chưa gửi, đợi tác vụ đang chạy hoàn tất rồi đóng cửa sổ cũ. Mở ClaudeBase.exe trong thư mục ClaudeBase-1.1. Hai bản dùng chung cấu hình và lịch sử Claude Code.

## Mở panel bên phải

Chọn thư mục dự án đáng tin cậy rồi bấm **Panels** ở góc trên bên phải. Dấu **+** mở thêm tab. Kéo cạnh trái để thay đổi chiều rộng. Nút hình hai cột ẩn hoặc hiện panel.

| Tab | Cách dùng |
| --- | --- |
| Files | Mở cây thư mục, xem trước tệp văn bản, bấm kẹp giấy để thêm đường dẫn vào ô chat hoặc bấm mũi tên để mở trong trình soạn thảo. |
| Browser | Nhập địa chỉ HTTPS hoặc máy chủ nội bộ, ví dụ localhost:5173. Tab này không tự khởi động máy chủ. |
| Terminal | Dùng PowerShell trong thư mục dự án. Đổi tab vẫn giữ tiến trình. Đóng tab sẽ dừng shell và các tiến trình con do nó quản lý. |
| Claude Code terminal | Mở một phiên Claude Code tương tác riêng. Muốn tiếp tục phiên chat đang chọn trong cửa sổ ngoài, bấm biểu tượng terminal cạnh Review. |
| Review | Chọn tệp để xem Git diff. Ask Claude soạn sẵn yêu cầu đánh giá thay đổi. Kiểm tra nội dung rồi nhấn Enter để gửi. |

## Điều khiển Claude Code

- **Model** hiển thị mã model từ cấu hình Claude Code và thông tin CLI trả về. Di chuột lên tên bị rút gọn hoặc mở danh sách để xem đầy đủ. Chọn CLI default để tiếp tục dùng cấu hình hiện tại.
- **Effort** điều chỉnh mức xử lý của phiên. Chọn Default, low, medium, high, xhigh hoặc max. Trong cùng cửa sổ, chọn Ultracode → On rồi bấm Apply to session. Claude Code có thể giới hạn mức xử lý theo model hoặc chính sách. Ultracode cần workflows và model hỗ trợ xhigh. Chế độ này có thể tốn nhiều token hơn.
- **Ask before edits → Full access** yêu cầu xác nhận trước khi bỏ qua các hộp thoại cấp quyền thông thường. Claude Code có thể chạy lệnh và sửa hoặc xóa tệp bên ngoài dự án bằng quyền của tài khoản Windows hiện tại. Chỉ bật trong môi trường cô lập mà bạn tin cậy. Đổi phiên, đổi dự án hoặc khởi động lại sẽ đặt lại chế độ.
- Gõ **/** để xem gợi ý, dùng phím mũi tên và Tab để chèn. Bấm biểu tượng **/** để lọc lệnh và skill. Lệnh tương tác mở tab Claude Code terminal. Khi CLI đã sẵn sàng, bấm Insert rồi kiểm tra trước khi nhấn Enter.
- Dán ảnh với **Ctrl+V** trong ô chat, kéo ảnh vào cửa sổ hoặc chọn biểu tượng ảnh. Dùng **Shift+Enter** để xuống dòng và **Enter** để gửi.
