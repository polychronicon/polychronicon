// The cards: choosing a card shows its picture and details, and closes the one that was open.
// Without this file, the page shows the details of all cards.
document.documentElement.classList.add('js');

document.addEventListener('DOMContentLoaded', () => {
  const features = [...document.querySelectorAll('.feature')].map((element, i) => {
    const title = element.querySelector('h3');
    const more = element.querySelector('.more');
    const button = document.createElement('button');
    button.type = 'button';
    button.append(...title.childNodes);
    title.append(button);
    more.id = `more-${i + 1}`;
    button.setAttribute('aria-controls', more.id);
    return { element, button, more };
  });

  const show = (chosen) => {
    for (const feature of features) {
      const open = feature === chosen;
      feature.element.classList.toggle('open', open);
      feature.button.setAttribute('aria-expanded', open);
      feature.more.hidden = !open;
    }
  };

  for (const feature of features) {
    feature.button.addEventListener('click', () => {
      const before = feature.button.getBoundingClientRect().top;
      show(feature.more.hidden ? feature : null);
      // If a card above this one closed, keep this one where it was.
      scrollBy(0, feature.button.getBoundingClientRect().top - before);
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!feature.more.hidden) feature.more.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
    });
  }

  // In a wide window the first card is open. In a narrow one, all cards are seen at a glance first.
  show(matchMedia('(min-width: 1000px)').matches ? features[0] : null);
});
