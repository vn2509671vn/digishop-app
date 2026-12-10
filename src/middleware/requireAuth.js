'use strict';

function requireAuthApi(req, res, next) {
  if (req.session && req.session.token) return next();
  return res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn' });
}

function requireAuthPage(req, res, next) {
  if (req.session && req.session.token) return next();
  return res.redirect('/login');
}

module.exports = { requireAuthApi, requireAuthPage };
