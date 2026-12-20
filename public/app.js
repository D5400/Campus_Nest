const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const escapeHtml = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = value => value == null ? 'Price on request' : new Intl.NumberFormat('en-GH', { style: 'currency', currency: 'GHS', maximumFractionDigits: 0 }).format(value);
const toast = message => { const el = $('#toast'); if (!el) return; el.textContent = message; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 3000) };
async function api(path, options = {}) {
  const opts = {
    ...options,
    credentials: options.credentials || 'same-origin',
    headers: {
      ...(options.body && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    }
  };
  const res = await fetch('/api' + path, opts); let data = {}; try { data = await res.json() } catch { }
  if (!res.ok) { const error = new Error(data.error || 'Something went wrong.'); error.status = res.status; error.data = data; throw error; } return data;
}
// Homepage behavior: search, authentication and listing interactions.
(() => {
  if (!document.querySelector('#heroSearch')) return;
  let authMode = 'login', currentUser = null, openPropertyId = null, pendingAuthAction = null;
  let pendingAuthUserId = null, pendingAuthToken = null;
  const pageSections = { discover: '#discover', how: '#how', roommates: '#roommates', safety: '#safety' };
  const pageTitles = { home: 'Campus Nest | Find Your Space. Feel at Home.', discover: 'Accommodation | Campus Nest', how: 'How it works | Campus Nest', roommates: 'Roommates | Campus Nest', safety: 'Safety | Campus Nest' };
  let currentMainPage = new URLSearchParams(location.search).get('page') || 'home';
  if (!Object.prototype.hasOwnProperty.call(pageTitles, currentMainPage)) currentMainPage = 'home';
  function applyMainPage(page) {
    currentMainPage = Object.prototype.hasOwnProperty.call(pageTitles, page) ? page : 'home';
    const activeSelector = pageSections[currentMainPage];
    $$('main > section').forEach(section => { section.hidden = Boolean(activeSelector && !section.matches(activeSelector)); });
    $('#mainNav').querySelectorAll('a').forEach(link => {
      const active = new URL(link.href).searchParams.get('page') === currentMainPage;
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    document.title = pageTitles[currentMainPage];
  }
  applyMainPage(currentMainPage);
  function card(p) { return `<article class="property-card"><button class="property-open" type="button" data-property="${p.id}" aria-label="View ${escapeHtml(p.title)} details"><div class="property-image">${p.cover_image ? `<img src="${escapeHtml(p.cover_image)}" alt="${escapeHtml(p.title)}" loading="lazy">` : '⌂ Property photograph'}</div><div class="property-info"><span class="status-pill">${p.verification_status === 'verified' ? 'Verified listing' : 'Listing reviewed'}</span><h3>${escapeHtml(p.title)}</h3><div class="property-location">⌖ ${escapeHtml(p.town)}, ${escapeHtml(p.region)}</div><div class="property-meta"><div class="price">${money(p.min_price)} <small>/ stated rent</small></div><span class="text-link">View details →</span></div></div></button></article>` }
  let listingFilters = {}, listingPage = 1;
  async function loadListings(params = listingFilters, append = false) {
    const grid = $('#listingGrid');
    let targetPage = listingPage;
    if (!append) { listingFilters = params; targetPage = 1; grid.innerHTML = '<div class="empty-state"><p>Loading accommodation…</p></div>'; }
    else { $('#loadMoreListings')?.remove(); targetPage = listingPage + 1; }
    try {
      const query = new URLSearchParams({ ...listingFilters, page: String(targetPage) });
      const rows = await api('/properties?' + query);
      if (!rows.length && !append) { grid.innerHTML = '<div class="empty-state"><div class="empty-icon">⌂</div><h3>No matching listings yet</h3><p>Try another location or remove some filters.</p></div>'; return; }
      if (!append) grid.innerHTML = '';
      if (rows.length) grid.insertAdjacentHTML('beforeend', rows.map(card).join(''));
      listingPage = targetPage;
      if (rows.length === 12) grid.insertAdjacentHTML('beforeend', '<button class="btn btn-outline load-more" id="loadMoreListings" type="button">Load more listings</button>');
    } catch (error) {
      if (!append) grid.innerHTML = `<div class="empty-state"><h3>Could not load listings</h3><p>${escapeHtml(error.message)}</p><small>Make sure the server and MySQL database are running.</small></div>`;
      else { toast(`Could not load more listings: ${error.message}`); grid.insertAdjacentHTML('beforeend', '<button class="btn btn-outline load-more" id="loadMoreListings" type="button">Try loading more listings again</button>'); }
    }
  }
  function showPropertyDetails(property) {
    const p = property, rooms = p.rooms || [], available = rooms.filter(room => ['available', 'limited'].includes(room.availability));
    const images = (p.images || []).slice(0, 4);
    const amenities = (p.amenities || []).map(item => `<span class="amenity-chip">${escapeHtml(item.name)}</span>`).join('');
    const roomRows = rooms.map(room => {
      const roomType = String(room.room_type || 'room').replaceAll('_', ' ');
      return `<article class="detail-room"><div><b>${escapeHtml(room.room_code)} · ${escapeHtml(roomType)}</b><small>${room.available_beds} available bed(s) · capacity ${room.capacity}</small></div><strong>${money(room.rent_amount)}<small> rent</small></strong></article>`;
    }).join('');
    const roomOptions = available.map(room => {
      const roomType = String(room.room_type || 'room').replaceAll('_', ' ');
      return `<option value="${room.id}">${escapeHtml(room.room_code)} · ${escapeHtml(roomType)} · ${money(room.rent_amount)}</option>`;
    }).join('');
    $('#propertyDetails').innerHTML = `
  <div class="property-detail-gallery">${images.length ? images.map(image => `<img src="${escapeHtml(image.image_path)}" alt="${escapeHtml(p.title)}" loading="lazy">`).join('') : '<div class="property-detail-placeholder">⌂ <span>Accommodation photos</span></div>'}</div>
  <span class="eyebrow">${p.verification_status === 'verified' ? 'VERIFIED LISTING' : 'LISTING DETAILS'}</span>
  <h2 id="propertyModalTitle">${escapeHtml(p.title)}</h2>
  <p class="property-location">${escapeHtml(p.address)}, ${escapeHtml(p.town)}, ${escapeHtml(p.region)}${p.landmark ? ` · Near ${escapeHtml(p.landmark)}` : ''}</p>
  <p class="property-description">${escapeHtml(p.description || 'Contact the property owner for more details.')}</p>
  ${amenities ? `<div class="amenity-list">${amenities}</div>` : ''}
  <h3 class="detail-subheading">Available rooms</h3>
  ${roomRows || '<p class="detail-muted">No room information is available for this listing yet.</p>'}
  <div class="detail-actions">
   <button class="btn btn-outline" type="button" data-favourite="${p.id}">${currentUser ? 'Save listing' : 'Sign in to save'}</button>
   ${currentUser ? `<button class="btn btn-outline" type="button" data-message-owner="${p.owner_id}" data-property="${p.id}">Message owner</button><button class="btn btn-quiet" type="button" data-report-property="${p.id}">Report listing</button>` : ''}
   ${available.length ? `<form id="viewingRequestForm" class="viewing-request">
    <label>Room<select name="room_id" required>${roomOptions}</select></label>
    <label>Preferred move-in date<input name="move_in_date" type="date" min="${new Date().toISOString().slice(0, 10)}" required></label>
    <label>Request type<select name="request_type"><option value="viewing">Arrange a viewing</option><option value="reservation">Request a reservation</option></select></label>
    <label>Message (optional)<textarea name="student_message" rows="2" maxlength="1000" placeholder="Share any questions or timing preferences"></textarea></label>
    <button class="btn btn-primary" type="submit">Send request</button>
    <p class="form-message" id="viewingMessage" role="status"></p>
   </form>`: '<p class="detail-muted">There are no rooms currently available to request.</p>'}
  </div>`;
  }
  async function openProperty(id) { openPropertyId = id; $('#propertyModal').classList.remove('hidden'); $('#propertyDetails').innerHTML = '<div class="empty-state"><h2 id="propertyModalTitle">Loading property details…</h2></div>'; $('#closeProperty').focus(); try { const p = await api(`/properties/${encodeURIComponent(id)}`); if (openPropertyId === id) showPropertyDetails(p); } catch (error) { if (openPropertyId === id) $('#propertyDetails').innerHTML = `<div class="empty-state"><h2 id="propertyModalTitle">Could not load this listing</h2><p>${escapeHtml(error.message)}</p></div>`; } }
  async function toggleFavourite(id) { if (!currentUser) { pendingAuthAction = { type: 'favourite', id }; closeProperty(); setAuth('login'); return; } try { const result = await api(`/properties/${encodeURIComponent(id)}/favourite`, { method: 'POST' }); toast(result.saved ? 'Listing saved to your account.' : 'Listing removed from your saved list.'); } catch (error) { toast(error.message); } }
  async function loadInstitutions() { try { const rows = await api('/institutions'); $('#institutionSelect').innerHTML = '<option value="">Select institution (optional)</option>' + rows.map(i => `<option value="${i.id}">${escapeHtml(i.name)}</option>`).join('') } catch { } }
  function showAuthStage(stage, updateRoute = true) {
    const titles = { login: 'Welcome back', register: 'Create your account', verification: 'Verify your account', forgot: 'Reset your password', reset: 'Choose a new password' };
    if (!Object.prototype.hasOwnProperty.call(titles, stage)) stage = 'login';
    if (updateRoute) {
      const url = new URL(location.href);
      url.searchParams.delete('page');
      url.searchParams.set('auth', stage);
      if (url.href !== location.href) history.pushState({ auth: stage }, '', url);
    }
    document.body.classList.add('auth-page');
    $$('.auth-stage').forEach(section => section.classList.toggle('hidden', section.id !== `${stage}Stage`));
    $('#authTitle').textContent = titles[stage] || titles.login;
    document.title = `${titles[stage] || titles.login} | Campus Nest`;
    $('#authTabs').classList.toggle('hidden', !['login', 'register'].includes(stage));
    $$('[data-auth-tab]').forEach(button => button.classList.toggle('active', button.dataset.authTab === stage));
    authMode = stage;
  }
  function setAuth(mode) { showAuthStage(mode); $('#authModal').classList.remove('hidden'); if (mode === 'login') $('#loginForm').elements.identifier.focus(); }
  function setBusy(form, busy, label) { const button = form.querySelector('button[type="submit"]'); if (!button) return; button.disabled = busy; if (busy) { button.dataset.originalLabel = button.textContent; button.textContent = label || 'Please wait…'; } else { button.textContent = button.dataset.originalLabel || button.textContent; delete button.dataset.originalLabel; } }
  function showVerification(status) {
    const emailVerified = Boolean(status.email_verified), phoneRequired = Boolean(status.phone_required), phoneVerified = Boolean(status.phone_verified);
    $('#verifyEmailForm').classList.toggle('hidden', emailVerified);
    $('#emailVerifiedState').classList.toggle('hidden', !emailVerified);
    $('#emailVerifiedState').textContent = emailVerified ? 'Email address verified.' : '';
    $('#verifyPhoneForm').classList.toggle('hidden', !phoneRequired || phoneVerified);
    $('#phoneVerifiedState').classList.toggle('hidden', !phoneRequired || !phoneVerified);
    $('#phoneVerifiedState').textContent = phoneRequired && phoneVerified ? 'Phone number verified.' : '';
    const ready = emailVerified && (!phoneRequired || phoneVerified);
    $('#verificationDone').classList.toggle('hidden', !ready);
    const modes = status.delivery_modes || {};
    const developmentDelivery = modes.email === 'development_terminal' || (phoneRequired && modes.phone === 'development_terminal');
    const unconfigured = [];
    if (!emailVerified && modes.email === 'unconfigured') unconfigured.push('email provider credentials');
    if (phoneRequired && !phoneVerified && modes.phone === 'unconfigured') unconfigured.push('Twilio credentials');
    $('#verificationIntro').textContent = ready
      ? 'Your account is verified. Sign in to continue.'
      : developmentDelivery
        ? 'Development OTP mode is enabled: codes are printed in the server terminal and are not sent by email or SMS.'
        : unconfigured.length
          ? `Verification delivery is not configured for ${unconfigured.join(' and ')}. Add these settings to .env and restart the server, then request a new code.`
          : 'Enter each code sent to your registered contact methods. Codes expire after ten minutes.';
  }
  async function loadVerificationStatus() {
    if (!pendingAuthUserId) return;
    const status = await api(`/auth/verification-status?user_id=${encodeURIComponent(pendingAuthUserId)}`, { headers: { 'X-Verification-Token': pendingAuthToken } });
    showVerification(status);
  }
  async function completeLogin(user) {
    currentUser = user;
    $('#authModal').classList.add('hidden');
    $('#accountBtn').classList.remove('hidden');
    $('#accountBtn').textContent = (user.full_name || 'ME').slice(0, 2).toUpperCase();
    $$('[data-open-auth]').forEach(button => button.classList.add('hidden'));
    if (pendingAuthAction) {
      const action = pendingAuthAction; pendingAuthAction = null;
      if (action.type === 'favourite') await api(`/properties/${encodeURIComponent(action.id)}/favourite`, { method: 'POST' });
      if (action.type === 'request') await api('/bookings', { method: 'POST', body: JSON.stringify(action.data) });
    }
    location.href = './dashboard.html';
  }
  function openDashboard() { if (!currentUser) return; location.href = './dashboard.html'; }
  async function checkSession() { try { const d = await api('/auth/me'); currentUser = d.user; if (currentUser) { $('#accountBtn').classList.remove('hidden'); $('#accountBtn').textContent = (currentUser.full_name || 'ME').slice(0, 2).toUpperCase(); $$('[data-open-auth]').forEach(b => b.classList.add('hidden')); } } catch { } }
  $('#loginForm').addEventListener('submit', async event => {
    event.preventDefault(); const form = event.currentTarget, data = Object.fromEntries(new FormData(form)); data.remember_me = form.elements.remember_me.checked;
    $('#loginMessage').textContent = ''; setBusy(form, true, 'Signing in…');
    try { const result = await api('/auth/login', { method: 'POST', body: JSON.stringify(data) }); await completeLogin(result.user); }
    catch (error) {
      if (error.data?.verification_required) { pendingAuthUserId = error.data.user_id; pendingAuthToken = error.data.verification_token; showAuthStage('verification'); try { await loadVerificationStatus(); } catch (statusError) { $('#verificationIntro').textContent = statusError.message; } }
      else $('#loginMessage').textContent = error.message;
    } finally { setBusy(form, false); }
  });
  $('#registerForm').addEventListener('submit', async event => {
    event.preventDefault(); const form = event.currentTarget, data = Object.fromEntries(new FormData(form));
    $('#registerMessage').textContent = '';
    if (data.password !== data.confirm_password) { $('#registerMessage').textContent = 'Your passwords do not match.'; return; }
    setBusy(form, true, 'Creating account…');
    try {
      const result = await api('/auth/register', { method: 'POST', body: JSON.stringify(data) });
      pendingAuthUserId = result.user_id; pendingAuthToken = result.verification_token;
      $('#verificationIntro').textContent = result.message;
      showAuthStage('verification');
      await loadVerificationStatus();
    } catch (error) {
      if (error.data?.user_id) { pendingAuthUserId = error.data.user_id; pendingAuthToken = error.data.verification_token; showAuthStage('verification'); $('#verificationIntro').textContent = error.message; try { await loadVerificationStatus(); } catch (statusError) { $('#verificationIntro').textContent = statusError.message; } }
      else $('#registerMessage').textContent = error.message;
    } finally { setBusy(form, false); }
  });
  async function submitVerification(form, channel) {
    const message = $(`#${channel}OtpMessage`), code = new FormData(form).get('code');
    message.textContent = ''; setBusy(form, true, 'Verifying…');
    try {
      const result = await api(`/auth/verify-${channel}`, { method: 'POST', body: JSON.stringify({ user_id: pendingAuthUserId, verification_token: pendingAuthToken, code }) });
      form.reset(); showVerification(result); if (result.account_status === 'active') pendingAuthToken = null;
    } catch (error) { message.textContent = error.message; }
    finally { setBusy(form, false); }
  }
  $('#verifyEmailForm').addEventListener('submit', event => { event.preventDefault(); submitVerification(event.currentTarget, 'email'); });
  $('#verifyPhoneForm').addEventListener('submit', event => { event.preventDefault(); submitVerification(event.currentTarget, 'phone'); });
  $$('[data-resend-channel]').forEach(button => button.addEventListener('click', async () => {
    const channel = button.dataset.resendChannel, message = $(`#${channel}OtpMessage`);
    button.disabled = true; message.textContent = '';
    try {
      const result = await api('/auth/resend-otp', { method: 'POST', body: JSON.stringify({ user_id: pendingAuthUserId, verification_token: pendingAuthToken, channel }) });
      message.textContent = result.message; let seconds = result.resend_after_seconds || 60;
      const original = button.textContent;
      const timer = setInterval(() => { seconds -= 1; button.textContent = `Resend in ${seconds}s`; if (seconds <= 0) { clearInterval(timer); button.disabled = false; button.textContent = original; } }, 1000);
    } catch (error) { message.textContent = error.message; button.disabled = false; }
  }));
  $('#verificationDone').addEventListener('click', () => { pendingAuthUserId = null; pendingAuthToken = null; showAuthStage('login'); $('#loginMessage').textContent = 'Account verified. Sign in to continue.'; });
  $('#forgotForm').addEventListener('submit', async event => {
    event.preventDefault(); const form = event.currentTarget, identifier = String(new FormData(form).get('identifier') || '').trim();
    $('#forgotMessage').textContent = ''; setBusy(form, true, 'Sending code…');
    try { const result = await api('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ identifier }) }); $('#resetForm').elements.identifier.value = identifier; $('#forgotMessage').textContent = result.message; showAuthStage('reset'); }
    catch (error) { $('#forgotMessage').textContent = error.message; }
    finally { setBusy(form, false); }
  });
  $('#resetForm').addEventListener('submit', async event => {
    event.preventDefault(); const form = event.currentTarget, data = Object.fromEntries(new FormData(form));
    $('#resetMessage').textContent = '';
    if (data.password !== data.confirm_password) { $('#resetMessage').textContent = 'Your passwords do not match.'; return; }
    setBusy(form, true, 'Updating password…');
    try { const result = await api('/auth/reset-password', { method: 'POST', body: JSON.stringify(data) }); showAuthStage('login'); $('#loginMessage').textContent = result.message; form.reset(); }
    catch (error) { $('#resetMessage').textContent = error.message; }
    finally { setBusy(form, false); }
  });
  $$('[data-auth-stage]').forEach(button => button.addEventListener('click', () => showAuthStage(button.dataset.authStage)));
  $$('[data-toggle-password]').forEach(button => button.addEventListener('click', () => {
    const input = button.parentElement.querySelector('input'), visible = input.type === 'password'; input.type = visible ? 'text' : 'password'; button.textContent = visible ? 'Hide' : 'Show'; button.setAttribute('aria-label', `${visible ? 'Hide' : 'Show'} password`);
  }));
  $$('[data-open-auth]').forEach(b => b.addEventListener('click', () => setAuth(b.dataset.openAuth)));
  $$('[data-auth-tab]').forEach(b => b.addEventListener('click', () => setAuth(b.dataset.authTab)));
  const dismissAuth = () => {
    $('#authModal').classList.add('hidden');
    document.body.classList.remove('auth-page');
    pendingAuthAction = null; pendingAuthUserId = null; pendingAuthToken = null;
    const url = new URL(location.href);
    url.searchParams.delete('auth');
    history.pushState({}, '', url);
    applyMainPage(url.searchParams.get('page') || 'home');
  };
  $('#closeAuth').addEventListener('click', dismissAuth);
  $('#authModal').addEventListener('click', e => { if (e.target.id === 'authModal') dismissAuth(); });
  const closeProperty = () => { $('#propertyModal').classList.add('hidden'); openPropertyId = null; };
  $('#closeProperty').addEventListener('click', closeProperty);
  $('#propertyModal').addEventListener('click', e => { if (e.target.id === 'propertyModal') closeProperty(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { dismissAuth(); closeProperty(); } });
  $('#listingGrid').addEventListener('click', e => { const more = e.target.closest('#loadMoreListings'); if (more) { loadListings(listingFilters, true); return; } const property = e.target.closest('[data-property]'); if (property) openProperty(property.dataset.property); });
  $('#propertyDetails').addEventListener('click', async e => {
    const favourite = e.target.closest('[data-favourite]');
    if (favourite) toggleFavourite(favourite.dataset.favourite);
    const messageOwner = e.target.closest('[data-message-owner]');
    if (messageOwner) {
      const body = window.prompt('Message the property owner:');
      if (body && body.trim()) {
        try { await api('/conversations', { method: 'POST', body: JSON.stringify({ recipient_id: Number(messageOwner.dataset.messageOwner), property_id: Number(messageOwner.dataset.property), body: body.trim() }) }); toast('Message sent to the property owner.'); } catch (error) { toast(error.message); }
      }
    }
    const reportProperty = e.target.closest('[data-report-property]');
    if (reportProperty) {
      const reason = window.prompt('Report reason (fake_listing, misleading_price, safety, fraud, harassment, or other):');
      if (reason) {
        const details = window.prompt('Additional details (optional):') || '';
        try { await api('/reports', { method: 'POST', body: JSON.stringify({ property_id: Number(reportProperty.dataset.reportProperty), reason, details }) }); toast('Report submitted for review.'); } catch (error) { toast(error.message); }
      }
    }
  });
  $('#propertyDetails').addEventListener('submit', async e => { if (e.target.id !== 'viewingRequestForm') return; e.preventDefault(); const data = Object.fromEntries(new FormData(e.target)); if (!currentUser) { pendingAuthAction = { type: 'request', id: openPropertyId, data }; closeProperty(); setAuth('login'); return; } if (currentUser.role !== 'student') { $('#viewingMessage').textContent = 'Please sign in with a student account to request a viewing.'; return; } $('#viewingMessage').textContent = 'Sending your request…'; try { const result = await api('/bookings', { method: 'POST', body: JSON.stringify(data) }); $('#viewingMessage').textContent = `Request sent. Reference: ${result.reference_code}`; e.target.querySelector('button[type="submit"]').disabled = true; } catch (error) { $('#viewingMessage').textContent = error.message; } });
  $('#accountBtn').addEventListener('click', openDashboard);
  $('#heroSearch').addEventListener('submit', e => {
    e.preventDefault();
    const target = new URL('./index.html', location.href);
    target.searchParams.set('page', 'discover');
    for (const [key, value] of new FormData(e.currentTarget)) if (value) target.searchParams.set(key, value);
    location.href = target.href;
  });
  $('#filterForm').addEventListener('submit', e => { e.preventDefault(); loadListings(Object.fromEntries(new FormData(e.currentTarget))); });
  $('#menuToggle').addEventListener('click', () => { const open = $('#mainNav').classList.toggle('open'); $('#menuToggle').setAttribute('aria-expanded', String(open)); });
  $('#mainNav').addEventListener('click', () => { $('#mainNav').classList.remove('open'); $('#menuToggle').setAttribute('aria-expanded', 'false'); });
  $('#year').textContent = new Date().getFullYear();
  window.addEventListener('popstate', () => {
    const params = new URLSearchParams(location.search), stage = params.get('auth');
    if (stage && ['login', 'register', 'verification', 'forgot', 'reset'].includes(stage)) {
      if (stage === 'verification' && !pendingAuthToken) {
        params.set('auth', 'login');
        history.replaceState({}, '', `${location.pathname}?${params}`);
        showAuthStage('login', false);
        $('#authModal').classList.remove('hidden');
      }
      else { showAuthStage(stage, false); $('#authModal').classList.remove('hidden'); }
    } else {
      $('#authModal').classList.add('hidden');
      document.body.classList.remove('auth-page');
      applyMainPage(params.get('page') || 'home');
    }
  });
  const initialAuth = new URLSearchParams(location.search).get('auth');
  if (initialAuth && ['login', 'register', 'verification', 'forgot', 'reset'].includes(initialAuth)) {
    const stage = initialAuth === 'verification' ? 'login' : initialAuth;
    if (initialAuth === 'verification') {
      const url = new URL(location.href);
      url.searchParams.set('auth', 'login');
      history.replaceState({}, '', url);
    }
    showAuthStage(stage, false);
    $('#authModal').classList.remove('hidden');
  }
  (async () => {
    await checkSession();
    await loadInstitutions();
    if (currentMainPage === 'home' || currentMainPage === 'discover') {
      const params = new URLSearchParams(location.search);
      const filters = Object.fromEntries([...params].filter(([key]) => ['q', 'town', 'type', 'min_price', 'max_price', 'institution_id', 'gender', 'amenity', 'sort'].includes(key)));
      for (const [key, value] of Object.entries(filters)) if ($('#filterForm').elements[key]) $('#filterForm').elements[key].value = value;
      await loadListings(filters);
    }
  })();
})();


// Dashboard behavior: role-based views and account actions.
(() => {
  if (!document.querySelector('#dashNav')) return;
  const esc = escapeHtml;
  let me = null, tab = 'overview';
  const roleMenus = { student: [['overview', 'Overview'], ['bookings', 'My bookings'], ['favourites', 'Saved properties'], ['roommates', 'Roommate matching'], ['messages', 'Messages'], ['notifications', 'Notifications'], ['profile', 'My profile']], landlord: [['overview', 'Overview'], ['properties', 'My properties'], ['add-property', 'Add property'], ['bookings', 'Booking requests'], ['messages', 'Messages'], ['notifications', 'Notifications'], ['profile', 'My profile']], property_manager: [['overview', 'Overview'], ['properties', 'Managed properties'], ['add-property', 'Add property'], ['bookings', 'Booking requests'], ['messages', 'Messages'], ['notifications', 'Notifications'], ['profile', 'My profile']], guardian: [['overview', 'Overview'], ['messages', 'Messages'], ['notifications', 'Notifications'], ['profile', 'My profile']], admin: [['overview', 'Overview'], ['review', 'Listing review'], ['reports', 'Reports & complaints'], ['users', 'User management'], ['analytics', 'Analytics']], moderator: [['overview', 'Overview'], ['review', 'Listing review'], ['reports', 'Reports & complaints'], ['analytics', 'Analytics']], university_admin: [['overview', 'Overview'], ['review', 'Listing review'], ['analytics', 'Analytics']] };
  const dashboardPages = { overview: 'dashboard.html', bookings: 'dashboard-bookings.html', favourites: 'dashboard-favourites.html', roommates: 'dashboard-roommates.html', messages: 'dashboard.html', notifications: 'dashboard-notifications.html', profile: 'dashboard-profile.html', properties: 'dashboard-properties.html', 'add-property': 'dashboard-add-property.html', review: 'dashboard-review.html', reports: 'dashboard-reports.html', users: 'dashboard-users.html', analytics: 'dashboard-analytics.html' };
  function menu() {
    const items = roleMenus[me.role] || roleMenus.student;
    $('#dashNav').innerHTML = items.map(([id, label]) => `<a href="./${dashboardPages[id]}" class="${tab === id ? 'active' : ''}"${tab === id ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  }
  function metric(label, value) { return `<div class="metric-card"><small>${label}</small><strong>${value}</strong></div>` }
  function panel(title, body) { return `<section class="dash-panel"><h3>${title}</h3>${body}</section>` }
  async function show(name) {
    const availableTabs = (roleMenus[me.role] || roleMenus.student).map(([id]) => id);
    if (!availableTabs.includes(name)) name = 'overview';
    tab = name; menu();
    const title = ({ overview: 'Overview', properties: 'My properties', 'add-property': 'Add a property', bookings: 'Booking requests', favourites: 'Saved properties', roommates: 'Roommate matching', messages: 'Messages', notifications: 'Notifications', profile: 'My profile', review: 'Listing review', reports: 'Reports & complaints', users: 'User management', analytics: 'Platform analytics' })[name] || name;
    $('#dashTitle').textContent = title;
    document.title = `${title} | Campus Nest`;
    $('#dashContent').innerHTML = '<div class="dash-panel">Loading…</div>'; try {
      if (name === 'overview') return await overview();
      if (name === 'properties') return await properties();
      if (name === 'add-property') return addProperty();
      if (name === 'bookings') return await bookings();
      if (name === 'favourites') return await favourites();
      if (name === 'roommates') return await roommates();
      if (name === 'messages') return await messages();
      if (name === 'notifications') return await notifications();
      if (name === 'profile') return profile();
      if (name === 'review') return await reviewListings();
      if (name === 'reports') return await reports();
      if (name === 'users') return await users();
      if (name === 'analytics') return await analytics();
    } catch (e) { $('#dashContent').innerHTML = `<div class="dash-panel">${esc(e.message)}</div>`; }
  }
  async function overview() { if (['admin', 'moderator', 'university_admin'].includes(me.role)) { const d = await api('/admin/overview'); $('#dashContent').innerHTML = `<div class="dash-grid">${metric('Registered users', d.users)}${metric('Properties', d.properties)}${metric('Awaiting review', d.pendingListings)}${metric('Open reports', d.openReports)}</div><div class="dash-columns">${panel('Platform snapshot', `<p>Booking records: <b>${d.bookings}</b></p><p>Review pending listings and investigate reports regularly.</p>`)}${panel('Administration tasks', '<p>Approve or reject submitted listings, review complaints and keep account permissions current.</p>')}</div>`; } else if (me.role === 'landlord' || me.role === 'property_manager') { const [p, b] = await Promise.all([api('/my/properties'), api('/my/bookings')]); $('#dashContent').innerHTML = `<div class="dash-grid">${metric('Your properties', p.length)}${metric('Booking requests', b.length)}${metric('Published listings', p.filter(x => x.listing_status === 'published').length)}${metric('Awaiting review', p.filter(x => x.listing_status === 'pending_review').length)}</div>${panel('Recent properties', p.length ? rows(p.slice(0, 5).map(x => [x.title, x.listing_status, money(x.min_price)])) : '<div class="empty-dash">You have not added a property yet.</div>')}`; } else { const b = await api('/my/bookings'); const theme = window.CampusNestThemes ? window.CampusNestThemes.apply(me.student_category) : null; const welcome = theme ? `<h2>${esc(theme.headline)}</h2>` : ''; $('#dashContent').innerHTML = `${welcome}<div class="dash-grid">${metric('Your booking requests', b.length)}${metric('Awaiting response', b.filter(x => x.status === 'pending').length)}${metric('Confirmed', b.filter(x => x.status === 'confirmed').length)}${metric('Notifications', '—')}</div>${panel('Getting started', '<p>Search accommodation, save properties, arrange inspections and keep track of your booking requests here.</p><a class="btn btn-primary" href="./accommodation.html">Explore accommodation</a>')}`; } }
  function rows(items) { return `<div class="data-list">${items.map(x => `<div class="data-row"><div><b>${esc(x[0])}</b><small>${esc(x[1])}</small></div><span>${esc(x[2] || '')}</span></div>`).join('')}</div>` }
  async function properties() { const p = await api('/my/properties'); $('#dashContent').innerHTML = panel('Your accommodation listings', p.length ? `<table class="dash-table"><thead><tr><th>Property</th><th>Location</th><th>Status</th><th>Starting rent</th></tr></thead><tbody>${p.map(x => `<tr><td>${esc(x.title)}</td><td>${esc(x.town)}</td><td>${esc(x.listing_status)}</td><td>${money(x.min_price)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty-dash">No listings yet. Add your first property.</div>') + `<p><button class="btn btn-primary" data-action="add-property">Add a property</button></p>`; }
  function addProperty() {
    $('#dashContent').innerHTML = panel('Submit a property', `<div class="inline-alert">New listings remain unpublished until reviewed by Campus Nest moderators. Add at least one room after creating the listing.</div><form id="propertyForm" class="dash-form"><label>Property name<input name="title" required></label><label>Property type<select name="property_type"><option value="hostel">Hostel</option><option value="private_hostel">Private hostel</option><option value="school_hostel">School hostel</option><option value="self_contained">Self-contained</option><option value="single_room">Single room</option><option value="chamber_hall">Chamber and hall</option><option value="shared_apartment">Shared apartment</option><option value="apartment">Apartment</option></select></label><label>Address<input name="address" required></label><label>Town<input name="town" required></label><label>Region<input name="region" required></label><label>Nearby landmark<input name="landmark"></label><label>Institution<select name="institution_id" id="propInstitution"><option value="">Not specified</option></select></label><label>Gender policy<select name="gender_policy"><option value="any">Any</option><option value="male_only">Male only</option><option value="female_only">Female only</option></select></label><label>Rental duration<select name="rental_duration"><option value="semester">Semester</option><option value="academic_year">Academic year</option><option value="monthly">Monthly</option><option value="flexible">Flexible</option></select></label><label>Latitude <small>Optional</small><input name="latitude" type="number" min="-90" max="90" step="any" placeholder="e.g. 6.0941"></label><label>Longitude <small>Optional</small><input name="longitude" type="number" min="-180" max="180" step="any" placeholder="e.g. -0.2607"></label><label class="full">Description<textarea name="description"></textarea></label><label class="full">Property photos (JPG, PNG or WEBP)<input name="images" type="file" accept="image/jpeg,image/png,image/webp" multiple></label><div class="full"><b>First room details</b></div><label>Room code<input name="room_code" required placeholder="e.g. A101"></label><label>Room type<select name="room_type"><option value="single">Single</option><option value="double">Double</option><option value="triple">Triple</option><option value="shared">Shared</option><option value="entire_apartment">Entire apartment</option><option value="private_bedroom">Private bedroom</option></select></label><label>Rent (GHS)<input name="rent_amount" type="number" min="0" required></label><label>Deposit (GHS)<input name="deposit_amount" type="number" min="0" value="0"></label><label>Available beds<input name="available_beds" type="number" min="1" value="1"></label><label>Capacity<input name="capacity" type="number" min="1" value="1"></label><button class="btn btn-primary">Submit for review</button><p id="propertyMsg" class="form-message full"></p></form>`);
    api('/institutions').then(list => { $('#propInstitution').innerHTML += [...list].map(i => `<option value="${i.id}">${esc(i.name)}</option>`).join('') }).catch(() => { });
    $('#propertyForm').onsubmit = async e => {
      e.preventDefault();
      const form = e.currentTarget;
      const formData = new FormData(form);
      const f = Object.fromEntries(formData.entries());
      delete f.images;
      const room = { room_code: f.room_code, room_type: f.room_type, rent_amount: Number(f.rent_amount), deposit_amount: Number(f.deposit_amount), available_beds: Number(f.available_beds), capacity: Number(f.capacity) };
      delete f.room_code; delete f.room_type; delete f.rent_amount; delete f.deposit_amount; delete f.available_beds; delete f.capacity;
      try {
        const d = await api('/properties', { method: 'POST', body: JSON.stringify({ ...f, rooms: [room] }) });
        const imageFiles = formData.getAll('images').filter(file => file && typeof file === 'object' && file.size);
        if (imageFiles.length) {
          const upload = new FormData();
          imageFiles.forEach(file => upload.append('images', file));
          await api(`/properties/${d.id}/images`, { method: 'POST', body: upload });
        }
        $('#propertyMsg').textContent = `Listing submitted${imageFiles.length ? ' with photos' : ''}. Reference ID: ${d.id}`;
        form.reset();
      } catch (err) { $('#propertyMsg').textContent = err.message; }
    };
  }
  async function bookings() {
    const b = await api('/my/bookings');
    $('#dashContent').innerHTML = panel('Booking and viewing requests', b.length ? `<table class="dash-table"><thead><tr><th>Reference</th><th>Property</th><th>Room</th><th>Status</th><th>Move-in</th><th>Action</th></tr></thead><tbody>${b.map(x => {
      let action = '—';
      if (me.role === 'student' && ['approved', 'awaiting_student_acceptance'].includes(x.status)) action = `<button class="mini-btn good" data-confirm="${x.id}">Confirm</button>`;
      else if (me.role !== 'student' && x.status === 'pending') action = `<button class="mini-btn good" data-status="${x.id}" data-value="approved">Approve</button> <button class="mini-btn bad" data-status="${x.id}" data-value="rejected">Reject</button>`;
      if (me.role === 'student' && ['confirmed', 'completed'].includes(x.status)) action += ` <button class="mini-btn" data-review="${x.id}" data-property="${x.property_id}">Review</button> <button class="mini-btn" data-payment="${x.id}">Report payment</button>`;
      if (me.role === 'student') action += ` <button class="mini-btn bad" data-booking-report="${x.property_id}">Report</button>`;
      return `<tr><td>${esc(x.reference_code)}</td><td>${esc(x.title)}</td><td>${esc(x.room_code)}</td><td>${esc(x.status)}</td><td>${esc(x.move_in_date)}</td><td>${action}</td></tr>`;
    }).join('')}</tbody></table>` : '<div class="empty-dash">No booking requests found.</div>');
    $$('[data-status]').forEach(button => button.onclick = async () => { await api(`/bookings/${button.dataset.status}/status`, { method: 'PATCH', body: JSON.stringify({ status: button.dataset.value }) }); show('bookings') });
    $$('[data-confirm]').forEach(button => button.onclick = async () => { await api(`/bookings/${button.dataset.confirm}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'confirmed' }) }); show('bookings') });
    $$('[data-review]').forEach(button => button.onclick = async () => {
      const rating = Number(window.prompt('Rating (1-5):'));
      const comment = window.prompt('Review comment (optional):') || '';
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) return;
      try { await api('/reviews', { method: 'POST', body: JSON.stringify({ property_id: Number(button.dataset.property), rating, comment }) }); toast('Review submitted.'); } catch (error) { toast(error.message); }
    });
    $$('[data-payment]').forEach(button => button.onclick = async () => {
      const amount = Number(window.prompt('Payment amount (GHS):'));
      const referenceNote = window.prompt('Payment reference or note (optional):') || '';
      if (!Number.isFinite(amount) || amount <= 0) return;
      try { await api('/payments/report', { method: 'POST', body: JSON.stringify({ booking_id: Number(button.dataset.payment), amount, payment_method: 'Direct to landlord', reference_note: referenceNote }) }); toast('Payment report submitted. It is not a verified receipt.'); } catch (error) { toast(error.message); }
    });
    $$('[data-booking-report]').forEach(button => button.onclick = async () => {
      const reason = window.prompt('Report reason (fake_listing, misleading_price, safety, fraud, harassment, or other):');
      if (!reason) return;
      const details = window.prompt('Additional details (optional):') || '';
      try { await api('/reports', { method: 'POST', body: JSON.stringify({ property_id: Number(button.dataset.bookingReport), reason, details }) }); toast('Report submitted.'); } catch (error) { toast(error.message); }
    });
  }
  async function favourites() { const p = await api('/my/favourites'); $('#dashContent').innerHTML = panel('Saved accommodation', p.length ? rows(p.map(x => [x.title, x.town, money(x.min_price)])) : '<div class="empty-dash">You have not saved any properties yet. Browse the public listings to find a place.</div>'); }
  async function roommates() {
    const [profiles, requests] = await Promise.all([api('/roommates'), api('/roommate-requests')]);
    $('#dashContent').innerHTML = panel('Roommate preferences', `<form id="roommateForm" class="dash-form"><label>Study habits<select name="study_habits"><option value="quiet">Quiet</option><option value="moderate">Moderate</option><option value="social">Social</option><option value="any">No preference</option></select></label><label>Gender preference<select name="gender_preference"><option value="any">Any</option><option value="male">Male</option><option value="female">Female</option></select></label><label>Minimum budget (GHS)<input name="budget_min" type="number"></label><label>Maximum budget (GHS)<input name="budget_max" type="number"></label><label>Preferred town<input name="preferred_town"></label><label>Move-in date<input name="move_in_date" type="date"></label><label class="full">Lifestyle / bio<textarea name="bio"></textarea></label><label>Profile visibility<select name="visibility"><option value="visible">Visible to members</option><option value="hidden">Hidden</option></select></label><button class="btn btn-primary">Save preferences</button></form><div id="roommateMsg"></div>`)
      + panel('Potential roommates', profiles.length ? `<div class="data-list">${profiles.map(profile => `<div class="data-row"><div><b>${esc(profile.full_name)}</b><small>${esc(profile.preferred_town || 'Any town')} · ${esc(profile.study_habits)} study habits · GHS ${esc(profile.budget_min ?? '—')}–${esc(profile.budget_max ?? '—')}</small></div><span><button class="mini-btn" data-roommate="${profile.user_id}" data-name="${esc(profile.full_name)}">Request</button> <button class="mini-btn" data-roommate-message="${profile.user_id}" data-name="${esc(profile.full_name)}">Message</button></span></div>`).join('')}</div>` : '<div class="empty-dash">No other visible roommate profiles yet.</div>')
      + panel('Incoming roommate requests', requests.length ? `<div class="data-list">${requests.map(request => `<div class="data-row"><div><b>${esc(request.sender_name)}</b><small>${esc(request.message || '')}</small></div><span>${esc(request.status)}</span></div>`).join('')}</div>` : '<div class="empty-dash">No roommate requests.</div>');
    $('#roommateForm').onsubmit = async e => {
      e.preventDefault();
      try { await api('/roommates/profile', { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))) }); $('#roommateMsg').textContent = 'Preferences saved.'; } catch (error) { $('#roommateMsg').textContent = error.message; }
    };
    $$('[data-roommate]').forEach(button => button.onclick = async () => {
      try {
        await api(`/roommates/${button.dataset.roommate}/request`, { method: 'POST', body: JSON.stringify({ message: `Hi ${button.dataset.name}, I would like to connect about accommodation.` }) });
        toast('Roommate request sent.');
      } catch (error) { toast(error.message); }
    });
    $$('[data-roommate-message]').forEach(button => button.onclick = async () => {
      const body = window.prompt(`Message ${button.dataset.name}:`);
      if (!body || !body.trim()) return;
      try {
        await api('/conversations', { method: 'POST', body: JSON.stringify({ recipient_id: Number(button.dataset.roommateMessage), body: body.trim() }) });
        toast('Message sent.');
      } catch (error) { toast(error.message); }
    });
  }
  async function messages() {
    const conversations = await api('/conversations');
    $('#dashContent').innerHTML = panel('Conversations', conversations.length
      ? `<div class="data-list">${conversations.map(conversation => `<button class="data-row" data-conversation="${conversation.id}"><div><b>Conversation ${conversation.id}</b><small>${esc(conversation.last_body || 'No messages yet')} · ${conversation.last_message ? new Date(conversation.last_message).toLocaleString() : ''}</small></div><span>Open</span></button>`).join('')}</div>`
      : '<div class="empty-dash">No conversations yet. Message a roommate or property owner from their listing.</div>');
    $$('[data-conversation]').forEach(button => button.onclick = async () => {
      const conversationId = button.dataset.conversation;
      const thread = await api(`/conversations/${conversationId}/messages`);
      $('#dashModalContent').innerHTML = `<h2>Conversation</h2><div class="data-list">${thread.length ? thread.map(message => `<div class="data-row"><div><b>${esc(message.sender_name)}</b><small>${esc(message.body)}</small></div><span>${new Date(message.created_at).toLocaleString()}</span></div>`).join('') : '<div class="empty-dash">No messages yet.</div>'}</div><form id="messageForm" class="dash-form"><label class="full">Reply<textarea name="body" required maxlength="5000"></textarea></label><button class="btn btn-primary">Send reply</button></form>`;
      $('#dashModal').classList.remove('hidden');
      $('#messageForm').onsubmit = async event => {
        event.preventDefault();
        try {
          await api(`/conversations/${conversationId}/messages`, { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))) });
          $('#dashModal').classList.add('hidden');
          messages();
        } catch (error) { toast(error.message); }
      };
    });
  }
  async function notifications() { const n = await api('/notifications'); $('#dashContent').innerHTML = panel('Your notifications', n.length ? `<div class="data-list">${n.map(x => `<div class="data-row"><div><b>${esc(x.title)}</b><small>${esc(x.body)} · ${new Date(x.created_at).toLocaleString()}</small></div>${x.is_read ? 'Read' : `<button class="mini-btn" data-read="${x.id}">Mark read</button>`}</div>`).join('')}</div>` : '<div class="empty-dash">No notifications.</div>'); $$('[data-read]').forEach(b => b.onclick = async () => { await api(`/notifications/${b.dataset.read}/read`, { method: 'PATCH' }); notifications() }); }
  function profile() { const theme = window.CampusNestThemes ? window.CampusNestThemes.apply(me.student_category) : null; const categoryName = theme ? theme.name : 'Not specified'; const guardian = me.student_category === 'shs' ? `<label>Guardian / parent<input value="${esc(me.guardian_name || '')}" disabled></label><label>Guardian phone<input value="${esc(me.guardian_phone || '')}" disabled></label><label>Guardian consent<input value="${me.guardian_consent ? 'Confirmed' : 'Not confirmed'}" disabled></label>` : ''; $('#dashContent').innerHTML = panel('Your account', `<form id="profileForm" class="dash-form"><label>Full name<input name="full_name" value="${esc(me.full_name)}" required></label><label>Email<input value="${esc(me.email)}" disabled></label><label>Student category<input value="${esc(categoryName)}" disabled></label><label>Verified phone <small>Contact support to update this number; changes require verification.</small><input name="phone" value="${esc(me.phone || '')}" ${me.phone ? 'readonly' : ''}></label>${guardian}<label>Programme<input name="programme" value="${esc(me.programme || '')}"></label><label>Level<input name="level" value="${esc(me.level || '')}"></label><label>Student ID<input name="student_id" value="${esc(me.student_id || '')}"></label><button class="btn btn-primary">Update profile</button></form>`); $('#profileForm').onsubmit = async e => { e.preventDefault(); try { me = (await api('/profile', { method: 'PATCH', body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))) })).user; $('#userName').textContent = me.full_name; toast('Profile updated') } catch (error) { toast(error.message) } }; }
  async function reviewListings() { const p = await api('/admin/properties'); $('#dashContent').innerHTML = panel('Listings awaiting moderation', p.length ? `<table class="dash-table"><thead><tr><th>Property</th><th>Owner</th><th>Location</th><th>Action</th></tr></thead><tbody>${p.map(x => `<tr><td>${esc(x.title)}</td><td>${esc(x.owner_name)}</td><td>${esc(x.town)}</td><td><button class="mini-btn good" data-review="${x.id}" data-decision="published">Approve</button> <button class="mini-btn bad" data-review="${x.id}" data-decision="rejected">Reject</button></td></tr>`).join('')}</tbody></table>` : '<div class="empty-dash">No listings are waiting for review.</div>'); $$('[data-review]').forEach(b => b.onclick = async () => { await api(`/admin/properties/${b.dataset.review}/review`, { method: 'PATCH', body: JSON.stringify({ decision: b.dataset.decision }) }); reviewListings() }); }
  async function reports() { const r = await api('/admin/reports'); $('#dashContent').innerHTML = panel('Reports and complaints', r.length ? `<table class="dash-table"><thead><tr><th>Reason</th><th>Reporter</th><th>Property</th><th>Status</th><th>Action</th></tr></thead><tbody>${r.map(x => `<tr><td>${esc(x.reason)}</td><td>${esc(x.reporter)}</td><td>${esc(x.property_title || '—')}</td><td>${esc(x.status)}</td><td><button class="mini-btn" data-report="${x.id}">Mark investigating</button></td></tr>`).join('')}</tbody></table>` : '<div class="empty-dash">No reports submitted.</div>'); $$('[data-report]').forEach(b => b.onclick = async () => { await api(`/admin/reports/${b.dataset.report}`, { method: 'PATCH', body: JSON.stringify({ status: 'investigating' }) }); reports() }); }
  async function users() { const u = await api('/admin/users'); $('#dashContent').innerHTML = panel('User management', `<table class="dash-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Category</th><th>Verified</th><th>Account</th><th>Action</th></tr></thead><tbody>${u.map(x => `<tr><td>${esc(x.full_name)}</td><td>${esc(x.email)}</td><td>${esc(x.role)}</td><td>${esc(x.student_category || '—')}</td><td>${x.is_verified ? 'Yes' : 'No'}</td><td>${x.is_active ? 'Active' : 'Disabled'}</td><td><button class="mini-btn" data-user="${x.id}" data-active="${x.is_active ? 0 : 1}">${x.is_active ? 'Disable' : 'Activate'}</button></td></tr>`).join('')}</tbody></table>`); $$('[data-user]').forEach(b => b.onclick = async () => { await api(`/admin/users/${b.dataset.user}`, { method: 'PATCH', body: JSON.stringify({ is_active: !!Number(b.dataset.active) }) }); users(); }); }
  async function analytics() { const a = await api('/admin/analytics'); $('#dashContent').innerHTML = `<div class="dash-columns">${panel('Properties by town', rows(a.byTown.map(x => [x.town, x.properties + ' listings'])))}${panel('Property categories', rows(a.byType.map(x => [x.property_type, x.total + ' listings'])))}</div>${panel('Monthly bookings', rows(a.monthly.map(x => [x.month, x.bookings + ' bookings'])))}`; }
  $('#dashContent').addEventListener('click', e => { if (e.target.closest('[data-action="add-property"]')) location.href = `./${dashboardPages['add-property']}` });
  $('#primaryAction').onclick = () => show(tab);
  $('#logoutBtn').onclick = async () => { await api('/auth/logout', { method: 'POST' }); location.href = './index.html'; };
  $('#dashModalClose').onclick = () => $('#dashModal').classList.add('hidden');
  (async () => {
    try {
      const d = await api('/auth/me'); me = d.user;
      if (!me) { location.href = './index.html'; return; }
      if (window.CampusNestThemes) {
        const theme = window.CampusNestThemes.apply(me.student_category);
        if (me.role === 'student') $('#dashEyebrow').textContent = `${theme.icon} ${theme.name.toUpperCase()} EXPERIENCE`;
      }
      $('#userName').textContent = me.full_name; $('#userRole').textContent = me.role.replaceAll('_', ' '); $('#userInitial').textContent = me.full_name.slice(0, 2).toUpperCase();
      const requestedTab = document.body.dataset.dashboardTab || 'overview';
      show(requestedTab);
    } catch (e) { location.href = './index.html'; }
  })();

})();
