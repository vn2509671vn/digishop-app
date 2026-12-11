'use strict';

const express = require('express');
const dg = require('../digishop');
const { requireAuthApi } = require('../middleware/requireAuth');

const router = express.Router();

// Giới hạn thử đăng nhập: tối đa 10 lần thất bại / 15 phút / IP
const failures = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAIL = 10;

function tooMany(ip) {
  const now = Date.now();
  const rec = failures.get(ip);
  if (!rec) return false;
  if (now - rec.first > WINDOW_MS) {
    failures.delete(ip);
    return false;
  }
  return rec.count >= MAX_FAIL;
}

function recordFail(ip) {
  const now = Date.now();
  const rec = failures.get(ip);
  if (!rec || now - rec.first > WINDOW_MS) {
    failures.set(ip, { first: now, count: 1 });
  } else {
    rec.count += 1;
  }
}

async function finishLogin(req, token, username) {
  req.session.token = token;
  req.session.username = username;
  req.session.pendingOtpId = null;
  let detail = null;
  try {
    detail = await dg.getDetail(token);
  } catch {
    detail = null; // lấy tên hiển thị thất bại không chặn đăng nhập
  }
  const name = detail &&
    (detail.fullname || detail.full_name || detail.name || '');
  req.session.displayName = name || username;
  return { ok: true, displayName: req.session.displayName };
}

router.post('/login', async (req, res) => {
  const ip = req.ip || 'unknown';
  if (tooMany(ip)) {
    return res.status(429).json({
      error: 'Đăng nhập sai quá nhiều lần, vui lòng thử lại sau 15 phút',
    });
  }
  const username = String((req.body || {}).username || '').trim();
  const password = String((req.body || {}).password || '');
  if (!username || !password) {
    return res.status(400).json({
      error: 'Vui lòng nhập số điện thoại và mật khẩu',
    });
  }
  try {
    const result = await dg.loginPassword(username, password);
    if (result.token) {
      failures.delete(ip);
      return res.json(await finishLogin(req, result.token, username));
    }
    // Mật khẩu chưa đủ: kiểm tra hệ thống có yêu cầu OTP không
    const chk = await dg.checkLogin(username, false);
    if (chk.loginOtp && chk.otpId) {
      req.session.pendingOtpId = chk.otpId;
      req.session.pendingUsername = username;
      return res.json({ otpRequired: true });
    }
    recordFail(ip);
    return res.status(401).json({
      error: result.error || 'Số điện thoại hoặc mật khẩu không đúng',
    });
  } catch (err) {
    return res.status(err.status || 502).json({ error: err.message });
  }
});

router.post('/login-otp', async (req, res) => {
  const ip = req.ip || 'unknown';
  if (tooMany(ip)) {
    return res.status(429).json({
      error: 'Thử OTP quá nhiều lần, vui lòng thử lại sau 15 phút',
    });
  }
  const otp = String((req.body || {}).otp || '').trim();
  const resend = (req.body || {}).resend === true;
  const username = req.session.pendingUsername;
  if (!username) {
    return res.status(400).json({
      error: 'Phiên OTP đã hết hạn, vui lòng đăng nhập lại',
    });
  }
  try {
    if (resend) {
      const chk = await dg.checkLogin(username, true);
      if (chk.otpId) req.session.pendingOtpId = chk.otpId;
      return res.json({ ok: true, resent: true });
    }
    if (!otp) {
      return res.status(400).json({ error: 'Vui lòng nhập mã OTP' });
    }
    const result = await dg.loginOtp(otp, req.session.pendingOtpId);
    if (!result.token) {
      recordFail(ip);
      return res.status(401).json({ error: result.error });
    }
    failures.delete(ip);
    return res.json(await finishLogin(req, result.token, username));
  } catch (err) {
    return res.status(err.status || 502).json({ error: err.message });
  }
});

router.post('/logout', requireAuthApi, async (req, res) => {
  await dg.logout(req.session.token);
  req.session.destroy(() => {
    res.clearCookie('dsid');
    res.json({ ok: true });
  });
});

router.get('/me', requireAuthApi, async (req, res) => {
  // Kiểm chứng token DigiShop còn sống: token hết hạn thì hủy session
  // và trả 401 để frontend đưa về màn hình đăng nhập ngay khi mở trang.
  try {
    const detail = await dg.getDetail(req.session.token);
    if (detail) {
      const name = detail.fullname || detail.full_name || detail.name;
      if (name) req.session.displayName = name;
    }
  } catch (err) {
    if (err && err.status === 401) {
      return req.session.destroy(() => {
        res.clearCookie('dsid');
        res.status(401).json({
          error: 'Phiên đăng nhập DigiShop đã hết hạn, ' +
            'vui lòng đăng nhập lại',
        });
      });
    }
  }
  return res.json({
    ok: true,
    username: req.session.username,
    displayName: req.session.displayName || req.session.username,
  });
});

module.exports = router;
