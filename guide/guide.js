  const macKey = (t) => t.replace(/Ctrl\+((?:Shift\+)?)(\S+)/g, (_m, shift, key) => (shift ? '⇧' : '') + '⌘' + (/^(scroll|click)$/.test(key) ? '+' : '') + key);
  const keys = [...document.querySelectorAll('kbd')].map((el) => [el, el.textContent]);
  const show = (mac) => {
    for (const [el, text] of keys) el.textContent = mac ? macKey(text) : text;
    for (const el of document.querySelectorAll('.mac')) el.hidden = !mac;
    for (const el of document.querySelectorAll('.win')) el.hidden = mac;
  };
  const box = document.getElementById('keys');
  const start = /Mac/.test(navigator.platform) ? 'mac' : 'win';
  box.hidden = false;
  box.querySelector(`[value=${start}]`).checked = true;
  box.addEventListener('change', (e) => show(e.target.value === 'mac'));
  show(start === 'mac');

// Added for the separate pages: remember the choice of keys from page to page, and show the current chapter in the menu.
{
  const choice = document.getElementById('keys');
  try {
    const saved = choice.querySelector('[value="' + localStorage.getItem('guide-keys') + '"]');
    if (saved && !saved.checked) {
      saved.checked = true;
      saved.dispatchEvent(new Event('change', { bubbles: true }));
    }
    choice.addEventListener('change', (e) => localStorage.setItem('guide-keys', e.target.value));
  } catch { /* storage is blocked: every page starts with the keys of this computer */ }
  const side = document.querySelector('.side');
  side.scrollTop = side.querySelector('[aria-current]').offsetTop - side.clientHeight / 2;
}
