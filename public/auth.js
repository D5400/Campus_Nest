const authApi = async (path, options = {}) => {
  const response = await fetch(`/api${path}`, {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...(options.body && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    }
  });
  let data = {};
  try { data = await response.json(); } catch {}
  if (!response.ok) {
    const error = new Error(data.error || 'Something went wrong.');
    error.data = data;
    throw error;
  }
  return data;
};
const authPage = document.body.dataset.authPage;
const authStages = {
  login: ['loginStage', 'Welcome back'],
  register: ['registerStage', 'Create your account'],
  verify: ['verificationStage', 'Verify your account'],
  forgot: ['forgotStage', 'Reset your password'],
  reset: ['resetStage', 'Choose a new password']
};
const stageConfig = authStages[authPage] || authStages.login;
document.querySelectorAll('.auth-stage').forEach(stage => stage.classList.toggle('hidden', stage.id !== stageConfig[0]));
document.querySelector('#authTitle').textContent = stageConfig[1];
document.title = `${stageConfig[1]} | Campus Nest`;
document.querySelector('#authTabs').classList.toggle('hidden', !['login', 'register'].includes(authPage));
document.querySelectorAll('#authTabs a').forEach(link => {
  if (new URL(link.href).pathname === location.pathname) link.setAttribute('aria-current', 'page');
});
const authMessage = document.querySelector('#authMessage');
const pendingKey = 'campusNestPendingVerification';
const setBusy = (form, busy, label) => {
  const button = form.querySelector('button[type="submit"]');
  if (!button) return;
  if (busy) {
    button.dataset.originalLabel = button.textContent;
    button.textContent = label;
    button.disabled = true;
  } else {
    button.textContent = button.dataset.originalLabel || button.textContent;
    button.disabled = false;
  }
};
const savePending = (userId, token) => sessionStorage.setItem(pendingKey, JSON.stringify({ userId, token }));
const readPending = () => {
  try { return JSON.parse(sessionStorage.getItem(pendingKey) || 'null'); } catch { return null; }
};

if (authPage === 'register') {
  const requestedRole = new URLSearchParams(location.search).get('role');
  if (['student', 'landlord', 'property_manager', 'guardian'].includes(requestedRole)) {
    document.querySelector('#registerForm [name="role"]').value = requestedRole;
  }
  const institutionSelect = document.querySelector('#institutionSelect');
  const institutionSearch = document.querySelector('#institutionSearch');
  const institutionMessage = document.querySelector('#institutionMessage');
  const categorySelect = document.querySelector('#registerCategory');
  const guardianFields = document.querySelector('#guardianFields');
  const categoryTypes = {
    university: ['university'],
    technical_university: ['technical_university'],
    shs: ['shs'],
    nursing: ['nursing'],
    college_of_education: ['teacher_training', 'college_of_education'],
    tvet: ['tvet'],
    other_tertiary: ['other_tertiary', 'other']
  };
  let institutions = [];
  authApi('/institutions').then(rows => {
    institutions = rows;
    const loginInstitution = document.querySelector('#loginInstitution');
    loginInstitution.innerHTML = '<option value="">Not specified</option>' + rows.map(row => {
      const location = [row.town, row.region].filter(Boolean).join(', ');
      return `<option value="${row.id}">${row.name}${location ? ` — ${location}` : ''}</option>`;
    }).join('');
    function refreshInstitutions() {
      const category = categorySelect.value;
      const allowedTypes = categoryTypes[category] || null;
      const matching = allowedTypes ? rows.filter(row => allowedTypes.includes(row.institution_type)) : rows;
      institutionSelect.innerHTML = '<option value="">Select an institution</option>' + matching.map(row => {
        const location = [row.town, row.region].filter(Boolean).join(', ');
        return `<option value="${row.id}">${row.name}${location ? ` — ${location}` : ''}</option>`;
      }).join('');
      institutionMessage.textContent = matching.length
        ? `${matching.length} matching institution${matching.length === 1 ? '' : 's'} available.`
        : 'No institutions are loaded for this category yet.';
    }
    categorySelect.addEventListener('change', () => {
      guardianFields.classList.toggle('hidden', categorySelect.value !== 'shs');
      for (const field of guardianFields.querySelectorAll('input')) field.required = categorySelect.value === 'shs';
      if (window.CampusNestThemes) window.CampusNestThemes.apply(categorySelect.value);
      refreshInstitutions();
    });
    refreshInstitutions();
    institutionMessage.textContent = rows.length
      ? `${rows.length} institutions available. Search by name.`
      : 'No institutions are loaded yet. Run npm run seed:institutions, then refresh this page.';
    institutionSearch.addEventListener('input', () => {
      const query = institutionSearch.value.trim().toLocaleLowerCase();
      let matches = 0;
      for (const option of institutionSelect.options) {
        if (!option.value) continue;
        const visible = !query || option.textContent.toLocaleLowerCase().includes(query);
        option.hidden = !visible;
        if (visible) matches++;
      }
      institutionMessage.textContent = matches
        ? `${matches} matching institution${matches === 1 ? '' : 's'}.`
        : 'No institutions match your search.';
    });
  }).catch(error => {
    institutionMessage.textContent = `Could not load institutions: ${error.message}`;
  });
}

