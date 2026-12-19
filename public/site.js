const menuToggle = document.querySelector('#menuToggle');
const mainNav = document.querySelector('#mainNav');
const siteHeader = document.querySelector('.site-header');
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[character]));

if (menuToggle && mainNav) {
  siteHeader?.classList.add('advanced-nav');
  menuToggle.innerHTML = '<span class="menu-toggle-lines" aria-hidden="true"></span>';

  const drawer = document.createElement('aside');
  drawer.id = 'campusNestDrawer';
  drawer.className = 'slide-nav';
  drawer.setAttribute('role', 'dialog');
  drawer.setAttribute('aria-modal', 'true');
  drawer.setAttribute('aria-label', 'Main navigation');
  drawer.setAttribute('aria-hidden', 'true');

  const backdrop = document.createElement('div');
  backdrop.className = 'nav-backdrop';
  backdrop.setAttribute('aria-hidden', 'true');

  const currentPage = location.pathname.split('/').pop() || 'index.html';
  const links = [
    ['index.html', 'Home', '⌂'],
    ['accommodation.html', 'Find Accommodation', '⌕'],
    ['how-it-works.html', 'How It Works', '◎'],
    ['roommates.html', 'Roommates', '♙'],
    ['dashboard-bookings.html', 'Bookings', '▦'],
    ['safety.html', 'Safety Centre', '◇']
  ];
  const drawerLinks = links.map(([page, label, icon]) => {
    const active = page === currentPage;
    return `<a href="./${page}" class="slide-nav-link${active ? ' active' : ''}"${active ? ' aria-current="page"' : ''}><span class="slide-nav-icon" aria-hidden="true">${icon}</span><span>${label}</span><span class="slide-nav-arrow" aria-hidden="true">›</span></a>`;
  }).join('');

  drawer.innerHTML = `
    <div class="slide-nav-top">
      <a class="brand" href="./index.html" aria-label="Campus Nest home"><span class="brand-mark">CN</span><span>campus<span class="brand-accent">nest</span><small>Navigation</small></span></a>
      <button class="slide-nav-close" type="button" aria-label="Close navigation">×</button>
    </div>
    <nav class="slide-nav-links" aria-label="Primary navigation">${drawerLinks}</nav>
    <div class="slide-nav-account" id="slideNavAccount">
      <p>Ready to find your space?</p>
      <div class="slide-nav-actions"><a class="btn btn-quiet" href="./login.html">Log in</a><a class="btn btn-primary" href="./register.html">Sign up</a></div>
    </div>`;

  document.body.append(drawer, backdrop);

  let lastFocused = null;
  const focusableSelector = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

  const setMenu = open => {
    if (open) lastFocused = document.activeElement;
    drawer.classList.toggle('open', open);
    backdrop.classList.toggle('open', open);
    drawer.setAttribute('aria-hidden', String(!open));
    menuToggle.setAttribute('aria-expanded', String(open));
    menuToggle.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
    document.body.classList.toggle('nav-open', open);
    if (open) {
      requestAnimationFrame(() => drawer.querySelector('.slide-nav-close')?.focus());
    } else if (lastFocused instanceof HTMLElement) {
      lastFocused.focus();
    }
  };

  menuToggle.addEventListener('click', () => setMenu(menuToggle.getAttribute('aria-expanded') !== 'true'));
  drawer.querySelector('.slide-nav-close').addEventListener('click', () => setMenu(false));
  backdrop.addEventListener('click', () => setMenu(false));

  drawer.addEventListener('click', event => {
    if (event.target.closest('a')) setMenu(false);
  });

  document.addEventListener('keydown', event => {
    if (!drawer.classList.contains('open')) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      setMenu(false);
    }
    if (event.key === 'Tab') {
      const focusable = [...drawer.querySelectorAll(focusableSelector)];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  window.addEventListener('resize', () => {
    if (drawer.classList.contains('open') && window.innerWidth > 900) {
      drawer.style.setProperty('--drawer-width', '320px');
    }
  });

  fetch('/api/auth/me', { credentials: 'same-origin' })
    .then(response => response.ok ? response.json() : { user: null })
    .then(({ user }) => {
      const account = document.querySelector('#slideNavAccount');
      if (!account) return;
      if (!user) {
        account.innerHTML = '<p>Ready to find your space?</p><div class="slide-nav-actions"><a class="btn btn-quiet" href="./login.html">Log in</a><a class="btn btn-primary" href="./register.html">Sign up</a></div>';
        return;
      }
      const initials = String(user.full_name || 'User').split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpper();
      account.innerHTML = `<div class="slide-nav-profile"><span class="header-account">${escapeHtml(initials)}</span><div><b>${escapeHtml(user.full_name || 'User')}</b><small>${escapeHtml(String(user.role || 'Member').replaceAll('_', ' '))}</small></div></div><a class="btn btn-primary btn-block" href="./dashboard.html">Open Dashboard</a>`;
    })
    .catch(() => {});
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
