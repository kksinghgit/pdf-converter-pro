document.addEventListener('DOMContentLoaded', () => {
  const nav = document.querySelector('.top-nav');
  if (!nav) return;

  const mobileBtn = nav.querySelector('.mobile-toggle');
  const dropdown = nav.querySelector('.nav-dropdown');
  const dropdownBtn = nav.querySelector('.dropdown-btn');

  if (mobileBtn) {
    mobileBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      nav.classList.toggle('mobile-open');
    });
  }

  if (dropdown && dropdownBtn) {
    dropdownBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dropdown.classList.toggle('open');
    });
  }

  document.addEventListener('click', (e) => {
    if (dropdown && !dropdown.contains(e.target)) {
      dropdown.classList.remove('open');
    }
    if (nav && !nav.contains(e.target)) {
      nav.classList.remove('mobile-open');
    }
  });
});
