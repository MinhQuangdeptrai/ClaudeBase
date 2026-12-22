# ClaudeBase 1.4 trên Windows

Nếu bản cũ đang chạy, hãy lưu nội dung chưa gửi, đợi tác vụ đang chạy hoàn tất rồi đóng cửa sổ cũ. Mở ClaudeBase.exe trong thư mục ClaudeBase-1.4. Hai bản dùng chung cấu hình và lịch sử Claude Code.

## Đọc và trả lời

- Bấm **Worked for** để xem lại công cụ, đầu vào, kết quả và hoạt động của Agent Team. Số lỗi vẫn hiện khi thu gọn. Lịch sử thiếu thông tin kết thúc chỉ hiện **Activity**.
- Chọn một đoạn trả lời rồi bấm **Reply**. Đoạn trích sẽ nằm trên ô nhập. Nút × xóa đoạn trích. Gõ câu hỏi và nhấn Enter để gửi trong cùng phiên. Nút sao chép dưới câu trả lời giữ Markdown.
- Bấm vòng tròn cạnh số token trên thanh trạng thái để xem số liệu gần nhất từ CLI. Dấu gạch ngang hoặc **Unavailable** nghĩa là chưa có dữ liệu. **Compact now** chỉ dùng được khi phiên đã lưu và đang rảnh, ô nhập trống và CLI hỗ trợ. Bấm **Run /compact** để xác nhận. Thao tác này có thể tốn token.
- Khi mở tab **Files**, thay đổi được cập nhật tự động. M là sửa, U là tệp mới chưa được Git theo dõi, D là xóa và R là đổi tên đã được Git nhận diện. Các con số là phần thay đổi chưa commit. Nhấn nút làm mới nếu ổ đĩa không gửi thông báo.

## Mở panel bên phải

Chọn thư mục dự án đáng tin cậy rồi bấm **Panels** ở góc trên bên phải. Dấu **+** mở thêm tab. Kéo cạnh trái để thay đổi chiều rộng. Nút hình hai cột ẩn hoặc hiện panel.

| Tab | Cách dùng |
| --- | --- |
| Files | Mở cây thư mục, xem trước tệp văn bản, bấm kẹp giấy để thêm đường dẫn vào ô chat hoặc bấm mũi tên để mở trong trình soạn thảo. |
| Browser | Nhập địa chỉ HTTPS hoặc máy chủ nội bộ, ví dụ localhost:5173. Khi gặp lỗi hãy kiểm tra máy chủ rồi bấm Retry. Biểu tượng ngôi nhà đóng trang hiện tại và xóa lịch sử điều hướng trong tab. |
| Terminal | Dùng PowerShell trong thư mục dự án. Đổi tab vẫn giữ tiến trình. Khi đóng, chọn Keep running để giữ tiến trình hoặc Stop terminal để dừng cả cây tiến trình. |
| Claude Code terminal | Mở một phiên Claude Code tương tác riêng. Muốn tiếp tục phiên chat đang chọn trong cửa sổ ngoài, bấm biểu tượng terminal cạnh Review. |
| Review | Chọn Uncommitted, Branch hoặc Last turn rồi bấm vào tệp để xem diff. Last turn có thể bao gồm thay đổi của người khác trong cùng khoảng thời gian. Ask Claude soạn sẵn yêu cầu đánh giá thay đổi. Kiểm tra nội dung rồi nhấn Enter để gửi. |

## Điều khiển Claude Code

- **Clawd** đi dọc viền trên ô nhập lúc rảnh, mở laptop khi CLI bắt đầu công việc. Bấm khi rảnh để xem phản ứng gốc. Bật hoặc ẩn trong Settings → Clawd. Xem [hướng dẫn dùng bản clone riêng](CLAWD.md) khi chuyển sang máy khác.

- **Model** hiển thị mã model từ cấu hình Claude Code và thông tin CLI trả về. Di chuột lên tên bị rút gọn hoặc mở danh sách để xem đầy đủ. Chọn CLI default để tiếp tục dùng cấu hình hiện tại.
- **Effort** điều chỉnh mức xử lý của phiên. Kéo thanh trượt, bấm vào nhãn hoặc dùng phím mũi tên. Mức chọn nằm phía trên. Default dùng mặc định của CLI. Các mức còn lại phụ thuộc vào thông tin Claude Code trả về. Lần đầu mở có thể cần vài giây để kiểm tra cấu hình mà không gửi prompt. Thay đổi được lưu ngay cho lượt tiếp theo. Bật hoặc tắt Ultracode bằng công tắc riêng. Claude Code có thể giới hạn mức xử lý theo model hoặc chính sách. Ultracode cần workflows và model hỗ trợ xhigh. Chế độ này có thể tốn nhiều token hơn.
- **Ask before edits → Full access** yêu cầu xác nhận trước khi bỏ qua các hộp thoại cấp quyền thông thường. Claude Code có thể chạy lệnh và sửa hoặc xóa tệp bên ngoài dự án bằng quyền của tài khoản Windows hiện tại. Chỉ bật trong môi trường cô lập mà bạn tin cậy. Đổi phiên, đổi dự án hoặc khởi động lại sẽ đặt lại chế độ.
- Gõ **/** để xem gợi ý, dùng phím mũi tên và Tab để chèn. Bấm biểu tượng **/** để lọc lệnh và skill. Lệnh tương tác mở tab Claude Code terminal. Khi CLI đã sẵn sàng, bấm Insert rồi kiểm tra trước khi nhấn Enter.
- Dán ảnh với **Ctrl+V** trong ô chat, kéo ảnh vào cửa sổ hoặc chọn biểu tượng ảnh. Dùng **Shift+Enter** để xuống dòng và **Enter** để gửi.
- Nhấp phải đường dẫn trong hội thoại, Files hoặc Review để mở menu tệp. Mở Settings → Advanced → Assistant output để xem văn bản gốc đã che thông tin nhạy cảm.
- Chọn **Settings → General** để mở liên kết web bằng trình duyệt mặc định. **Performance** hiển thị mức sử dụng tài nguyên của Electron.
- **MCP Servers → Show Computer Use panel** chỉ hiển thị trạng thái DeskDive do CLI ghi nhận. Máy sẽ không tự tải hoặc cấp quyền. Xác nhận, xem màn hình và lấy lại quyền thao tác trực tiếp trong DeskDive.
- Xem [kết quả kiểm thử và giới hạn](RELEASE-1.4.md) để hiểu điều kiện phục hồi ảnh, thống kê và so sánh Git.
