(async () => {
  const root = document.querySelector('#dashboardRoot');
  try {
    const response = await fetch('./dashboard-shell.html');
    if (!response.ok) throw new Error(`Could not load the dashboard (${response.status}).`);
    root.innerHTML = await response.text();
    const script = document.createElement('script');
    script.src = './app.js';
    document.body.appendChild(script);
  } catch (error) {
    root.textContent = error.message;
  }
})();
