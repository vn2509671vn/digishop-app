'use strict';

const msg = document.getElementById('msg');
const loginForm = document.getElementById('login-form');
const otpForm = document.getElementById('otp-form');

function showMsg(text, ok) {
  msg.textContent = text || '';
  msg.classList.toggle('ok', !!ok);
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Đã xảy ra lỗi, vui lòng thử lại');
  return data;
}

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('login-btn');
  btn.disabled = true;
  showMsg('');
  try {
    const data = await postJson('/api/auth/login', {
      username: document.getElementById('username').value.trim(),
      password: document.getElementById('password').value,
    });
    if (data.otpRequired) {
      loginForm.hidden = true;
      otpForm.hidden = false;
      showMsg('Mã OTP đã được gửi tới số điện thoại của bạn.', true);
      document.getElementById('otp').focus();
    } else {
      window.location.href = '/sims';
    }
  } catch (err) {
    showMsg(err.message);
  } finally {
    btn.disabled = false;
  }
});

otpForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('otp-btn');
  btn.disabled = true;
  showMsg('');
  try {
    await postJson('/api/auth/login-otp', {
      otp: document.getElementById('otp').value.trim(),
    });
    window.location.href = '/sims';
  } catch (err) {
    showMsg(err.message);
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('resend-btn').addEventListener('click', async () => {
  showMsg('');
  try {
    await postJson('/api/auth/login-otp', { resend: true });
    showMsg('Đã gửi lại mã OTP.', true);
  } catch (err) {
    showMsg(err.message);
  }
});

document.getElementById('back-btn').addEventListener('click', () => {
  otpForm.hidden = true;
  loginForm.hidden = false;
  showMsg('');
});
