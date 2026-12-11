'use strict';

const https = require('https');
const http = require('http');
const config = require('./config');

// Server DigiShop dùng tham số DH yếu (lỗi DH_KEY_TOO_SMALL với TLS mặc
// định) nên phải hạ mức bảo mật cipher xuống SECLEVEL=1. Lưu ý: phải
// truyền ciphers trực tiếp trong options của https.request; truyền qua
// https.Agent không có tác dụng với server này (lỗi EPROTO).
const TLS_CIPHERS = 'DEFAULT@SECLEVEL=1';

class UpstreamError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status || 502;
  }
}

function findToken(resp) {
  if (!resp || typeof resp !== 'object') return null;
  if (Array.isArray(resp)) {
    for (const v of resp) {
      const t = findToken(v);
      if (t) return t;
    }
    return null;
  }
  for (const [k, v] of Object.entries(resp)) {
    if ((k === 'access_token' || k === 'accessToken') &&
        typeof v === 'string' && v.length > 10) {
      return v;
    }
  }
  for (const v of Object.values(resp)) {
    const t = findToken(v);
    if (t) return t;
  }
  return null;
}

function errorMessageOf(resp, fallback) {
  if (resp && typeof resp === 'object') {
    const d = resp.data;
    if (d && typeof d === 'object' && d.errorMessage) return d.errorMessage;
    if (resp.message) return resp.message;
  }
  return fallback || 'Hệ thống DigiShop trả về lỗi không xác định';
}

function isOk(resp) {
  if (!resp || resp.success !== true) return false;
  const d = resp.data;
  if (d && typeof d === 'object' && 'errorCode' in d && d.errorCode !== 0) {
    return false;
  }
  return true;
}

function rawPost(url, headers, payload) {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === 'http:' ? http : https;
    const req = lib.request(url, {
      method: 'POST',
      headers,
      ciphers: TLS_CIPHERS,
      timeout: 30000,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({
        status: res.statusCode,
        text: Buffer.concat(chunks).toString('utf8'),
      }));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function call(path, { params, body, token } = {}) {
  const url = new URL(config.baseUrl + path);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') {
        url.searchParams.set(k, String(v));
      }
    }
  }
  const headers = {
    Accept: 'application/json',
    'User-Agent': 'DigiShop/1.2.35 (Android)',
    'x-api-key': config.apiKey,
    system: 'Android',
  };
  let payload;
  if (body !== undefined) {
    payload = JSON.stringify(body);
    headers['Content-Type'] = 'application/json';
    headers['Content-Length'] = Buffer.byteLength(payload);
  } else {
    headers['Content-Length'] = 0;
  }
  if (token) headers.Authorization = `Bearer ${token}`;

  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { status, text } = await rawPost(url, headers, payload);
      if (status === 401) {
        throw new UpstreamError(
          'Phiên đăng nhập DigiShop đã hết hạn, vui lòng đăng nhập lại',
          401);
      }
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new UpstreamError(
          'Hệ thống DigiShop trả về dữ liệu không hợp lệ', 502);
      }
      // Token hết hạn/không hợp lệ: DigiShop trả HTTP 200 kèm envelope
      // statusCode 401, errorName "Unauthorized", message tiếng Anh
      // "Your request was made with invalid credentials." (đã kiểm
      // chứng thật). Phải nhận diện cả dạng này để đưa người dùng về
      // màn hình đăng nhập thay vì hiện nguyên văn lỗi tiếng Anh.
      if (token && !isOk(parsed)) {
        const msg = errorMessageOf(parsed, '');
        if (/thiếu api key/i.test(msg)) {
          throw new UpstreamError(
            'Máy chủ chưa cấu hình đúng khóa API DigiShop', 502);
        }
        if (parsed.statusCode === 401 ||
            parsed.errorName === 'Unauthorized' ||
            /invalid credentials|unauthorized|token|hết hạn|đăng nhập lại/i
              .test(msg)) {
          throw new UpstreamError(
            'Phiên đăng nhập DigiShop đã hết hạn, vui lòng đăng nhập lại',
            401);
        }
      }
      return parsed;
    } catch (err) {
      if (err instanceof UpstreamError) throw err;
      lastErr = err;
    }
  }
  throw new UpstreamError(
    'Không kết nối được tới hệ thống DigiShop, vui lòng thử lại', 502);
}

async function loginPassword(username, password) {
  const resp = await call('user/login-password', {
    body: { username, password, fcm_token: '', resend: 0 },
  });
  const token = findToken(resp);
  if (token && isOk(resp)) return { token };
  return { error: errorMessageOf(resp, 'Đăng nhập không thành công') };
}

async function checkLogin(username, resend) {
  const resp = await call('user/check-login', {
    params: { username, resend: resend ? 1 : 0 },
  });
  const d = (resp && resp.data) || {};
  return {
    ok: isOk(resp),
    loginOtp: d.login_otp === true || d.login_otp === 1 ||
      d.login_otp === '1',
    otpId: d.otp_id || null,
    message: errorMessageOf(resp, ''),
  };
}

async function loginOtp(otp, otpId) {
  const resp = await call('user/login-otp', {
    params: { otp, otp_id: otpId, fcm_token: '' },
  });
  const token = findToken(resp);
  if (token && isOk(resp)) return { token };
  return { error: errorMessageOf(resp, 'Mã OTP không đúng hoặc đã hết hạn') };
}

async function getDetail(token) {
  try {
    const resp = await call('user/get-detail', { token });
    if (!isOk(resp)) return null;
    const d = resp.data || {};
    const item = d.item && typeof d.item === 'object' ? d.item : d;
    return item;
  } catch (err) {
    // Token hết hạn phải nổi lên để tầng trên hủy session và đưa về
    // đăng nhập; lỗi mạng tạm thời thì bỏ qua (trả null).
    if (err && err.status === 401) throw err;
    return null;
  }
}

async function logout(token) {
  try {
    await call('user/logout', { token });
  } catch {
    // best-effort: bỏ qua lỗi, session phía server vẫn bị hủy
  }
}

function itemsOf(resp) {
  const d = resp && resp.data;
  if (d && Array.isArray(d.items)) return d.items;
  return [];
}

async function listSimOrders(token, { from, to, type }) {
  const items = [];
  let page = 1;
  while (page <= 50) {
    const resp = await call('sim-so/get-simso-orders', {
      token,
      params: {
        start_date: from, end_date: to, type,
        page, page_size: 100,
      },
    });
    if (!isOk(resp)) {
      throw new UpstreamError(errorMessageOf(resp), 502);
    }
    const lst = itemsOf(resp);
    items.push(...lst);
    if (lst.length < 100) break;
    page += 1;
  }
  return items;
}

async function simDetail(token, orderId, type) {
  const resp = await call('sim-so/get-detail', {
    token, params: { order_id: orderId, type },
  });
  if (!isOk(resp)) return null;
  const item = resp.data && resp.data.item;
  return item && typeof item === 'object' ? item : null;
}

async function orderDetail(token, orderId) {
  const resp = await call('order/get-detail', {
    token, params: { order_id: orderId },
  });
  if (!isOk(resp)) return null;
  const item = resp.data && resp.data.item;
  return item && typeof item === 'object' ? item : null;
}

module.exports = {
  UpstreamError, findToken, isOk, errorMessageOf,
  loginPassword, checkLogin, loginOtp, getDetail, logout,
  listSimOrders, simDetail, orderDetail,
};
