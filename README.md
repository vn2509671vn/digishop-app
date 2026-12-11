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
đầu chờ khoảng 30–60 giây). Từ bản 1.1, session nằm trong cookie đã
mã hóa nên trang ngủ dậy không phải đăng nhập lại, và trang tự ping
giữ thức trong giờ làm việc (xem mục dưới).

## Bản 1.1: hết cảnh đăng nhập lại khi Render ngủ

- **Session trong cookie mã hóa AES-256-GCM** (`src/session.js`):
  thay cho bộ nhớ server. Render free ngủ rồi thức dậy, phiên đăng
  nhập vẫn còn (tối đa 8 giờ, tự gia hạn khi đang dùng). Cookie
  httpOnly và mã hóa bằng khóa suy ra từ `SESSION_SECRET` nên token
  DigiShop không đọc/sửa được từ trình duyệt.
- **Keep-alive trong giờ làm việc** (`src/keepAlive.js`): cứ 10 phút
  tự gọi `/healthz` qua `RENDER_EXTERNAL_URL` trong 7h–22h giờ Việt
  Nam (~465 giờ/tháng, trong quỹ 750 giờ free) nên trang gần như
  không ngủ giữa giờ làm. Ngoài giờ đó trang ngủ bình thường.
  Tắt bằng `KEEP_ALIVE=0`; đổi giờ bằng `KEEP_ALIVE_FROM_HOUR` /
  `KEEP_ALIVE_TO_HOUR`.
- **Token DigiShop hết hạn**: API trả 401 rõ ràng và trang đưa về
  màn hình đăng nhập thay vì báo lỗi chung chung.

Nâng cấp từ 1.0: đẩy code mới lên GitHub, Render tự deploy lại.
`SESSION_SECRET` cũ giữ nguyên nên không cần cấu hình lại; mọi người
đăng nhập lại một lần sau khi nâng cấp.

## Biến môi trường

| Biến | Bắt buộc | Mô tả |
|---|---|---|
| `DIGISHOP_API_KEY` | Có | Khóa x-api-key của ứng dụng DigiShop |
| `SESSION_SECRET` | Có (production) | Chuỗi bí mật mã hóa session cookie |
| `PORT` | Không | Render tự cấp; mặc định 3000 |
| `NODE_ENV` | Không | `production` khi deploy |
| `KEEP_ALIVE` | Không | `1` bật tự ping giữ thức (mặc định bật khi có `RENDER_EXTERNAL_URL`), `0` tắt |
| `KEEP_ALIVE_FROM_HOUR` / `KEEP_ALIVE_TO_HOUR` | Không | Khung giờ ping theo giờ VN, mặc định 7 và 22 |

## Cập nhật 1.1.1

- Sửa lỗi hiện nguyên văn "Your request was made with invalid
  credentials." khi token DigiShop hết hạn: DigiShop trả HTTP 200 kèm
  `statusCode: 401`, `errorName: "Unauthorized"`; website nay nhận
  diện đúng dạng này, hủy session và đưa về màn hình đăng nhập kèm
  thông báo tiếng Việt. Trang danh sách cũng kiểm chứng token ngay
  khi mở trang, và nút Export Excel xử lý đúng trường hợp hết phiên.

## Ghi chú kỹ thuật

- Phân loại SIM: `date_active` khác rỗng = đã đăng ký; có
  `cancellation_reason` = đã hủy; còn lại = đang chờ đăng ký.
- Danh sách dùng `sim-so/get-simso-orders` với `type=2` (SIM số
  thường) và/hoặc `type=3` (full-flow), ngày định dạng `YYYY-MM-DD`,
  phân trang `page_size=100`.
- Server DigiShop dùng DH yếu nên client TLS cấu hình
  `ciphers: 'DEFAULT@SECLEVEL=1'` (xem `src/digishop.js`).
