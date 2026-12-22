# Nghiệm thu hiệu năng ClaudeBase 1.5

## Phương pháp

Máy Windows 11 Home x64 build 26200, AMD Ryzen 9 7945HX, 32 luồng logic, 16.450.084 KiB RAM hệ điều hành báo cáo. EXE portable Windows x64 chạy bằng Electron 45.8.2, JavaScript giao diện minify, Claude Code 2.1.355, SDK 0.3.355. Kiểm tra bản 1.4 cục bộ và bản 1.5 trên cùng máy. Đây là các mẫu ngắn, chưa đủ để suy ra thay đổi có ý nghĩa thống kê. Tải máy, quét tệp Windows và cache hệ điều hành có thể ảnh hưởng cả hai bản.

| Metric | Before | After | Difference | Status |
| --- | ---: | ---: | ---: | --- |
| Cold startup, lần đầu với hồ sơ trống | 1.021 ms | 1.896 ms | +875 ms | Dưới 2 giây trong mẫu, chậm hơn |
| Warm startup, mở lại | 1.013 ms | 1.821 ms | +808 ms | Dưới 2 giây trong mẫu, chậm hơn |
| Idle CPU, Clawd bật, profile độc lập | 0,448% | 0,352% | −0,096 điểm % | Đạt dưới 1% |
| Idle RAM, tổng working set Electron | 571 MiB | 410 MiB | −161 MiB | Chưa đạt 250 MiB |
| Session switching, đã cache | 73 ms | 83,5 ms | +10,5 ms | Đạt dưới 100 ms trong hai lần đo |
| Chuyển sang phiên chưa cache | 85,5 ms | 89,5 ms | +4 ms | Theo dõi |
| Input latency, trung bình p95 từng lượt | 12,5 ms | 10,5 ms | −2 ms | Đạt dưới 50 ms |
| Scroll performance, nhịp rAF | 236,0 Hz | 237,4 Hz | +1,4 Hz | Không có khoảng trống trên 17 ms trong 180 khoảng mỗi bản |
| CLI invocation overhead, Enter → gọi spawn | 8 ms | 7,5 ms | −0,5 ms | Đo tại ứng dụng |
| Thời gian đến văn bản đầu tiên | 2.671 ms | 2.605,5 ms | −65,5 ms | Có cả thời gian khởi tạo CLI và máy chủ cục bộ |
| Markdown formatting, thời gian parse riêng | NOT MEASURED | NOT MEASURED | NOT MEASURED | Performance hiển thị thời gian đến commit, gồm cả React |
| Git refresh latency, trung bình 4 lần | 827,5 ms | 821 ms | −6,5 ms | Từ khi ghi tệp đến khi thấy +1 |
| Background resource usage, CPU thu nhỏ | 0,082% | 0,077% | −0,005 điểm % | Duy trì tiến trình |
| CPU tiến trình GPU khi thu nhỏ | 0,061% | 0,059% | −0,002 điểm % | GPU hardware utilization NOT MEASURED |
| Mascot animation overhead, chênh lệch CPU bật và giảm chuyển động | 0,417 điểm % | 0,332 điểm % | −0,085 điểm % | Mẫu đối chiếu toàn ứng dụng |
| Đợt 700 tệp và một tệp ngoài thư mục | 585 ms | 622 ms | +37 ms | Đã thấy tệp mới |
| Cập nhật văn bản thô đang phát | 79 mỗi lượt | 0 | −79 | Đạt |

- `tests/bench.mjs` tạo hai lịch sử 1.200 tin, chạy hai lượt trực tiếp và hai lần mở ứng dụng. Đo khởi động từ trước khi Playwright chạy EXE tới khi có ô nhập. Lần đầu dùng hồ sơ mới, không xóa cache đĩa hệ điều hành. Chuyển phiên tính cả click và hai khung hình. Mỗi lượt thử 12 phím, đo độ trễ điều khiển Playwright. Hai lượt có công cụ Explore trong bài riêng do CLI thực hiện, không gộp vào trung bình chính.
- Cột thời gian văn bản đầu tiên của 1.4 dùng lần cập nhật chữ đầu, 1.5 dùng tín hiệu delta đầu qua IPC. Bản 1.5 cố ý chỉ trình bày sau khi nhận kết quả đầy đủ. Cả hai lần gửi thông thường chỉ có một request fixture mỗi lượt. Không suy diễn độ trễ Vilao từ loopback.
- Tổng RAM gồm bốn tiến trình Electron và trang bộ nhớ dùng chung có thể bị đếm nhiều lần. CLI và công cụ chạy ngoài Electron được tách khỏi số liệu này. CLI trực tiếp trong hai mẫu 1.5 lần lượt là 107 và 108 MiB. Mở Browser tăng số webContents từ một lên hai. Một mẫu CPU của bench ghi −0,12%, là số đọc không hợp lệ của Electron. Dữ liệu gốc được giữ nguyên. Bảng dùng cặp phép đo CPU độc lập từ profile trên cả hai bản. Inspector đánh dấu mẫu âm là không khả dụng.
- `tests/profile.mjs` đo ba cửa sổ 2,4 giây với hoạt ảnh bật, giảm chuyển động và thu nhỏ. Đo cuộn bằng requestAnimationFrame trên trang gần nhất của lịch sử có bảng 140 hàng và code. Tần số callback không chứng minh mọi khung đã được trình bày trên màn hình. Kiểm tra Git gồm bốn tệp đơn và một đợt ghi từ bên ngoài.
- Bản build đo được tạo trước khi chỉnh hiển thị mẫu CPU âm, nhận diện đường dẫn sau slash, điều kiện nhận diện trình cài và dự phòng khối văn bản không có sự kiện kết thúc riêng. Kiểm tra hồi quy cuối dùng bản đóng gói sau các chỉnh sửa.

## Tái hiện

Chạy khi đóng ứng dụng thử nghiệm khác và có dữ liệu Claude Pet hợp lệ trong thư mục người dùng. Dùng bản 1.4 và 1.5 trong hai thư mục riêng. Không ghi đè dữ liệu đo bên dưới.

```powershell
node tests/bench.mjs release/ClaudeBase-1.5/ClaudeBase.exe .test/new-bench.json
node tests/profile.mjs release/ClaudeBase-1.5/ClaudeBase.exe .test/new-profile.json
```

Dữ liệu [bench 1.4](measurements/1.4-before15.json), [bench 1.5](measurements/1.5.json), [profile 1.4](measurements/1.4-profile15.json), [profile 1.5](measurements/1.5-profile15.json).
