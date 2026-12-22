# ClaudeBase 1.3 · Đo hiệu năng

Ngày 22/12/2026, Windows x64, Claude Code 2.1.355, Electron 45.8.2 và SDK 0.3.355. Mỗi cặp số lần lượt là lần mở đầu và lần mở lại cùng hồ sơ. Mỗi phép thử mở một tiến trình mới. Không xóa bộ đệm Windows. Mẫu nhỏ, dùng để truy nguyên độ trễ và kiểm tra hồi quy.

## Kết quả

| Chỉ số | 1.2 ban đầu | 1.2 đo lại | 1.3 | CLI trực tiếp cùng đợt 1.3 |
| --- | ---: | ---: | ---: | ---: |
| Khởi động đến khi có ô nhập, ms | 1434 / 1263 | 1978 / 1782 | 2053 / 1763 | — |
| Khởi tạo CLI trực tiếp đến init, ms | — | — | — | 2630 / 2645 |
| Enter đến lệnh gọi spawn của trình giám sát, ms | 1182 / 1179 | 1207 / 1205 | 7 / 7 | — |
| Đến khi máy chủ nhận yêu cầu, ms | 3244 / 3232 | 3874 / 3835 | 2747 / 2657 | 2652 / 2659 |
| Đến văn bản đầu tiên, ms | 3252 / 3239 | 3891 / 3852 | 2765 / 2674 | 2666 / 2676 |
| Cập nhật quan sát được trên 80 khối | 41 / 41 | 40 / 41 | 79 / 79 | 80 / 80 |
| P95 khoảng cách cập nhật, ms | 64 / 63 | 95 / 63 | 34 / 34 | 32 / 32 |
| P95 nhập khi phát, ms | 10 / 10 | 9 / 9 | 10 / 11 | — |
| Mở phiên 1.200 bản ghi, ms | 169 / 225 | 170 / 164 | 193 / 195 | — |
| Chuyển sang phiên khác cùng kích thước, ms | 145 / 150 | 151 / 154 | 87 / 88 | — |
| Quay lại phiên trong bộ nhớ, ms | 65 / 64 | 63 / 68 | 79 / 79 | — |
| RAM khi chờ, MiB | 396 / 398 | 401 / 397 | 397 / 392 | Tiến trình đã thoát |
| CPU khi chờ, % | 0,03 / 0,02 | 0,54 / 0,04 | 0,06 / 0,03 | — |
| RAM khi phát, MiB | 482 / 482 | 477 / 488 | 489 / 488 | 107 / 107 |
| CPU khi phát, % | 1,74 / 1,63 | 1,23 / 1,76 | 1,90 / 1,77 | 0 / 6,2 trên một lõi |
| Hai Explore đồng thời, MiB | 512 | 489 | 518 | — |
| P95 nhập trong kịch bản nhóm, ms | 10 | 46 | 11 | — |
| Browser, MiB | 623 | 632 | 642 | — |
| Browser + Terminal, MiB | 626 | 633 | 645 | — |

CLI trực tiếp cũng chậm hơn giữa hai đợt. Lần đầu ghi nhận 2.061 / 1.980 ms đến văn bản, sau đó 2.656 / 2.599 ms trong đợt đo lại 1.2. Vì vậy dùng thêm cùng kịch bản 1.2 ngay sau khi đo 1.3. Trong cặp gần nhau, độ trễ trung bình đến văn bản giảm từ 3.871,5 còn 2.719,5 ms, khoảng 30%. Khi so với mẫu ban đầu, độ trễ giảm khoảng 16%. Không có bằng chứng cải thiện thời gian khởi động, mở lịch sử lần đầu, nhập đơn hoặc bộ nhớ. Một số lần đo chậm hơn, đặc biệt khi quay lại phiên đã lưu trong bộ nhớ.

## Nguyên nhân và cách đo

Tra cứu UUID vừa tạo bằng getSessionInfo có thể buộc SDK dò các worktree khi không tìm thấy. Việc này chiếm hơn một giây trước lệnh gọi spawn. Bản mới chỉ tra cứu transcript khi resume. Mốc 7 ms ghi nhận lúc ứng dụng yêu cầu mở tiến trình, chưa tính thời gian Windows thực sự khởi chạy hoặc CLI khởi tạo. CLI trực tiếp tính thời gian từ trước spawn tới khi nhận delta đầu tiên. GUI tính từ sự kiện Enter đến khi văn bản thay đổi trong DOM.

Các cập nhật phát trực tiếp gộp theo khung hình, hiển thị văn bản rồi kết xuất Markdown khi nhận đủ khối. Một worker tái sử dụng transcript gần nhất trong 15 giây. Giao diện nạp tối đa 60 tin gốc mỗi trang, nạp nội dung công cụ khi mở và nạp terminal khi dùng. Git chạy theo sự kiện. Không duy trì tiến trình suy luận khi rảnh.

Chạy từ thư mục mã nguồn sau npm ci và npm run package.

```powershell
node tests/bench.mjs release/ClaudeBase-1.3/ClaudeBase.exe .test/repeat.json
```

Bộ thử dùng cùng CLI, model ID claude-sonnet-4-6, dự án Git tạm Orbit, prompt “Report progress for the benchmark.” và dịch vụ SSE xác định trên loopback. Mỗi lượt thường có đúng một yêu cầu. Không gọi dịch vụ suy luận ngoài. Tình huống nhóm trả về hai khối Agent, CLI tự chạy hai Explore. Cả hai phiên bản có năm yêu cầu trong ca nhóm. Mẫu gõ dùng 12 lần nhấn phím tự động. Độ trễ chuyển phiên gồm thao tác nhấp và hai khung hình. CPU và RAM GUI cộng các tiến trình Electron qua getAppMetrics, có thể đếm lặp trang dùng chung và không bao gồm cây Claude hoặc PowerShell bên ngoài. Có 4 tiến trình Electron và 1 webContents khi chờ, 5 và 2 khi mở Browser, giữ nguyên khi thêm Terminal. CPU CLI lấy mẫu 500 ms theo một lõi, không so trực tiếp với tỷ lệ CPU của Electron. CLI print kết thúc sau lượt, không có giao diện chuyển phiên hoặc nhập tiếp khi phát.

Dữ liệu thô nằm ở [1.2](measurements/1.2.json), [1.2 đo lại](measurements/1.2-repeat.json) và [1.3](measurements/1.3.json).
