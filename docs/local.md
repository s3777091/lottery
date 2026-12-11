# Bản local (không đăng nhập, không cloud)

Admin › **Cài đặt local** có hướng dẫn từng bước cho máy mới (Windows và macOS). Dưới đây là bản tóm tắt.

1. Cài Node.js 22 LTS trở lên.
2. Tải mã nguồn: <https://github.com/s3777091/lottery/archive/refs/heads/main.zip>, giải nén ra `C:\` để có thư mục `C:\lottery-main`.
3. Tải video hiệu ứng (Admin › Cài đặt local, bước 4: một file `lottery-media.zip`, đủ 24 video bản 1080p và 2K) và giải nén vào `C:\lottery-media`.
   Thiếu một bản chất lượng cũng không sao: máy cần bản 2K mà chỉ có 1080p (hoặc ngược lại) sẽ phát bản đang có.
4. Tạo `.env.local` trong thư mục mã nguồn:

   ```
   LOTTERY_LOCAL=1
   PORT=3000
   MEDIA_DIR=C:\lottery-media
   ```

5. Windows: bấm đúp `chay-ban-local.cmd`. macOS/Linux: `npm run local -- --open`.

## Hoạt động

- `LOTTERY_LOCAL=1`: không đăng nhập, không Supabase. Bỏ qua `DATABASE_URL` và ghi dữ liệu vào `data/state.json`.
- **Chỉ có danh sách thử.** Danh sách thật không hiện, không quay được và không ghi được. Nếu tệp dữ liệu có sẵn danh sách thật thì danh sách đó được giữ nguyên, không bị sửa.
- `PORT`: cổng chạy (mặc định 3000), ví dụ `PORT=1820` thì mở `localhost:1820`. `HOST` mặc định là `127.0.0.1`, tức chỉ máy đó mở được.
- `scripts/local.mjs` (lệnh `npm run local`) làm lần lượt:
  - Đọc `.env.local`.
  - So phiên bản với commit mới nhất trên GitHub `main`. Nếu có bản mới thì tải về và chép đè, nhưng giữ nguyên `data`, `.env.local`, `node_modules` và `.next`. Muốn tắt tự cập nhật: `LOTTERY_AUTO_UPDATE=0`.
  - Cài thư viện khi `package-lock.json` thay đổi, build lại khi phiên bản thay đổi.
  - Chạy `next start`.

## Phiên bản

Phiên bản là commit cuối cùng: ngày commit và mã commit rút gọn, ví dụ `2026.12.10 · dd08713`.

- Bản tải từ GitHub: git tự điền commit vào `version.txt` khi tạo file zip (`export-subst` trong `.gitattributes`).
- Bản clone: lấy từ `git log`.

Mỗi lần commit và push lên `main` là có phiên bản mới. Các máy chạy bản local sẽ tự cập nhật ở lần mở tiếp theo.
