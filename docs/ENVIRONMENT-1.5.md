# Đối chiếu môi trường thực thi trên Windows

## Kết quả

Trên máy kiểm tra, lệnh `python --version` trỏ tới bí danh Microsoft Store ở `%LOCALAPPDATA%\Microsoft\WindowsApps\python.exe`. Trình thông dịch đã cài nằm sau nó trong PATH. Node `existsSync` trả false cho điểm chuyển hướng này dù shell vẫn tìm thấy nó. Doctor đối chiếu cả danh sách tệp WindowsApps và chạy thử lệnh phiên bản. Bản 1.5 không đổi PATH, sửa cấu hình Claude, tắt alias, cài Python hay thay đổi lệnh do mô hình sinh.

| Hạng mục | Claude trực tiếp | ClaudeBase |
| --- | --- | --- |
| Claude Code | 2.1.355 | 2.1.355 qua Agent SDK 0.3.355 |
| Công cụ | Bash 5.3.15(2)-release | Cùng phiên bản |
| Thư mục | Orbit tạm, tên cha có khoảng trắng, & và 東京 | Trùng khớp |
| Git | 2.56.1.windows.1 | Trùng khớp |
| Node | v26.13.1 | Trùng khớp |
| Đường dẫn có dấu cách và UTF-8 | Tokyo bằng chữ Nhật và đường dẫn Windows nguyên vẹn | Trùng khớp |
| Python | WindowsApps, lỗi 49 | WindowsApps, lỗi 49 |

Mã thoát Windows là 9009. Git Bash dùng tám bit thấp, tương ứng 49. Đây là lỗi phân giải lệnh ở hệ điều hành. Claude nhận được lỗi của công cụ dù tiến trình CLI sau đó có thể hoàn tất lượt thành công. Không có căn cứ quy mọi lỗi lặp lại cho cùng một nguyên nhân.

## Khắc phục

1. Mở Settings → Environment Doctor → Run diagnostics. Kiểm tra dòng Python, Python Launcher và Alternate Python. Bản thử nghiệm ghi nhận cả `py --version` lẫn `%LOCALAPPDATA%\Python\bin\python.exe --version` đều báo Python 3.15.2. Các dự án cần phiên bản khác nên dùng đúng môi trường của dự án.
2. Có thể yêu cầu Claude dùng đúng trình thông dịch trong dự án hoặc dùng `py` khi tương thích. Kiểm tra phiên bản trước khi chạy tác vụ.
3. Nếu muốn sửa cách máy tính phân giải `python`, tự xem Windows Settings → Apps → Advanced app settings → App execution aliases và thứ tự PATH. Khởi động lại tiến trình cha sau khi thay đổi. Không tắt alias đang hoạt động của Python Launcher.
4. Kiểm tra lại trong Terminal và Doctor. Bản sao báo cáo Doctor loại bỏ các đường dẫn. Không gửi lịch sử, biến môi trường hoặc tệp xác thực khi báo lỗi.

Doctor chạy lệnh phiên bản từ thư mục người dùng và đọc manifest npm bên cạnh shim. Dấu hiệu phụ thuộc từ manifest và thư mục cục bộ chỉ cho biết sự hiện diện. Không chạy script cài đặt dự án. Môi trường shell do hook hoặc profile thay đổi có thể khác môi trường gốc.

## Cách tái hiện

Chạy `node --import tsx tests/compatibility.ts` sau khi build supervisor. Bài thử tạo cấu hình độc lập và máy chủ Messages trên loopback. Cả hai đường chạy dùng cùng model, môi trường, thư mục và chuỗi Bash chỉ đọc. CLI trực tiếp nhận danh sách cho phép Bash dành riêng cho fixture. Engine chỉ chấp thuận lệnh đã biết khi đối chiếu nguyên văn. Bài thử kiểm tra tham số JSON và so sánh toàn bộ nội dung trả về của công cụ. Không chạy mã từ câu trả lời của dịch vụ bên ngoài.

Các bài thử khác kiểm tra ConPTY và stdin/stdout, thoát mã 7, đóng cả cây tiến trình, chấp thuận một lần, từ chối, lỗi xác thực giả lập, phiên UUID, MCP và truyền nhiều ảnh. Bài kiểm tra nâng cấp nhận schema MCP của Manager gồm project, query, status rồi kiểm tra nội dung sau phê duyệt. Dịch vụ Vilao thật, chất lượng câu lệnh do mô hình thật sinh, khả năng nhìn của gateway và MCP bên ngoài môi trường thử vẫn chưa xác minh. Không gửi yêu cầu trả phí để đo hiệu năng.

Tài liệu tham chiếu gồm [CLI reference](https://code.claude.com/docs/en/cli-reference), [Hooks](https://code.claude.com/docs/en/hooks), [Setup](https://code.claude.com/docs/en/setup), trợ giúp CLI tại máy và kiểu dữ liệu SDK đã cài.
