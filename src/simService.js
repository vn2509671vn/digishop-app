'use strict';

const dg = require('./digishop');

function parseDateTime(s) {
  if (!s) return 0;
  const m = String(s).match(
    /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}):(\d{2}))?/);
  if (!m) return 0;
  const [, d, mo, y, h = 0, mi = 0, se = 0] = m;
  return new Date(+y, +mo - 1, +d, +h, +mi, +se).getTime();
}

function classify(merged) {
  if (merged.date_active) return 'Đã đăng ký';
  if (merged.cancellation_reason) return 'Đã hủy / thất bại';
  return 'Đang chờ đăng ký';
}

async function mapLimit(list, limit, fn) {
  const out = new Array(list.length);
  let i = 0;
  async function worker() {
    while (i < list.length) {
      const idx = i++;
      out[idx] = await fn(list[idx]);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, list.length) }, worker));
  return out;
}

async function enrichOrder(token, item) {
  const merged = { ...item };
  const typesToTry = [];
  const bt = item.batch_type != null ? String(item.batch_type) : null;
  if (bt) typesToTry.push(bt);
  for (const t of ['2', '3']) {
    if (!typesToTry.includes(t)) typesToTry.push(t);
  }
  let simDet = null;
  for (const t of typesToTry) {
    try {
      simDet = await dg.simDetail(token, item.id, t);
    } catch (err) {
      if (err && err.status === 401) throw err;
      simDet = null;
    }
    if (simDet && Object.keys(simDet).length > 2) break;
    simDet = null;
  }
  if (simDet) Object.assign(merged, simDet);
  try {
    const od = await dg.orderDetail(token, item.id);
    if (od) {
      for (const [k, v] of Object.entries(od)) {
        if (!(k in merged) || merged[k] === '' || merged[k] == null) {
          merged[k] = v;
        }
      }
      if (od.cancellation_reason) {
        merged.cancellation_reason = od.cancellation_reason;
      }
    }
  } catch (err) {
    if (err && err.status === 401) throw err;
    // giữ dữ liệu danh sách khi chi tiết lỗi
  }
  merged.id = item.id;
  merged.phan_loai = classify(merged);
  return merged;
}

async function getSims(token, { from, to, type, status, q }) {
  const types = type === 'all' ? ['2', '3'] : [String(type || '2')];
  const byId = new Map();
  for (const t of types) {
    const items = await dg.listSimOrders(token, { from, to, type: t });
    for (const it of items) {
      if (!byId.has(String(it.id))) byId.set(String(it.id), it);
    }
  }
  const enriched = await mapLimit(
    [...byId.values()], 5, (it) => enrichOrder(token, it));

  const counts = { total: enriched.length, registered: 0, pending: 0,
    cancelled: 0 };
  for (const it of enriched) {
    if (it.phan_loai === 'Đã đăng ký') counts.registered += 1;
    else if (it.phan_loai === 'Đã hủy / thất bại') counts.cancelled += 1;
    else counts.pending += 1;
  }

  let filtered = enriched;
  if (status && status !== 'all') {
    filtered = filtered.filter((it) => it.phan_loai === status);
  }
  if (q) {
    const needle = q.toLowerCase();
    filtered = filtered.filter((it) =>
      [it.so_dt_sim, it.id, it.phone_number, it.customer_name,
        it.ref_code, it.serial]
        .some((v) => v != null &&
          String(v).toLowerCase().includes(needle)));
  }
  filtered.sort((a, b) =>
    parseDateTime(b.date_create || b.created_at) -
    parseDateTime(a.date_create || a.created_at));
  return { items: filtered, counts };
}

module.exports = { getSims, classify, parseDateTime };