if (authPage === 'login') {
  const params = new URLSearchParams(location.search);
  if (params.get('verified') === '1') document.querySelector('#loginMessage').textContent = 'Your account is verified. Sign in to continue.';
  if (params.get('reset') === 'success') document.querySelector('#loginMessage').textContent = 'Password updated. Sign in with your new password.';
  const loginCategory = document.querySelector('#loginCategory');
  loginCategory.addEventListener('change', () => {
    if (window.CampusNestThemes) {
      const theme = window.CampusNestThemes.apply(loginCategory.value);
      document.querySelector('#authTitle').textContent = theme.headline;
    }
  });
  document.querySelector('#loginForm').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    data.remember_me = form.elements.remember_me.checked;
    setBusy(form, true, 'Signing in…');
    try {
      const result = await authApi('/auth/login', { method: 'POST', body: JSON.stringify(data) });
      location.href = './dashboard.html';
    } catch (error) {
      if (error.data?.verification_required) {
        savePending(error.data.user_id, error.data.verification_token);
        location.href = './verify.html';
      } else {
        document.querySelector('#loginMessage').textContent = error.message;
      }
    } finally { setBusy(form, false); }
  });
}

if (authPage === 'register') {
  const registerRole = document.querySelector('#registerForm [name="role"]');
  const applyRoleFields = () => {
    const student = registerRole.value === 'student';
    document.querySelector('#registerCategory').disabled = !student;
    document.querySelector('#institutionSelect').disabled = !student;
  };
  applyRoleFields();
  registerRole.addEventListener('change', () => {
    applyRoleFields();
  });
  document.querySelector('#registerForm').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    data.guardian_consent = form.elements.guardian_consent?.checked === true;
    const message = document.querySelector('#registerMessage');
    if (data.password !== data.confirm_password) {
      message.textContent = 'Your passwords do not match.';
      return;
    }
    setBusy(form, true, 'Creating account…');
    try {
      const result = await authApi('/auth/register', { method: 'POST', body: JSON.stringify(data) });
      savePending(result.user_id, result.verification_token);
      location.href = './verify.html';
    } catch (error) {
      if (error.data?.user_id && error.data?.verification_token) {
        savePending(error.data.user_id, error.data.verification_token);
        location.href = './verify.html';
      } else message.textContent = error.message;
    } finally { setBusy(form, false); }
  });
}

function updateVerification(status) {
  const phoneRequired = Boolean(status.phone_required);
  const emailVerified = Boolean(status.email_verified);
  const phoneVerified = Boolean(status.phone_verified);
  document.querySelector('#verifyEmailForm').classList.toggle('hidden', emailVerified);
  document.querySelector('#emailVerifiedState').classList.toggle('hidden', !emailVerified);
  document.querySelector('#emailVerifiedState').textContent = emailVerified ? 'Email address verified.' : '';
  document.querySelector('#verifyPhoneForm').classList.toggle('hidden', !phoneRequired || phoneVerified);
  document.querySelector('#phoneVerifiedState').classList.toggle('hidden', !phoneRequired || !phoneVerified);
  document.querySelector('#phoneVerifiedState').textContent = phoneRequired && phoneVerified ? 'Phone number verified.' : '';
  const verified = emailVerified && (!phoneRequired || phoneVerified);
  document.querySelector('#verificationDone').classList.toggle('hidden', !verified);
  const modes = status.delivery_modes || {};
  const developmentDelivery = modes.email === 'development_terminal' || (phoneRequired && modes.phone === 'development_terminal');
  const unconfigured = [];
  if (!emailVerified && modes.email === 'unconfigured') unconfigured.push('email provider credentials');
  if (phoneRequired && !phoneVerified && modes.phone === 'unconfigured') unconfigured.push('Twilio credentials');
  document.querySelector('#verificationIntro').textContent = verified
    ? 'Your account is verified. Sign in to continue.'
    : developmentDelivery
      ? 'Development OTP mode is enabled: codes are printed in the server terminal and are not sent by email or SMS.'
      : unconfigured.length
        ? `Verification delivery is not configured for ${unconfigured.join(' and ')}. Add these settings to .env and restart the server, then request a new code.`
        : 'Enter each code sent to your registered contact methods. Codes expire after ten minutes.';
}

