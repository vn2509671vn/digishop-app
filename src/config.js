'use strict';

const config = {
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  apiKey: process.env.DIGISHOP_API_KEY || '',
  sessionSecret: process.env.SESSION_SECRET || '',
  baseUrl: process.env.DIGISHOP_BASE_URL ||
    'https://shop-ctv.vnpt.vn/api/web/index.php/',
};

if (!config.apiKey) {
  console.error('Thiếu biến môi trường DIGISHOP_API_KEY. ' +
    'Hãy đặt giá trị x-api-key của ứng dụng DigiShop (xem README).');
  process.exit(1);
}
if (!config.sessionSecret) {
  if (config.nodeEnv === 'production') {
    console.error('Thiếu biến môi trường SESSION_SECRET.');
    process.exit(1);
  }
  config.sessionSecret = 'dev-secret-change-me';
  console.warn('SESSION_SECRET chưa đặt, dùng giá trị dev tạm thời.');
}

module.exports = config;
