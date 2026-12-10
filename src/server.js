'use strict';

const path = require('path');
const express = require('express');
const session = require('express-session');
const config = require('./config');
const authRoutes = require('./routes/auth');
const simsRoutes = require('./routes/sims');
const { requireAuthPage } = require('./middleware/requireAuth');

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});
app.use(express.json({ limit: '100kb' }));
app.use(session({
  name: 'dsid',
  secret: config.sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.nodeEnv === 'production',
    maxAge: 8 * 60 * 60 * 1000,
  },
}));

app.get('/healthz', (req, res) => res.status(200).send('ok'));
app.use('/api/auth', authRoutes);
app.use('/api/sims', simsRoutes);

const pub = path.join(__dirname, '..', 'public');
app.get('/login', (req, res) => {
  if (req.session && req.session.token) return res.redirect('/sims');
  return res.sendFile(path.join(pub, 'login.html'));
});
app.get('/sims', requireAuthPage, (req, res) => {
  res.sendFile(path.join(pub, 'sims.html'));
});
app.get('/', (req, res) => {
  if (req.session && req.session.token) return res.redirect('/sims');
  return res.redirect('/login');
});
app.use(express.static(pub));

app.use((err, req, res, next) => {
  console.error('Lỗi server:', err.message);
  res.status(500).json({ error: 'Lỗi máy chủ, vui lòng thử lại' });
});

app.listen(config.port, () => {
  console.log(`digishop-sim-web đang chạy tại cổng ${config.port}`);
});
