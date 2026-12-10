'use strict';

const express = require('express');
const { getSims } = require('../simService');
const { buildWorkbook } = require('../excel');
const { requireAuthApi } = require('../middleware/requireAuth');

const router = express.Router();
router.use(requireAuthApi);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const STATUSES = ['all', 'Đã đăng ký', 'Đang chờ đăng ký',
  'Đã hủy / thất bại'];

function parseQuery(req) {
  const from = String(req.query.from || '');
  const to = String(req.query.to || '');
  const type = String(req.query.type || 'all');
  const status = String(req.query.status || 'all');
  const q = String(req.query.q || '').slice(0, 100);
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
    return { error: 'Ngày phải có định dạng YYYY-MM-DD' };
  }
  const f = new Date(from + 'T00:00:00Z');
  const t = new Date(to + 'T00:00:00Z');
  if (Number.isNaN(f.getTime()) || Number.isNaN(t.getTime())) {
    return { error: 'Ngày không hợp lệ' };
  }
  if (f > t) return { error: 'Từ ngày phải nhỏ hơn hoặc bằng đến ngày' };
  if ((t - f) / 86400000 > 366) {
    return { error: 'Khoảng ngày tối đa là 366 ngày' };
  }
  if (!['all', '2', '3'].includes(type)) {
    return { error: 'Loại đơn không hợp lệ' };
  }
  if (!STATUSES.includes(status)) {
    return { error: 'Trạng thái lọc không hợp lệ' };
  }
  return { from, to, type, status, q };
}

function handleError(err, req, res) {
  const status = err.status || 502;
  if (status === 401) {
    req.session.destroy(() => {});
  }
  return res.status(status).json({ error: err.message });
}

router.get('/', async (req, res) => {
  const p = parseQuery(req);
  if (p.error) return res.status(400).json({ error: p.error });
  try {
    const { items, counts } = await getSims(req.session.token, p);
    return res.json({ ok: true, items, counts });
  } catch (err) {
    return handleError(err, req, res);
  }
});

router.get('/export', async (req, res) => {
  const p = parseQuery(req);
  if (p.error) return res.status(400).json({ error: p.error });
  try {
    const { items } = await getSims(req.session.token, p);
    const wb = await buildWorkbook(items);
    const fname = `danh-sach-sim_${p.from.replaceAll('-', '')}_` +
      `${p.to.replaceAll('-', '')}.xlsx`;
    res.setHeader('Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition',
      `attachment; filename="${fname}"`);
    await wb.xlsx.write(res);
    return res.end();
  } catch (err) {
    return handleError(err, req, res);
  }
});

module.exports = router;
