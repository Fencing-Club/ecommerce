const DAY = 24 * 60 * 60 * 1000;

// The shop's clock as a Date whose UTC fields read the shop's local time, from an offset such as -0800.
const shopNow = (offset) => {
  const sign = offset.startsWith('-') ? -1 : 1;
  const minutes = sign * (Number(offset.slice(1, 3)) * 60 + Number(offset.slice(3, 5)));
  return new Date(Date.now() + minutes * 60 * 1000);
};

const isBusinessDay = (date) => date.getUTCDay() !== 0 && date.getUTCDay() !== 6;

const addBusinessDays = (date, days) => {
  let result = new Date(date);
  for (let left = days; left > 0; ) {
    result = new Date(result.getTime() + DAY);
    if (isBusinessDay(result)) left -= 1;
  }
  return result;
};

// On phones the buy bar sits along the bottom, where the keyboard opens, so it steps aside while a field that takes
// typing has focus.
const typingOnPhone = () =>
  window.matchMedia('(max-width: 749px)').matches &&
  Boolean(
    document.activeElement?.matches(
      'textarea, [contenteditable]:not([contenteditable="false"]), input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="reset"], [type="range"], [type="color"], [type="file"], [type="hidden"], [type="image"])',
    ),
  );

/**
 * `<product-page>`: the product page's top section (`sections/main-product.liquid`). It opens the photo viewer
 * (`<photo-viewer>`) from the gallery, brings a picked variant's photo to the front, opens Size guide's drawer, shows
 * the buy bar once Add to cart scrolls away and works out the ships line's countdown and dates. `product-options`
 * swaps in fresh markup for each variant, so whatever sits inside it is looked up again after each
 * `product-options:render`. The buy bar sits outside the sticky buy box, so the fixed bar stacks above the rest of the
 * page. It and the photos' badges, which show the chosen variant's saving, take their fresh markup from the event.
 */
class ProductPage extends HTMLElement {
  connectedCallback() {
    window.addEventListener('scroll', this.onScroll, { passive: true });
    window.addEventListener('resize', this.onScroll, { passive: true });
    document.addEventListener('focusin', this.onScroll);
    document.addEventListener('focusout', this.onScroll);
    this.addEventListener('click', this.onClick);
    this.addEventListener('product-options:variant', this.onVariant);
    this.addEventListener('product-options:render', this.onRender);
    this.refresh();
    this.timer = setInterval(() => this.updateDispatch(), 60 * 1000);
  }

  disconnectedCallback() {
    window.removeEventListener('scroll', this.onScroll);
    window.removeEventListener('resize', this.onScroll);
    document.removeEventListener('focusin', this.onScroll);
    document.removeEventListener('focusout', this.onScroll);
    cancelAnimationFrame(this.frame);
    clearInterval(this.timer);
    this.removeEventListener('click', this.onClick);
    this.removeEventListener('product-options:variant', this.onVariant);
    this.removeEventListener('product-options:render', this.onRender);
  }

  refresh() {
    this.buildNav();
    this.showBar();
    this.updateDispatch();
  }

  onRender = (event) => {
    // The buy bar and the photos' badges sit outside product-options, so their fresh markup comes from the fetched
    // section.
    for (const selector of ['[data-product-sticky]', '[data-product-badges]']) {
      const fresh = event.detail?.page?.querySelector(selector);
      const current = this.querySelector(selector);
      if (fresh && current) current.replaceWith(document.importNode(fresh, true));
    }
    this.refresh();
    // Shopify draws the express checkout button on load; fresh markup needs it drawn again.
    window.Shopify?.PaymentButton?.init?.();
  };

  onClick = (event) => {
    if (!(event.target instanceof Element)) return;
    const photo = event.target.closest('[data-photo-open]');
    if (photo) return document.getElementById(photo.getAttribute('aria-controls') ?? '')?.closest('photo-viewer')?.show(Number(photo.dataset.photoOpen ?? 0), photo);
    // Scrolling up brings the header back over the buy bar, so a bar link to a part further up keeps the header away.
    // A part is further up when its top is above the bar's bottom edge, where the link brings it.
    const sectionLink = event.target.closest('a.product-sticky__link');
    const barEdge = sectionLink?.closest('[data-product-sticky]')?.getBoundingClientRect().bottom ?? 0;
    if (sectionLink && document.getElementById(sectionLink.hash.slice(1))?.getBoundingClientRect().top < barEdge - 1) {
      document.querySelector('sticky-header')?.dispatchEvent(new Event('preventHeaderReveal'));
    }
    const guide = event.target.closest('a[aria-haspopup="dialog"][aria-controls]');
    if (!guide || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    // The size chart's dialog sits in a ui-drawer, which opens it and puts focus back on the link when it closes.
    const drawer = document.getElementById(guide.getAttribute('aria-controls'))?.closest('ui-drawer');
    if (drawer?.show(guide)) event.preventDefault();
  };

  onVariant = (event) => {
    const gallery = this.querySelector('[data-product-gallery]');
    const track = gallery?.querySelector('[data-photo-track]');
    const item = track?.querySelector(`[data-media-id="${event.detail?.variant?.media}"]`);
    if (!gallery || !item) return;
    if (item !== track.firstElementChild) {
      // The first tile is the large one, so the photo moving there takes its sizes and loads at once, and the photo it
      // pushes down takes the small tile's. Otherwise the browser keeps the small file and stretches it.
      const lead = track.firstElementChild.querySelector('img');
      const moved = item.querySelector('img');
      const set = (img, name, value) => (value === null ? img.removeAttribute(name) : img.setAttribute(name, value));
      for (const name of lead && moved ? ['sizes', 'loading', 'fetchpriority'] : []) {
        const value = lead.getAttribute(name);
        set(lead, name, moved.getAttribute(name));
        set(moved, name, value);
      }
      track.prepend(item);
    }
    gallery.show(0);
    gallery.mark();
  };

  // A jump, such as a link to a section further down, can carry Add to cart from below the screen to above it in one
  // scroll without ever crossing it, so the bar checks where Add to cart is on every scroll. It checks again as focus
  // moves, since it steps aside while the shopper types.
  onScroll = () => {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.showBar());
  };

