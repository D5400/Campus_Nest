(function () {
  const themes = {
    university: {
      name: 'University', primary: '#1e3a8a', secondary: '#ffffff', accent: '#d6b36a', background: '#f3f6fb', headline: 'Welcome to Campus Nest — Your University Living Experience.', icon: '🎓'
    },
    technical_university: {
      name: 'Technical University', primary: '#1f2937', secondary: '#2563eb', accent: '#60a5fa', background: '#eef4ff', headline: 'Find Your Space. Build Your Future.', icon: '⚙'
    },
    shs: {
      name: 'Senior High School', primary: '#5b5fc7', secondary: '#60a5fa', accent: '#c4b5fd', background: '#f5f3ff', headline: 'Find a Safe and Comfortable Place to Stay.', icon: '🏫'
    },
    nursing: {
      name: 'Nursing and Midwifery', primary: '#0f766e', secondary: '#dff4ef', accent: '#38bdf8', background: '#effaf8', headline: 'Welcome to Campus Nest — Your Home During Your Healthcare Journey.', icon: '✚'
    },
    college_of_education: {
      name: 'College of Education', primary: '#2563a6', secondary: '#15803d', accent: '#dbeafe', background: '#f1f7f3', headline: 'Your Journey to Becoming an Educator Starts Here.', icon: '📚'
    },
    tvet: {
      name: 'Technical and Vocational Institution', primary: '#9a3412', secondary: '#172554', accent: '#fb923c', background: '#fff7ed', headline: 'Your Skills. Your Future. Your Space.', icon: '🛠'
    },
    other_tertiary: {
      name: 'Other Tertiary Institution', primary: '#1d4ed8', secondary: '#ffffff', accent: '#93c5fd', background: '#f4f7fb', headline: 'Welcome to Campus Nest — Your Student Living Experience.', icon: 'CN'
    }
  };

  function apply(category) {
    const theme = themes[category] || themes.other_tertiary;
    const root = document.documentElement;
    root.style.setProperty('--primary-color', theme.primary);
    root.style.setProperty('--secondary-color', theme.secondary);
    root.style.setProperty('--accent-color', theme.accent);
    root.style.setProperty('--background-color', theme.background);
    root.style.setProperty('--green', theme.primary);
    root.style.setProperty('--green2', theme.accent);
    root.style.setProperty('--dark', theme.primary);
    document.body.dataset.category = category || 'other_tertiary';
    return theme;
  }

  window.CampusNestThemes = { themes, apply };
})();
