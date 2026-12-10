'use strict';

// Session lưu trong cookie đã mã hóa AES-256-GCM (khóa suy ra từ
// SESSION_SECRET). Khác với MemoryStore của express-session, session
// này sống sót qua việc Render free "ngủ" rồi khởi động lại: người
// dùng không phải đăng nhập lại sau mỗi lần trang thức dậy. Cookie
// httpOnly + mã hóa nên access_token DigiShop không đọc được từ
// trình duyệt và không sửa được.

const crypto = require('crypto');
const config = require('./config');

const COOKIE_NAME = 'dsid';
const AUTH_TTL_MS = 8 * 60 * 60 * 1000; // đã đăng nhập: 8 giờ
const PENDING_TTL_MS = 15 * 60 * 1000; // đang chờ OTP: 15 phút
const RENEW_WITHIN_MS = 60 * 60 * 1000; // gia hạn khi còn < 1 giờ

const key = crypto.createHash('sha256')
  .update(String(config.sessionSecret)).digest();

function b64u(buf) {
  return buf.toString('base64url');
}

function encrypt(data, exp) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plain = JSON.stringify({ d: data, exp });
  const ct = Buffer.concat([
    cipher.update(plain, 'utf8'), cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `v1.${b64u(iv)}.${b64u(tag)}.${b64u(ct)}`;
}

function decrypt(value) {
  try {
    const parts = String(value || '').split('.');
    if (parts.length !== 4 || parts[0] !== 'v1') return null;
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const ct = Buffer.from(parts[3], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([
      decipher.update(ct), decipher.final(),
    ]).toString('utf8');
    const obj = JSON.parse(plain);
    if (!obj || typeof obj.exp !== 'number' || obj.exp < Date.now()) {
      return null;
    }
    if (!obj.d || typeof obj.d !== 'object') return null;
    return obj;
  } catch {
    return null;
  }
}

function readCookie(req) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    if (part.slice(0, idx).trim() === COOKIE_NAME) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function cookieAttrs(maxAgeMs) {
  const attrs = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.floor(maxAgeMs / 1000)}`,
  ];
  if (config.nodeEnv === 'production') attrs.push('Secure');
  return attrs;
}

function setCookieHeader(res, value, maxAgeMs) {
  const attrs = cookieAttrs(maxAgeMs);
  attrs[0] = `${COOKIE_NAME}=${encodeURIComponent(value)}`;
  const line = attrs.join('; ');
  const existing = res.getHeader('Set-Cookie');
  if (existing) {
    res.setHeader('Set-Cookie',
      Array.isArray(existing) ? [...existing, line] : [existing, line]);
  } else {
    res.setHeader('Set-Cookie', line);
  }
}

function sessionMiddleware(req, res, next) {
  const parsed = decrypt(readCookie(req));
  const data = parsed ? { ...parsed.d } : {};
  let dirty = false;
  let destroyed = false;

  // Gia hạn trượt: session sắp hết hạn mà vẫn đang dùng thì kéo dài.
  if (parsed && data.token &&
      parsed.exp - Date.now() < RENEW_WITHIN_MS) {
    dirty = true;
  }

  const session = new Proxy(data, {
    set(target, prop, value) {
      if (prop === 'destroy') return true;
      target[prop] = value;
      dirty = true;
      return true;
    },
    deleteProperty(target, prop) {
      delete target[prop];
      dirty = true;
      return true;
    },
  });

  Object.defineProperty(data, 'destroy', {
    value: (cb) => {
      destroyed = true;
      for (const k of Object.keys(data)) delete data[k];
      if (typeof cb === 'function') process.nextTick(cb);
    },
    enumerable: false,
    writable: true,
    configurable: true,
  });

  req.session = session;

  const originalEnd = res.end.bind(res);
  res.end = function patchedEnd(...args) {
    if (!res.headersSent) {
      if (destroyed) {
        setCookieHeader(res, '', 0);
      } else if (dirty) {
        const ttl = data.token ? AUTH_TTL_MS : PENDING_TTL_MS;
        const clean = { ...data };
        setCookieHeader(res, encrypt(clean, Date.now() + ttl), ttl);
      }
    }
    return originalEnd(...args);
  };

  return next();
}

module.exports = { sessionMiddleware, COOKIE_NAME };
