const $ = selector => document.querySelector(selector);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));
const money = value => value == null
  ? 'Price on request'
  : new Intl.NumberFormat('en-GH', { style: 'currency', currency: 'GHS', maximumFractionDigits: 0 }).format(value);

async function api(path, options = {}) {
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
  if (!response.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}

function propertyCard(property) {
  return `<article class="property-card">
    <button class="property-open" type="button" data-property="${property.id}" aria-label="View ${escapeHtml(property.title)} details">
      <div class="property-image">${property.cover_image ? `<img src="${escapeHtml(property.cover_image)}" alt="${escapeHtml(property.title)}" loading="lazy">` : '⌂ Property photograph'}</div>
      <div class="property-info">
        <span class="status-pill">${property.verification_status === 'verified' ? 'Verified listing' : 'Listing reviewed'}</span>
        <h3>${escapeHtml(property.title)}</h3>
        <div class="property-location">⌖ ${escapeHtml(property.town)}, ${escapeHtml(property.region)}</div>
        <div class="property-meta"><strong class="price">${money(property.min_price)}</strong><span class="text-link">View details →</span></div>
      </div>
    </button>
  </article>`;
}

let page = 1;
let currentUser = null;
let activePropertyId = null;

async function loadProperties(filters = {}, append = false) {
  const grid = $('#listingGrid');
  if (!append) grid.innerHTML = '<div class="empty-state"><p>Loading accommodation…</p></div>';
  else $('#loadMoreListings')?.remove();

  const query = new URLSearchParams({ ...filters, page: String(append ? page + 1 : 1) });
  try {
    const properties = await api(`/properties?${query}`);
    if (!append) grid.innerHTML = '';
    if (!properties.length && !append) {
      grid.innerHTML = '<div class="empty-state"><h3>No matching listings yet</h3><p>Try changing your search filters.</p></div>';
      page = 1;
      return;
    }
    grid.insertAdjacentHTML('beforeend', properties.map(propertyCard).join(''));
    page = append ? page + 1 : 1;
    if (properties.length === 12) grid.insertAdjacentHTML('beforeend', '<button class="btn btn-outline load-more" id="loadMoreListings" type="button">Load more listings</button>');
  } catch (error) {
    if (!append) grid.innerHTML = `<div class="empty-state"><h3>Could not load listings</h3><p>${escapeHtml(error.message)}</p><small>Check that Campus Nest and MySQL are running.</small></div>`;
    else showToast(error.message);
  }
}

function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3000);
}

async function showProperty(id) {
  activePropertyId = id;
  $('#propertyModal').classList.remove('hidden');
  $('#propertyDetails').innerHTML = '<div class="empty-state">Loading property details…</div>';
  try {
    const property = await api(`/properties/${encodeURIComponent(id)}`);
    const rooms = property.rooms || [];
    const availableRooms = rooms.filter(room => ['available', 'limited'].includes(room.availability));
    $('#propertyDetails').innerHTML = `
      <span class="eyebrow">${property.verification_status === 'verified' ? 'VERIFIED LISTING' : 'LISTING DETAILS'}</span>
      <h2 id="propertyModalTitle">${escapeHtml(property.title)}</h2>
      <p class="property-location">${escapeHtml(property.address)}, ${escapeHtml(property.town)}, ${escapeHtml(property.region)}</p>
      <p>${escapeHtml(property.description || 'Contact the property owner for more details.')}</p>
      <div class="amenity-list">${(property.amenities || []).map(item => `<span class="amenity-chip">${escapeHtml(item.name)}</span>`).join('')}</div>
      <h3 class="detail-subheading">Available rooms</h3>
      ${rooms.map(room => `<article class="detail-room"><div><b>${escapeHtml(room.room_code)} · ${escapeHtml(room.room_type)}</b><small>${room.available_beds} available bed(s)</small></div><strong>${money(room.rent_amount)}</strong></article>`).join('') || '<p>No room information is available yet.</p>'}
      <div class="detail-actions">
        <button class="btn btn-outline" type="button" data-favourite="${property.id}">Save listing</button>
        ${availableRooms.length ? `<form id="viewingRequestForm" class="viewing-request">
          <label>Room<select name="room_id" required>${availableRooms.map(room => `<option value="${room.id}">${escapeHtml(room.room_code)} · ${money(room.rent_amount)}</option>`).join('')}</select></label>
          <label>Move-in date<input name="move_in_date" type="date" required></label>
          <label>Request type<select name="request_type"><option value="viewing">Arrange a viewing</option><option value="reservation">Request a reservation</option></select></label>
          <label>Message (optional)<textarea name="student_message" maxlength="1000"></textarea></label>
          <button class="btn btn-primary" type="submit">Send request</button>
          <p id="viewingMessage" class="form-message" role="status"></p>
        </form>` : '<p>No rooms are currently available to request.</p>'}
      </div>`;
  } catch (error) {
    $('#propertyDetails').innerHTML = `<div class="empty-state"><h2>Could not load this listing</h2><p>${escapeHtml(error.message)}</p></div>`;
  }
}

$('#filterForm').addEventListener('submit', event => {
  event.preventDefault();
  loadProperties(Object.fromEntries(new FormData(event.currentTarget)));
});
$('#listingGrid').addEventListener('click', event => {
  const loadMore = event.target.closest('#loadMoreListings');
  if (loadMore) return loadProperties(Object.fromEntries(new FormData($('#filterForm'))), true);
  const property = event.target.closest('[data-property]');
  if (property) showProperty(property.dataset.property);
});
$('#closeProperty').addEventListener('click', () => $('#propertyModal').classList.add('hidden'));
$('#propertyModal').addEventListener('click', event => {
  if (event.target.id === 'propertyModal') $('#propertyModal').classList.add('hidden');
});
$('#propertyDetails').addEventListener('click', async event => {
  const button = event.target.closest('[data-favourite]');
  if (!button) return;
  if (!currentUser) return location.assign('./login.html?next=accommodation.html');
  try {
    const result = await api(`/properties/${encodeURIComponent(button.dataset.favourite)}/favourite`, { method: 'POST' });
    showToast(result.saved ? 'Listing saved.' : 'Listing removed from saved properties.');
  } catch (error) { showToast(error.message); }
});
$('#propertyDetails').addEventListener('submit', async event => {
  if (event.target.id !== 'viewingRequestForm') return;
  event.preventDefault();
  const message = $('#viewingMessage');
  if (!currentUser) return location.assign('./login.html?next=accommodation.html');
  if (currentUser.role !== 'student') {
    message.textContent = 'Sign in with a student account to request a viewing.';
    return;
  }
  try {
    const result = await api('/bookings', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(event.target))) });
    message.textContent = `Request sent. Reference: ${result.reference_code}`;
  } catch (error) { message.textContent = error.message; }
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') $('#propertyModal').classList.add('hidden');
});

(async () => {
  try { currentUser = (await api('/auth/me')).user; } catch {}
  const parameters = new URLSearchParams(location.search);
  const filters = Object.fromEntries([...parameters].filter(([key]) => ['q', 'town', 'type', 'min_price', 'max_price', 'institution_id', 'gender', 'amenity', 'sort'].includes(key)));
  for (const [key, value] of Object.entries(filters)) {
    const field = $('#filterForm').elements[key];
    if (field) field.value = value;
  }
  await loadProperties(filters);
})();
