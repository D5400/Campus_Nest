const menuToggle = document.querySelector('#menuToggle');
const mainNav = document.querySelector('#mainNav');
const siteHeader = document.querySelector('.site-header');

if (menuToggle && mainNav) {
  menuToggle.innerHTML = '<span class="menu-toggle-lines" aria-hidden="true"></span>';
  let navBackdrop = document.querySelector('.nav-backdrop');
  if (!navBackdrop) {
    navBackdrop = document.createElement('div');
    navBackdrop.className = 'nav-backdrop';
    document.body.appendChild(navBackdrop);
  }
  const setMenu = open => {
    mainNav.classList.toggle('open', open);
    navBackdrop.classList.toggle('open', open);
    menuToggle.setAttribute('aria-expanded', String(open));
    menuToggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  };
  menuToggle.addEventListener('click', () => {
    setMenu(menuToggle.getAttribute('aria-expanded') !== 'true');
  });
  navBackdrop.addEventListener('click', () => setMenu(false));
  mainNav.addEventListener('click', event => {
    if (event.target.closest('a')) {
      setMenu(false);
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') setMenu(false);
  });
  window.addEventListener('resize', () => {
    if (window.innerWidth > 680) setMenu(false);
  });
}

if (siteHeader) {
  const updateHeader = () => siteHeader.classList.toggle('scrolled', window.scrollY > 12);
  updateHeader();
  window.addEventListener('scroll', updateHeader, { passive: true });
  let navProgress = siteHeader.querySelector('.nav-progress');
  if (!navProgress) {
    navProgress = document.createElement('span');
    navProgress.className = 'nav-progress';
    siteHeader.appendChild(navProgress);
  }
  const updateProgress = () => {
    const scrollable = document.documentElement.scrollHeight - window.innerHeight;
    navProgress.style.width = `${scrollable > 0 ? Math.min(100, window.scrollY / scrollable * 100) : 100}%`;
  };
  updateProgress();
  window.addEventListener('scroll', updateProgress, { passive: true });
}

if (mainNav) {
  const currentPage = location.pathname.split('/').pop() || 'index.html';
  mainNav.querySelectorAll('a').forEach(link => {
    const linkPage = new URL(link.href, location.href).pathname.split('/').pop() || 'index.html';
    const active = linkPage === currentPage;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}

const heroSearch = document.querySelector('#heroSearch');
if (heroSearch) {
  heroSearch.addEventListener('submit', event => {
    event.preventDefault();
    const url = new URL('./accommodation.html', location.href);
    for (const [key, value] of new FormData(heroSearch)) {
      if (value) url.searchParams.set(key, value);
    }
    location.href = url.href;
  });
}

const year = document.querySelector('#year');
if (year) year.textContent = new Date().getFullYear();

const headerActions = document.querySelector('.header-actions');
if (headerActions) {
  fetch('/api/auth/me', { credentials: 'same-origin' })
    .then(response => response.ok ? response.json() : { user: null })
    .then(({ user }) => {
      if (!user) return;
      const initials = String(user.full_name || 'User').split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpper();
      headerActions.innerHTML = `<a class="header-account" href="./dashboard.html" aria-label="Open dashboard">${initials}</a><a class="btn btn-primary" href="./dashboard.html">Dashboard</a>`;
    })
    .catch(() => {});
}
