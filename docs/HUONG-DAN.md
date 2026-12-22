# ClaudeBase 1.2 trên Windows

Nếu bản cũ đang chạy, hãy lưu nội dung chưa gửi, đợi tác vụ đang chạy hoàn tất rồi đóng cửa sổ cũ. Mở ClaudeBase.exe trong thư mục ClaudeBase-1.2. Hai bản dùng chung cấu hình và lịch sử Claude Code.

## Mở panel bên phải

Chọn thư mục dự án đáng tin cậy rồi bấm **Panels** ở góc trên bên phải. Dấu **+** mở thêm tab. Kéo cạnh trái để thay đổi chiều rộng. Nút hình hai cột ẩn hoặc hiện panel.

| Tab | Cách dùng |
| --- | --- |
| Files | Mở cây thư mục, xem trước tệp văn bản, bấm kẹp giấy để thêm đường dẫn vào ô chat hoặc bấm mũi tên để mở trong trình soạn thảo. |
| Browser | Nhập địa chỉ HTTPS hoặc máy chủ nội bộ, ví dụ localhost:5173. Khi gặp lỗi hãy kiểm tra máy chủ rồi bấm Retry. Biểu tượng ngôi nhà đóng trang hiện tại và xóa lịch sử điều hướng trong tab. |
| Terminal | Dùng PowerShell trong thư mục dự án. Đổi tab vẫn giữ tiến trình. Đóng tab sẽ dừng shell và các tiến trình con do nó quản lý. |
| Claude Code terminal | Mở một phiên Claude Code tương tác riêng. Muốn tiếp tục phiên chat đang chọn trong cửa sổ ngoài, bấm biểu tượng terminal cạnh Review. |
| Review | Chọn tệp để xem Git diff. Ask Claude soạn sẵn yêu cầu đánh giá thay đổi. Kiểm tra nội dung rồi nhấn Enter để gửi. |

## Điều khiển Claude Code

- **Clawd** đứng ở viền trên bên phải ô nhập. Bấm khi rảnh để xem phản ứng gốc. Bật hoặc ẩn trong Settings → Appearance. Xem [hướng dẫn dùng bản clone riêng](CLAWD.md) khi chuyển sang máy khác.

- **Model** hiển thị mã model từ cấu hình Claude Code và thông tin CLI trả về. Di chuột lên tên bị rút gọn hoặc mở danh sách để xem đầy đủ. Chọn CLI default để tiếp tục dùng cấu hình hiện tại.
- **Effort** điều chỉnh mức xử lý của phiên. Kéo thanh trượt, bấm vào nhãn hoặc dùng phím mũi tên. Mức chọn nằm phía trên. Default dùng mặc định của CLI. Các mức còn lại phụ thuộc vào thông tin Claude Code trả về. Lần đầu mở có thể cần vài giây để kiểm tra cấu hình mà không gửi prompt. Trong cùng cửa sổ, chọn Ultracode → On rồi bấm Apply to session. Claude Code có thể giới hạn mức xử lý theo model hoặc chính sách. Ultracode cần workflows và model hỗ trợ xhigh. Chế độ này có thể tốn nhiều token hơn.
- **Ask before edits → Full access** yêu cầu xác nhận trước khi bỏ qua các hộp thoại cấp quyền thông thường. Claude Code có thể chạy lệnh và sửa hoặc xóa tệp bên ngoài dự án bằng quyền của tài khoản Windows hiện tại. Chỉ bật trong môi trường cô lập mà bạn tin cậy. Đổi phiên, đổi dự án hoặc khởi động lại sẽ đặt lại chế độ.
- Gõ **/** để xem gợi ý, dùng phím mũi tên và Tab để chèn. Bấm biểu tượng **/** để lọc lệnh và skill. Lệnh tương tác mở tab Claude Code terminal. Khi CLI đã sẵn sàng, bấm Insert rồi kiểm tra trước khi nhấn Enter.
- Dán ảnh với **Ctrl+V** trong ô chat, kéo ảnh vào cửa sổ hoặc chọn biểu tượng ảnh. Dùng **Shift+Enter** để xuống dòng và **Enter** để gửi.
