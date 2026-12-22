# Thành phần và giấy phép của ClaudeBase 1.4

Danh mục nguồn lấy từ package-lock.json và các tệp giấy phép đã cài. Bản Windows có THIRD-PARTY.txt, LICENSE và LICENSES.chromium.html. Danh mục tự động bao gồm cả thư viện phục vụ phát triển. Bản tổng hợp này không thay thế các điều khoản gốc.

| Thành phần | Phiên bản | Điều khoản và phạm vi |
| --- | --- | --- |
| Electron | 45.8.2 | MIT và thông báo Chromium kèm theo |
| Claude Agent SDK | 0.3.355 | Gói chỉ đến README và [điều khoản Anthropic](https://www.anthropic.com/legal/commercial-terms). Claude Code được cài riêng |
| React và React DOM | 19.3.1 | MIT |
| react-markdown, remark-gfm | 10.1.0, 4.0.1 | MIT |
| remark-math, KaTeX | 6.0.0, 0.19.1 | MIT. Dùng MathML của Chromium, không tải phông bên ngoài |
| highlight.js, diff | 11.13.0, 9.0.0 | BSD-3-Clause |
| Lucide React | 1.95.0 | ISC và ghi chú biểu tượng gốc trong LICENSE |
| Inter qua Fontsource | 5.3.2 | SIL OFL 1.1 |
| xterm, addon-fit, node-pty | 6.0.0, 0.11.0, 1.1.0 | MIT. Xem thêm thông báo native và ConPTY trong gói |
| TypeScript, Playwright Core, Sharp | 7.1.2, 1.66.1, 0.35.6 | Apache-2.0, dùng ở khâu phát triển, kiểm thử hoặc xây dựng |
| esbuild, asar, resedit | 0.28.2, 4.3.4, 3.1.1 | MIT, công cụ đóng gói |

[Claude Pet](CLAWD.md) được tích hợp một phần mã MIT. Tệp LICENSE và NOTICE nằm cạnh tài liệu này. Hình, sprite, clip và GIF được loại khỏi cả hai ZIP. Không có mã Clawd Buddy hoặc Hermes trong luồng thực thi.

## DeskDive

Đã đọc [mã nguồn](https://github.com/lymvista/DeskDive/tree/50f0b03a6792bba593bbe6c72013dd4a2f12b6db) và [hướng dẫn tích hợp MCP](https://github.com/lymvista/DeskDive/blob/50f0b03a6792bba593bbe6c72013dd4a2f12b6db/skills/deskdive/SKILL.md). Kho khai báo MIT hoặc Apache-2.0 và có NOTICE riêng. Hướng dẫn ghim phiên bản 0.4.2, yêu cầu xác nhận cho kết nối và kiểm SHA-256 trước khi giải nén. ClaudeBase không tải, cài hoặc phân phối tệp thực thi DeskDive. Chưa xác minh chữ ký hay mã băm của bản nhị phân phát hành. Không có cấu hình AI độc lập hay cấp quyền màn hình.

Khi người dùng đã thiết lập MCP và bật hiển thị, luồng là ClaudeBase → Claude Code CLI → DeskDive MCP. Ứng dụng chỉ quan sát tên máy chủ deskdive và công cụ mcp__deskdive__ do CLI cung cấp. Nút Stop Claude turn ngắt lượt qua CLI. Không suy ra phiên điều khiển đã dừng. Xem trước màn hình, tiếp quản, tạm dừng và dừng phiên gốc vẫn thuộc DeskDive. Chưa thử điều khiển thật.
