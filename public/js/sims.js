'use strict';

const PAGE_SIZE = 20;
let allItems = [];
let page = 1;
let sortKey = 'date_create';
let sortDir = -1;

const $ = (id) => document.getElementById(id);
const msg = $('msg');

function showMsg(text) { msg.textContent = text || ''; }

function fmtDateInput(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function parseVnDate(s) {
  if (!s) return 0;
  const m = String(s).match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}):(\d{2}))?/);
  if (!m) return 0;
  return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)).getTime();
}

function queryString() {
  const p = new URLSearchParams({
    from: $('from').value,
    to: $('to').value,
    type: $('type').value,
    status: $('status').value,
    q: $('q').value.trim(),
  });
  return p.toString();
}

function badgeClass(label) {
  if (label === 'Đã đăng ký') return 'ok';
  if (label === 'Đã hủy / thất bại') return 'bad';
  return 'warn';
}

function esc(v) {
  return String(v == null ? '' : v)
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function render() {
  const sorted = [...allItems].sort((a, b) =>
    sortDir * (parseVnDate(a[sortKey] || a.created_at) -
      parseVnDate(b[sortKey] || b.created_at)));
  const pages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  if (page > pages) page = pages;
  const slice = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  $('tbody').innerHTML = slice.map((it) => `
    <tr data-id="${esc(it.id)}">
      <td>${esc(it.id)}</td>
      <td>${esc(it.so_dt_sim)}</td>
      <td>${esc(it.serial)}</td>
      <td>${esc(it.customer_name)}</td>
      <td>${esc(it.phone_number)}</td>
      <td>${esc(it.product_name)}</td>
      <td>${esc(it.date_create || it.created_at)}</td>
      <td>${esc(it.date_active)}</td>
      <td><span class="badge ${badgeClass(it.phan_loai)}">${esc(it.phan_loai)}</span>
        <span class="muted">(${esc(it.status)})</span></td>
      <td>${esc(it.gia_tri_don_hang)}</td>
      <td>${esc(it.commission)}</td>
      <td>${esc(it.ref_code)}</td>
    </tr>`).join('');
  $('empty').hidden = sorted.length > 0;
  $('page-info').textContent = `Trang ${page}/${pages} — ${sorted.length} đơn`;
  $('prev-btn').disabled = page <= 1;
  $('next-btn').disabled = page >= pages;
  document.querySelectorAll('#tbody tr').forEach((tr) => {
    tr.addEventListener('click', () => openDetail(tr.dataset.id));
  });
}

function openDetail(id) {
  const it = allItems.find((x) => String(x.id) === String(id));
  if (!it) return;
  $('detail-title').textContent = `Chi tiết đơn ${it.id}`;
  $('detail-body').innerHTML = Object.entries(it)
    .map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(
      typeof v === 'object' && v !== null ? JSON.stringify(v) : v)}</td></tr>`)
    .join('');
  $('detail-modal').hidden = false;
}

async function load() {
  showMsg('');
  $('loading').hidden = false;
  $('search-btn').disabled = true;
  try {
    const res = await fetch(`/api/sims?${queryString()}`);
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      window.location.href = '/login';
      return;
    }
    if (!res.ok) throw new Error(data.error || 'Không tải được dữ liệu');
    allItems = data.items || [];
    page = 1;
    $('c-total').textContent = data.counts.total;
    $('c-registered').textContent = data.counts.registered;
    $('c-pending').textContent = data.counts.pending;
    $('c-cancelled').textContent = data.counts.cancelled;
    render();
  } catch (err) {
    showMsg(err.message);
  } finally {
    $('loading').hidden = true;
    $('search-btn').disabled = false;
  }
}

async function init() {
  const now = new Date();
  $('from').value = fmtDateInput(new Date(now.getFullYear(), now.getMonth(), 1));
  $('to').value = fmtDateInput(now);
  try {
    const res = await fetch('/api/auth/me');
    if (res.status === 401) {
      window.location.href = '/login';
      return;
    }
    const me = await res.json();
    $('who').textContent = me.displayName || me.username || '';
  } catch {
    window.location.href = '/login';
    return;
  }
  await load();
}

$('search-btn').addEventListener('click', load);
$('export-btn').addEventListener('click', async () => {
  showMsg('');
  $('export-btn').disabled = true;
  try {
    const res = await fetch(`/api/sims/export?${queryString()}`);
    if (res.status === 401) {
      window.location.href = '/login';
      return;
    }
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Không xuất được file Excel');
    }
    const blob = await res.blob();
    const cd = res.headers.get('Content-Disposition') || '';
    const m = cd.match(/filename="([^"]+)"/);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = m ? m[1] : 'danh-sach-sim.xlsx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(a.href);
  } catch (err) {
    showMsg(err.message);
  } finally {
    $('export-btn').disabled = false;
  }
});
$('prev-btn').addEventListener('click', () => { page -= 1; render(); });
$('next-btn').addEventListener('click', () => { page += 1; render(); });
$('th-created').addEventListener('click', () => {
  if (sortKey === 'date_create') sortDir *= -1;
  sortKey = 'date_create';
  render();
});
$('th-active').addEventListener('click', () => {
  if (sortKey === 'date_active') sortDir *= -1;
  sortKey = 'date_active';
  render();
});
$('detail-close').addEventListener('click', () => {
  $('detail-modal').hidden = true;
});
$('detail-modal').addEventListener('click', (e) => {
  if (e.target === $('detail-modal')) $('detail-modal').hidden = true;
});
$('logout-btn').addEventListener('click', async () => {
  await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
  window.location.href = '/login';
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'q') load();
});

init();