  showBar() {
    const bar = this.querySelector('[data-product-sticky]');
    if (!bar) return;
    const row = this.querySelector('[data-product-add-row]');
    const visible = Boolean(row) && row.getBoundingClientRect().bottom < 0 && !typingOnPhone();
    bar.inert = !visible;
    bar.toggleAttribute('data-visible', visible);
    if (visible) this.markCurrentSection(bar);
  }

  // Marks the link to the section under the bar: the last one whose top has scrolled up to the bar's bottom edge.
  markCurrentSection(bar) {
    const links = [...bar.querySelectorAll('.product-sticky__link')];
    const edge = bar.getBoundingClientRect().bottom + 1;
    const current = links.findLast((link) => document.querySelector(link.hash)?.getBoundingClientRect().top <= edge);
    for (const link of links) {
      if (link === current) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  }

  // Links to the page's sections, such as Overview and Reviews, named by each one's data-product-section.
  buildNav() {
    const nav = this.querySelector('[data-product-sticky-nav]');
    const targets = [...document.querySelectorAll('[data-product-section][id]')];
    if (!nav || targets.length === 0) return;
    nav.replaceChildren(
      ...targets.map((target) => {
        const link = document.createElement('a');
        link.className = 'product-sticky__link';
        link.href = `#${target.id}`;
        link.textContent = target.dataset.productSection;
        return link;
      }),
    );
    nav.hidden = false;
  }

  // Woodinville stock ships the same business day before the cutoff; partner stock a set number of business days later.
  // US shoppers see the arrival dates first, then how long is left to ship today or the day Woodinville stock ships.
  updateDispatch() {
    const row = this.querySelector('[data-dispatch]');
    const title = row?.querySelector('[data-dispatch-title]');
    const detail = row?.querySelector('[data-dispatch-detail]');
    if (!row || !title || !detail) return;
    const data = row.dataset;
    const locale = document.documentElement.lang || undefined;
    const formatDay = (date, format) => new Intl.DateTimeFormat(locale, { ...format, timeZone: 'UTC' }).format(date);
    const now = shopNow(data.offset ?? '+0000');
    const cutoff = Number(data.cutoff);
    const beforeCutoff = isBusinessDay(now) && now.getUTCHours() < cutoff;
    const firstDay = beforeCutoff ? now : addBusinessDays(now, 1);
    let ships = data.partnerText;
    let hurry = '';
    let shipStart = firstDay;
    let shipEnd = firstDay;
    if (data.dispatch === 'local' && beforeCutoff) {
      const left = Math.max(1, cutoff * 60 - (now.getUTCHours() * 60 + now.getUTCMinutes()));
      const hours = Math.floor(left / 60);
      const minutes = String(left % 60);
      const time = hours > 0 ? data.time.replace('[hours]', String(hours)).replace('[minutes]', minutes) : data.minutes.replace('[minutes]', minutes);
      ships = data.shipsToday;
      hurry = data.orderWithin.replace('[time]', time);
    } else if (data.dispatch === 'local') {
      const tomorrow = new Date(now.getTime() + DAY).getUTCDate() === firstDay.getUTCDate();
      ships = data.shipsOn.replace('[day]', tomorrow ? data.tomorrow : formatDay(firstDay, { weekday: 'long' }));
    } else {
      const [partnerMin, partnerMax] = (data.partner ?? '').split(',').map(Number);
      shipStart = addBusinessDays(firstDay, partnerMin);
      shipEnd = addBusinessDays(firstDay, partnerMax);
    }
    const [transitMin, transitMax] = (data.transit ?? '').split(',').map(Number);
    let arrives = '';
    if (data.arrives && transitMin && transitMax) {
      const format = { month: 'short', day: 'numeric' };
      arrives = data.arrives
        .replace('[start]', formatDay(addBusinessDays(shipStart, transitMin), format))
        .replace('[end]', formatDay(addBusinessDays(shipEnd, transitMax), format));
    }
    // Partner arrival dates already allow for its dispatch days, so they stand alone and the row stays one line.
    const [lead, rest] = arrives ? [arrives, hurry || (data.dispatch === 'local' ? ships : '')] : [ships, hurry];
    title.textContent = lead;
    detail.textContent = rest;
    detail.hidden = !rest;
  }
}

if (!customElements.get('product-page')) customElements.define('product-page', ProductPage);
