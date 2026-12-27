/**
 * The theme's tooltip, after shadcn's. Hovering an element with `data-tooltip`, or reaching it by keyboard, shows that
 * text in a dark label above it, or below when there's no room above, kept inside the window. One popover in the top
 * layer serves the page, so a dialog or a scrolling drawer never clips it. A swatch's radio sits outside its label, so
 * focus finds the label's tooltip. Touch shows none, and a press closes it until the pointer leaves. A tooltip repeats
 * a name its trigger already has, such as a swatch's hidden label, so screen readers skip it.
 */
(() => {
  const GAP = 4;
  const MARGIN = 8;
  let tip = null;
  let current = null;
  let pressed = null;

  const triggerOf = (element) => {
    if (!(element instanceof Element)) return null;
    return element.closest('[data-tooltip]') ?? element.labels?.[0]?.closest('[data-tooltip]') ?? null;
  };

  const create = () => {
    const element = document.createElement('div');
    element.className = 'ui-tooltip';
    element.setAttribute('role', 'tooltip');
    element.setAttribute('aria-hidden', 'true');
    element.popover = 'manual';
    return element;
  };

  const place = (trigger) => {
    const anchor = trigger.getBoundingClientRect();
    // Layout sizes, since the opening transition scales the box.
    const width = tip.offsetWidth;
    const height = tip.offsetHeight;
    const above = anchor.top - GAP - height;
    const side = above >= MARGIN ? 'top' : 'bottom';
    const center = anchor.left + anchor.width / 2;
    const left = Math.min(Math.max(center - width / 2, MARGIN), document.documentElement.clientWidth - MARGIN - width);
    tip.dataset.side = side;
    tip.style.left = `${left}px`;
    tip.style.top = `${side === 'top' ? above : anchor.bottom + GAP}px`;
    tip.style.setProperty('--ui-tooltip-arrow', `${center - left}px`);
  };

  const show = (trigger) => {
    const text = trigger.dataset.tooltip;
    if (!text) return;
    tip ??= create();
    // Inside a modal dialog, the rest of the page is inert, so the tooltip joins the dialog.
    const host = trigger.closest('dialog') ?? document.body;
    if (tip.parentElement !== host) host.append(tip);
    tip.textContent = text;
    if (!tip.matches(':popover-open')) tip.showPopover();
    current = trigger;
    place(trigger);
  };

  const hide = () => {
    current = null;
    if (tip?.matches(':popover-open')) tip.hidePopover();
  };

  document.addEventListener('pointerover', (event) => {
    if (event.pointerType === 'touch') return;
    const trigger = event.target instanceof Element ? event.target.closest('[data-tooltip]') : null;
    if (trigger && trigger !== current && trigger !== pressed) show(trigger);
  });

  document.addEventListener('pointerout', (event) => {
    const trigger = event.target instanceof Element ? event.target.closest('[data-tooltip]') : null;
    if (!trigger || trigger.contains(event.relatedTarget)) return;
    if (trigger === pressed) pressed = null;
    if (trigger === current) hide();
  });

  document.addEventListener('pointerdown', (event) => {
    const trigger = event.target instanceof Element ? event.target.closest('[data-tooltip]') : null;
    if (!trigger) return;
    pressed = trigger;
    if (trigger === current) hide();
  });

  document.addEventListener('focusin', (event) => {
    const trigger = triggerOf(event.target);
    if (trigger && event.target.matches(':focus-visible')) show(trigger);
  });

  document.addEventListener('focusout', (event) => {
    if (current && triggerOf(event.target) === current) hide();
  });

  // Escape closes the tooltip first, and only then what's around it, such as a dialog.
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !current) return;
    event.preventDefault();
    hide();
  });

  window.addEventListener('scroll', hide, { capture: true, passive: true });
  window.addEventListener('resize', hide);
})();
