(async () => {
  const root = document.querySelector('#authRoot');
  try {
    const response = await fetch('./auth-shell.html');
    if (!response.ok) throw new Error(`Could not load the account page (${response.status}).`);
    root.innerHTML = await response.text();
    const themeScript = document.createElement('script');
    themeScript.src = './institution-themes.js';
    themeScript.onload = () => {
      const script = document.createElement('script');
      script.src = './auth.js';
      document.body.appendChild(script);
    };
    document.body.appendChild(themeScript);
  } catch (error) {
    root.textContent = error.message;
  }
})();
