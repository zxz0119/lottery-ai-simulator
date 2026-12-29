// Keep the actual highlighted control live, even inside a clipped header or stacking context.
function createSpotlight(layer, dismiss) {
  const ring = layer.querySelector('#guide-spotlight');
  const card = layer.querySelector('#guide-card');
  let target = null;
  const blocked = [];
  const observer = new ResizeObserver(place);
  const px = n => Math.round(n) + 'px';

  function place() {
    if (!target) return;
    const width = layer.clientWidth, height = layer.clientHeight;
    const gap = 12, pad = 6;
    const cardHeight = card.scrollHeight + 2;
    let r = target.getBoundingClientRect();
    // In short windows, make room beneath the control instead of covering it.
    if (r.top < 0 || r.bottom > height ||
        (Math.max(r.top, height - r.bottom) < cardHeight + 2 * gap + pad && r.top > 20)) {
      window.scrollBy({top: r.top - 16, behavior: 'instant'});
      r = target.getBoundingClientRect();
    }
    // The header tabs stretch to the full masthead height. Frame their text and hit area.
    const inset = Math.max(0, (r.height - 46) / 2);
    const left = Math.max(2, r.left - pad), right = Math.min(width - 2, r.right + pad);
    const top = Math.max(2, r.top + inset - pad), bottom = Math.min(height - 2, r.bottom - inset + pad);
    Object.assign(ring.style, {left: px(left), top: px(top), width: px(right - left), height: px(bottom - top)});

    const below = height - bottom - 2 * gap, above = top - 2 * gap;
    const showBelow = below >= cardHeight || below >= above;
    card.style.maxHeight = px(Math.max(0, showBelow ? below : above));
    const cardWidth = card.offsetWidth;
    let x = (left + right - cardWidth) / 2;
    if (x < gap) x = left;
    if (x + cardWidth > width - gap) x = right - cardWidth;
    card.style.left = px(Math.max(gap, Math.min(x, width - cardWidth - gap)));
    card.style.top = px(showBelow ? bottom + gap : top - gap - card.offsetHeight);
  }

  function release() {
    observer.disconnect();
    for (const node of blocked) node.inert = false;
    blocked.length = 0;
  }
  function show(control) {
    if (target !== control) {
      release();
      target = control;
      // Inert siblings block mouse, touch and keyboard interaction outside the spotlight.
      for (let node = target; node !== layer.parentElement; node = node.parentElement) {
        for (const other of node.parentElement.children) {
          if (other === node || other === layer || other.inert) continue;
          other.inert = true;
          blocked.push(other);
        }
      }
      if (layer.hidden && window.innerWidth > document.documentElement.clientWidth) {
        document.documentElement.classList.add('guide-gutter');
      }
      layer.hidden = false;
      observer.observe(target);
      observer.observe(card);
      observer.observe(layer);
      card.scrollTop = 0;
      card.focus({preventScroll: true});
    }
    place();
  }
  function hide() {
    release();
    target = null;
    layer.hidden = true;
    document.documentElement.classList.remove('guide-gutter');
  }
  window.addEventListener('scroll', place, {passive: true});
  document.addEventListener('keydown', event => {
    if (!target || document.querySelector('dialog[open]')) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      dismiss();
    } else if (event.key === 'Tab') {
      const controls = [target, ...card.querySelectorAll('button, input')]
        .filter(node => !node.disabled && node.getClientRects().length);
      const index = controls.indexOf(document.activeElement);
      const next = index === -1 ? (event.shiftKey ? controls.length - 1 : 0)
        : (index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length;
      event.preventDefault();
      controls[next].focus();
    }
  });
  return {show, hide};
}
