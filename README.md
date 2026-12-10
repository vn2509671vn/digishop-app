# Website danh sách SIM DigiShop

Website cho cộng tác viên DigiShop: đăng nhập, xem danh sách SIM số
theo khoảng ngày (phân loại đã đăng ký / đang chờ đăng ký / đã hủy),
export Excel toàn bộ thông tin API trả về, và đăng xuất. Backend
Node.js/Express đóng vai trò proxy tới API DigiShop nên `x-api-key`
và access token không bao giờ lộ ra trình duyệt.

## Chức năng

- Đăng nhập bằng số điện thoại + mật khẩu (hỗ trợ bước OTP khi hệ
  thống yêu cầu), giới hạn thử sai 10 lần/15 phút.
- Danh sách SIM theo từ ngày – đến ngày, lọc loại đơn (SIM số thường /
  full-flow / tất cả), trạng thái, tìm kiếm; thẻ tổng quan; xem chi
  tiết từng đơn.
- Export `.xlsx`: sheet "Danh sách SIM" (cột tiếng Việt, đủ mọi trường
  API trả về) + sheet "Dữ liệu thô (JSON)".
- Đăng xuất (gọi API logout của DigiShop và hủy session).

## Lấy giá trị DIGISHOP_API_KEY

API DigiShop yêu cầu header `x-api-key`. Giá trị này nằm sẵn trong ứng
dụng DigiShop (class `Constant.X_API_KEY`). Trích từ file APK/XAPK của
bạn bằng script kèm theo (chỉ cần Python 3):

```bash
python3 tools/extract_api_key.py <file.apk|file.xapk>
```

Script in ra giá trị khóa — dùng để điền biến môi trường
`DIGISHOP_API_KEY` khi chạy local hoặc deploy. Không commit giá trị
này vào repo.

## Chạy local

```bash
cp .env.example .env   # điền DIGISHOP_API_KEY và SESSION_SECRET
npm install
npm start              # http://localhost:3000
```

## Deploy lên Render.com

1. Đẩy code lên GitHub (khuyến nghị repo private).
2. Vào Render Dashboard → **New** → **Blueprint** → chọn repo này.
   Render tự đọc `render.yaml`.
3. Khi được hỏi, nhập giá trị `DIGISHOP_API_KEY` (lấy theo mục trên).
   `SESSION_SECRET` được Render tự sinh.
4. Bấm deploy, chờ health check `/healthz` xanh, mở URL được cấp và
   đăng nhập thử.

Lưu ý gói free của Render: dịch vụ ngủ khi không có traffic (lần mở
đầu chờ khoảng 30–60 giây). Session lưu trong bộ nhớ của 1 instance
nên phù hợp gói free; nếu chạy nhiều instance cần chuyển session sang
Redis.

## Biến môi trường

| Biến | Bắt buộc | Mô tả |
|---|---|---|
| `DIGISHOP_API_KEY` | Có | Khóa x-api-key của ứng dụng DigiShop |
| `SESSION_SECRET` | Có (production) | Chuỗi bí mật ký session |
| `PORT` | Không | Render tự cấp; mặc định 3000 |
| `NODE_ENV` | Không | `production` khi deploy |

## Ghi chú kỹ thuật

- Phân loại SIM: `date_active` khác rỗng = đã đăng ký; có
  `cancellation_reason` = đã hủy; còn lại = đang chờ đăng ký.
- Danh sách dùng `sim-so/get-simso-orders` với `type=2` (SIM số
  thường) và/hoặc `type=3` (full-flow), ngày định dạng `YYYY-MM-DD`,
  phân trang `page_size=100`.
- Server DigiShop dùng DH yếu nên client TLS cấu hình
  `ciphers: 'DEFAULT@SECLEVEL=1'` (xem `src/digishop.js`).
