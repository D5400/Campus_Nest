(async () => {
  const root = document.querySelector('#dashboardRoot');
  try {
    const response = await fetch('./dashboard-shell.html');
    if (!response.ok) throw new Error(`Could not load the dashboard (${response.status}).`);
    root.innerHTML = await response.text();
    const themeScript = document.createElement('script');
    themeScript.src = './institution-themes.js';
    themeScript.onload = () => {
      const script = document.createElement('script');
      script.src = './app.js';
      document.body.appendChild(script);
    };
    document.body.appendChild(themeScript);
  } catch (error) {
    root.textContent = error.message;
  }
})();