async function loadVerificationStatus(pending) {
  return authApi(`/auth/verification-status?user_id=${encodeURIComponent(pending.userId)}`, {
    headers: { 'X-Verification-Token': pending.token }
  });
}

if (authPage === 'verify') {
  const pending = readPending();
  if (!pending?.userId || !pending?.token) {
    authMessage.textContent = 'Your verification session is unavailable. Sign in to continue.';
  } else {
    loadVerificationStatus(pending).then(updateVerification).catch(error => {
      document.querySelector('#verificationIntro').textContent = error.message;
    });
    for (const channel of ['email', 'phone']) {
      document.querySelector(`#verify${channel === 'email' ? 'Email' : 'Phone'}Form`).addEventListener('submit', async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const message = document.querySelector(`#${channel}OtpMessage`);
        const code = new FormData(form).get('code');
        setBusy(form, true, 'Verifying…');
        try {
          const result = await authApi(`/auth/verify-${channel}`, {
            method: 'POST',
            body: JSON.stringify({ user_id: pending.userId, verification_token: pending.token, code })
          });
          form.reset();
          updateVerification(result);
          if (result.account_status === 'active') sessionStorage.removeItem(pendingKey);
        } catch (error) { message.textContent = error.message; }
        finally { setBusy(form, false); }
      });
    }
    document.querySelectorAll('[data-resend-channel]').forEach(button => button.addEventListener('click', async () => {
      const channel = button.dataset.resendChannel;
      const message = document.querySelector(`#${channel}OtpMessage`);
      button.disabled = true;
      try {
        const result = await authApi('/auth/resend-otp', {
          method: 'POST',
          body: JSON.stringify({ user_id: pending.userId, verification_token: pending.token, channel })
        });
        message.textContent = result.message;
        let seconds = result.resend_after_seconds || 60;
        const original = button.textContent;
        const timer = setInterval(() => {
          seconds--;
          button.textContent = `Resend in ${seconds}s`;
          if (seconds <= 0) {
            clearInterval(timer);
            button.disabled = false;
            button.textContent = original;
          }
        }, 1000);
      } catch (error) {
        message.textContent = error.message;
        button.disabled = false;
      }
    }));
    document.querySelector('#verificationDone').addEventListener('click', () => sessionStorage.removeItem(pendingKey));
  }
}

if (authPage === 'forgot') {
  document.querySelector('#forgotForm').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const identifier = String(new FormData(form).get('identifier') || '').trim();
    setBusy(form, true, 'Sending code…');
    try {
      const result = await authApi('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ identifier }) });
      sessionStorage.setItem('campusNestResetIdentifier', identifier);
      location.href = './reset-password.html';
    } catch (error) { document.querySelector('#forgotMessage').textContent = error.message; }
    finally { setBusy(form, false); }
  });
}

if (authPage === 'reset') {
  const identifier = sessionStorage.getItem('campusNestResetIdentifier');
  if (identifier) document.querySelector('#resetForm [name="identifier"]').value = identifier;
  document.querySelector('#resetForm').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    if (data.password !== data.confirm_password) {
      document.querySelector('#resetMessage').textContent = 'Your passwords do not match.';
      return;
    }
    setBusy(form, true, 'Updating password…');
    try {
      await authApi('/auth/reset-password', { method: 'POST', body: JSON.stringify(data) });
      sessionStorage.removeItem('campusNestResetIdentifier');
      location.href = './login.html?reset=success';
    } catch (error) { document.querySelector('#resetMessage').textContent = error.message; }
    finally { setBusy(form, false); }
  });
}
