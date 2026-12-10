'use strict';

// Giữ trang Render free luôn thức trong giờ làm việc: cứ 10 phút tự
// gọi /healthz qua URL công khai (RENDER_EXTERNAL_URL do Render cấp).
// Chỉ ping trong khung giờ KEEP_ALIVE_FROM_HOUR..KEEP_ALIVE_TO_HOUR
// (giờ Việt Nam, mặc định 7h-22h = 15 giờ/ngày, khoảng 465 giờ/tháng,
// nằm trong quỹ 750 giờ free). Ngoài giờ đó trang được phép ngủ;
// session nằm trong cookie mã hóa nên ngủ dậy cũng không phải đăng
// nhập lại. Tắt bằng KEEP_ALIVE=0.

const https = require('https');
const http = require('http');

function vnHour(now) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: 'numeric',
    hour12: false,
  }).formatToParts(now);
  const h = parts.find((p) => p.type === 'hour');
  return h ? Number(h.value) % 24 : now.getHours();
}

function ping(url) {
  const lib = url.startsWith('http://') ? http : https;
  const req = lib.get(url, { timeout: 20000 }, (res) => {
    res.resume();
  });
  req.on('timeout', () => req.destroy());
  req.on('error', () => {});
}

function startKeepAlive() {
  if (process.env.KEEP_ALIVE === '0') return null;
  const base = process.env.KEEP_ALIVE_URL ||
    process.env.RENDER_EXTERNAL_URL || '';
  if (!base) return null;

  const fromHour = Number(process.env.KEEP_ALIVE_FROM_HOUR || 7);
  const toHour = Number(process.env.KEEP_ALIVE_TO_HOUR || 22);
  const intervalMs = Number(process.env.KEEP_ALIVE_INTERVAL_MS ||
    10 * 60 * 1000);
  const url = base.replace(/\/+$/, '') + '/healthz';

  console.log(`Keep-alive bật: ping ${url} mỗi ` +
    `${Math.round(intervalMs / 1000)}s trong ${fromHour}h-${toHour}h ` +
    '(giờ Việt Nam)');

  const timer = setInterval(() => {
    const h = vnHour(new Date());
    if (h >= fromHour && h < toHour) ping(url);
  }, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();
  return timer;
}

module.exports = { startKeepAlive, vnHour };
