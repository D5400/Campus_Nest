const menuToggle = document.querySelector('#menuToggle');
const mainNav = document.querySelector('#mainNav');

if (menuToggle && mainNav) {
  menuToggle.addEventListener('click', () => {
    const open = mainNav.classList.toggle('open');
    menuToggle.setAttribute('aria-expanded', String(open));
  });
  mainNav.addEventListener('click', event => {
    if (event.target.closest('a')) {
      mainNav.classList.remove('open');
      menuToggle.setAttribute('aria-expanded', 'false');
    }
  });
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
