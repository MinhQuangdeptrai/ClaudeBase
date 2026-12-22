# Clawd trong ClaudeBase 1.3

ClaudeBase dùng [Claude Pet của yuyongyan](https://github.com/yuyongyan29-dev/claude-pet/tree/5d1fd93b2ee60621d87c0c50303577df3811fe45) làm nguồn chuyển động. [NOTICE](Claude-Pet-NOTICE.txt) loại trừ nhân vật, hình, dữ liệu điểm ảnh và clip khỏi [giấy phép MIT của mã nguồn](Claude-Pet-LICENSE.txt). Chỉ dùng tài sản nếu bạn có quyền sử dụng. Bản phân phối và ZIP mã nguồn không chứa các tài sản này.

Trên máy đã thiết lập, bản clone ở `%LOCALAPPDATA%\ClaudeBase\claude-pet`. Khi chuyển máy, người có quyền dùng tài sản có thể chuẩn bị bản clone riêng trong PowerShell.

```powershell
git clone https://github.com/yuyongyan29-dev/claude-pet.git "$env:LOCALAPPDATA\ClaudeBase\claude-pet"
git -C "$env:LOCALAPPDATA\ClaudeBase\claude-pet" checkout --detach 5d1fd93b2ee60621d87c0c50303577df3811fe45
```

Khởi động lại ClaudeBase. Ứng dụng chỉ đọc hai đối tượng JSON trong `clawd-pet/hooks/sprites.ts` sau khi kiểm tra SHA-256 của tệp đã chuẩn hóa xuống dòng. Không chạy mã trong bản clone, đăng ký hook, hoặc cài mod. Nếu thiếu tệp hay mã băm sai, ứng dụng dùng dấu hiệu ClaudeBase cho avatar và ẩn linh vật trên ô nhập. Có thể tắt hoạt ảnh hoặc ẩn riêng linh vật trong **Settings → Clawd**. Chế độ giảm chuyển động của Windows được ưu tiên.

## Liên kết với CLI

| Tín hiệu | Hiển thị |
| --- | --- |
| Không có lượt đang chạy | Đứng yên, xen kẽ các cử chỉ trong danh sách FLOURISH |
| Khởi tạo lượt thành công | Mở laptop, lặp khung 2–33 ở tốc độ 12 fps |
| Read, Grep, Glob, WebFetch, WebSearch | Nhóm tìm kiếm trong TOOL_BEATS |
| Edit, Write, NotebookEdit, MultiEdit | Nhóm chỉnh sửa |
| Bash, Agent, Task và công cụ khác | Nhóm shell, agent hoặc làm việc. Các phản ứng ngắn theo xác suất sau kết quả, cách nhau ít nhất ba giây |
| Đang xin phép hoặc hỏi | Dừng gõ, vẫy tay |
| Thành công, lỗi hoặc ngắt | Gập laptop và ăn mừng, thất vọng hoặc đứng yên |
| Chạm một, hai đến ba, bốn lần trong chuỗi cách nhau dưới 1,5 giây | Vẫy tay, nhảy, chóng mặt |
| Trả lời đang phát và agent đang chạy | Avatar dùng chung bộ giải mã. Avatar cũ đứng yên |

**Ultracode** được yêu cầu riêng cho lượt tiếp theo. Chỉ khi CLI báo đã nhận cấu hình lúc khởi tạo và liệt kê Workflow, linh vật mới đổi bảng màu. Điều này không chứng minh nhà cung cấp hỗ trợ mọi tính năng hay đã thực thi workflow. Không suy luận từ nội dung prompt. Mỗi lần chuyển chế độ có một hiệu ứng 700 ms. Tên và bảng màu trả lời được khôi phục bằng mã băm của ID phiên và ID tin nhắn lưu trong hồ sơ ứng dụng. Những phiên không có bằng chứng dùng màu mặc định. Không áp dụng màu Super cho agent khi thiếu xác nhận riêng.

ClaudeBase giữ Clawd tại viền ô nhập. Các thao tác đi lại toàn màn hình, trò chơi nuôi thú, vật phẩm, mũ, lệnh mod, hệ thống cấp độ và dữ liệu riêng của mod nằm ngoài phạm vi tích hợp. Các clip tĩnh tại chỗ dùng chung thư viện 25 sprite, 26 clip và 1.093 khung, không nhân đôi dữ liệu. Không có API công khai cho từng bước suy luận nội bộ. Hoạt ảnh làm việc dựa vào vòng đời lượt và công cụ quan sát được.
