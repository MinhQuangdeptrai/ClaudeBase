# Clawd trong ClaudeBase 1.5

ClaudeBase dùng [Claude Pet của yuyongyan](https://github.com/yuyongyan29-dev/claude-pet/tree/5d1fd93b2ee60621d87c0c50303577df3811fe45) làm nguồn chuyển động. [NOTICE](Claude-Pet-NOTICE.txt) loại trừ nhân vật, hình, dữ liệu điểm ảnh và clip khỏi [giấy phép MIT của mã nguồn](Claude-Pet-LICENSE.txt). Chỉ dùng tài sản nếu bạn có quyền sử dụng. Bản phân phối và ZIP mã nguồn không chứa các tài sản này.

Trên máy đã thiết lập, bản clone ở `%LOCALAPPDATA%\ClaudeBase\claude-pet`. Khi chuyển máy, người có quyền dùng tài sản có thể chuẩn bị bản clone riêng trong PowerShell.

```powershell
git clone https://github.com/yuyongyan29-dev/claude-pet.git "$env:LOCALAPPDATA\ClaudeBase\claude-pet"
git -C "$env:LOCALAPPDATA\ClaudeBase\claude-pet" checkout --detach 5d1fd93b2ee60621d87c0c50303577df3811fe45
```

Trong **Settings → Clawd → Choose local sprites.ts**, chọn tệp ở bản clone hoặc khởi động lại ClaudeBase. Ứng dụng thử đường dẫn đã chọn trong hồ sơ, bản clone trong LocalAppData và cuối cùng là `claude-pet/clawd-pet/hooks/sprites.ts` nằm cạnh EXE. Ứng dụng chỉ đọc hai đối tượng JSON trong `clawd-pet/hooks/sprites.ts` sau khi kiểm tra SHA-256 của tệp đã chuẩn hóa xuống dòng. Không chạy mã trong bản clone, đăng ký hook, hoặc cài mod. Nếu thiếu tệp hay mã băm sai, bấm **Claude Pet unavailable · Locate file** ở viền ô nhập để chọn lại. Không có avatar trong câu trả lời. Có thể tắt hoạt ảnh hoặc ẩn riêng linh vật trong **Settings → Clawd**. Chế độ giảm chuyển động của Windows được ưu tiên.

## Super Clawd

Khi Claude Code xác nhận Ultracode và lượt đang làm việc, một Clawd màu tím dùng bốn laptop. Tám tay và mặt lưng laptop là hình SVG mới của giao diện. Chúng dùng chuyển động CSS theo bước, không phát sinh lệnh, tiến trình hoặc agent. Khi cần cấp quyền, Clawd trở về trạng thái chờ. Khi lượt kết thúc, Clawd tiếp tục hành vi nghỉ. Chế độ Performance và giảm chuyển động dừng hoạt ảnh.

## Liên kết với CLI

| Tín hiệu | Hiển thị |
| --- | --- |
| Không có lượt đang chạy | Đi dọc viền ô nhập bằng clip Walking từ khung 4 ở 19 fps. Khi đến mép, dừng hoặc dùng cử chỉ có sẵn rồi quay lại |
| Khởi tạo lượt thành công | Mở laptop, lặp khung 2–33 ở tốc độ 12 fps |
| Read, Grep, Glob, WebFetch, WebSearch | Nhóm tìm kiếm trong TOOL_BEATS |
| Edit, Write, NotebookEdit, MultiEdit | Nhóm chỉnh sửa |
| Bash, Agent, Task và công cụ khác | Nhóm shell, agent hoặc làm việc. Các phản ứng ngắn theo xác suất sau kết quả, cách nhau ít nhất ba giây |
| Đang xin phép hoặc hỏi | Dừng gõ, vẫy tay |
| Thành công, lỗi hoặc ngắt | Gập laptop và ăn mừng, thất vọng hoặc đứng yên |
| Chạm một, hai đến ba, bốn lần trong chuỗi cách nhau dưới 1,5 giây | Vẫy tay, nhảy, chóng mặt |
| Agent đang chạy | Agent Team dùng chung bộ giải mã và có màu riêng theo vai trò |

**Ultracode** được yêu cầu riêng cho lượt tiếp theo. Chỉ khi CLI báo đã nhận cấu hình lúc khởi tạo và liệt kê Workflow, linh vật mới đổi bảng màu. Điều này không chứng minh nhà cung cấp hỗ trợ mọi tính năng hay đã thực thi workflow. Không suy luận từ nội dung prompt. Mỗi lần chuyển chế độ có một hiệu ứng 700 ms. Sau khi nạp lịch sử, Clawd dùng thông tin xác nhận của tin nhắn trợ lý gần nhất nếu có, đối chiếu bằng mã băm ID phiên và tin nhắn. Những phiên không có bằng chứng dùng màu mặc định. Không áp dụng màu Super cho agent khi thiếu xác nhận riêng.

ClaudeBase giữ Clawd tại viền ô nhập. Các thao tác đi lại toàn màn hình, trò chơi nuôi thú, vật phẩm, mũ, lệnh mod, hệ thống cấp độ và dữ liệu riêng của mod nằm ngoài phạm vi tích hợp. Clawd dừng khi cửa sổ bị thu nhỏ, bị ẩn, khi mở Settings hoặc phóng to panel. Các hoạt ảnh dùng chung thư viện 25 sprite, 26 clip và 1.093 khung, không nhân đôi dữ liệu. Không có API công khai cho từng bước suy luận nội bộ. Hoạt ảnh làm việc dựa vào vòng đời lượt và công cụ quan sát được.
