function getFocusableElements(container) {
  return Array.from(
    container.querySelectorAll(
      "summary, a[href], button:enabled, [tabindex]:not([tabindex^='-']), [draggable], area, input:not([type=hidden]):enabled, select:enabled, textarea:enabled, object, iframe"
    )
  ).filter((element) => element.getAttribute('tabindex') !== '-1');
}

// Markup added after load, such as the header drawer's menu, runs this on its own root.
function initDetailsSummaries(root = document) {
  root.querySelectorAll('[id^="Details-"] summary').forEach(initDetailsSummary);
}

function initDetailsSummary(summary) {
  summary.setAttribute('role', 'button');
  summary.setAttribute('aria-expanded', summary.parentNode.hasAttribute('open'));

  if (summary.nextElementSibling.getAttribute('id')) {
    summary.setAttribute('aria-controls', summary.nextElementSibling.id);
  }

  summary.addEventListener('click', (event) => {
    event.currentTarget.setAttribute('aria-expanded', !event.currentTarget.closest('details').hasAttribute('open'));
  });

  if (summary.closest('header-drawer, menu-drawer')) return;
  summary.parentElement.addEventListener('keyup', onKeyUpEscape);
}

initDetailsSummaries();

const trapFocusHandlers = {};

function trapFocus(container, elementToFocus = container) {
  removeTrapFocus();

  trapFocusHandlers.keydown = function (event) {
    if (event.code.toUpperCase() !== 'TAB' || !container.contains(event.target)) return;

    const elements = getFocusableElements(container).filter((element) => element.offsetParent !== null);
    const first = elements[0];
    const last = elements[elements.length - 1];
    if (!first || !last) return;

    // On the last focusable element and tab forward, focus the first element.
    if (event.target === last && !event.shiftKey) {
      event.preventDefault();
      first.focus();
    }

    //  On the first focusable element and tab backward, focus the last element.
    if ((event.target === container || event.target === first) && event.shiftKey) {
      event.preventDefault();
      last.focus();
    }
  };

  document.addEventListener('keydown', trapFocusHandlers.keydown);

  elementToFocus.focus();

  if (
    elementToFocus.tagName === 'INPUT' &&
    ['search', 'text', 'email', 'url'].includes(elementToFocus.type) &&
    elementToFocus.value
  ) {
    elementToFocus.setSelectionRange(0, elementToFocus.value.length);
  }
}

function pauseAllMedia() {
  document.querySelectorAll('.js-youtube').forEach((video) => {
    video.contentWindow.postMessage('{"event":"command","func":"' + 'pauseVideo' + '","args":""}', '*');
  });
  document.querySelectorAll('.js-vimeo').forEach((video) => {
    video.contentWindow.postMessage('{"method":"pause"}', '*');
  });
  document.querySelectorAll('video').forEach((video) => video.pause());
}

function removeTrapFocus(elementToFocus = null) {
  document.removeEventListener('focusin', trapFocusHandlers.focusin);
  document.removeEventListener('focusout', trapFocusHandlers.focusout);
  document.removeEventListener('keydown', trapFocusHandlers.keydown);

  if (elementToFocus) elementToFocus.focus();
}

function onKeyUpEscape(event) {
  if (event.code.toUpperCase() !== 'ESCAPE') return;

  const openDetailsElement = event.target.closest('details[open]');
  if (!openDetailsElement) return;

  const summaryElement = openDetailsElement.querySelector('summary');
  openDetailsElement.removeAttribute('open');
  summaryElement.setAttribute('aria-expanded', false);
  summaryElement.focus();
}

class QuantityInput extends HTMLElement {
  constructor() {
    super();
    this.input = this.querySelector('input');
    this.changeEvent = new Event('change', { bubbles: true });
    this.input.addEventListener('change', this.onInputChange.bind(this));
    this.querySelectorAll('button').forEach((button) =>
      button.addEventListener('click', this.onButtonClick.bind(this))
    );
  }

  quantityUpdateUnsubscriber = undefined;

  connectedCallback() {
    this.validateQtyRules();
    this.quantityUpdateUnsubscriber = subscribe(PUB_SUB_EVENTS.quantityUpdate, this.validateQtyRules.bind(this));
  }

  disconnectedCallback() {
    if (this.quantityUpdateUnsubscriber) {
      this.quantityUpdateUnsubscriber();
    }
  }

  onInputChange(event) {
    this.validateQtyRules();
  }

  onButtonClick(event) {
    event.preventDefault();
    const previousValue = this.input.value;

    if (event.currentTarget.name === 'plus') {
      if (parseInt(this.input.dataset.min) > parseInt(this.input.step) && this.input.value == 0) {
        this.input.value = this.input.dataset.min;
      } else {
        this.input.stepUp();
      }
    } else {
      this.input.stepDown();
    }

    if (previousValue !== this.input.value) this.input.dispatchEvent(this.changeEvent);

    if (this.input.dataset.min === previousValue && event.currentTarget.name === 'minus') {
      this.input.value = parseInt(this.input.min);
    }
  }

  validateQtyRules() {
    const value = parseInt(this.input.value);
    const buttonMinus = this.querySelector("button[name='minus']");
    const buttonPlus = this.querySelector("button[name='plus']");
    const atMinimum = this.input.min !== '' && value <= parseInt(this.input.min);
    const atMaximum = this.input.max !== '' && value >= parseInt(this.input.max);
    buttonMinus.disabled = this.input.disabled || atMinimum;
    buttonPlus.disabled = this.input.disabled || atMaximum;
    buttonMinus.classList.toggle('disabled', buttonMinus.disabled);
    buttonPlus.classList.toggle('disabled', buttonPlus.disabled);
  }
}

customElements.define('quantity-input', QuantityInput);

function debounce(fn, wait) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn.apply(this, args), wait);
  };
}


function throttle(fn, delay) {
  let lastCall = 0;
  return function (...args) {
    const now = new Date().getTime();
    if (now - lastCall < delay) {
      return;
    }
    lastCall = now;
    return fn(...args);
  };
}

function fetchConfig(type = 'json') {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: `application/${type}` },
  };
}

class MenuDrawer extends HTMLElement {
  constructor() {
    super();

    this.mainDetailsToggle = this.querySelector('details');

    this.addEventListener('keyup', this.onKeyUp.bind(this));
    this.addEventListener('focusout', this.onFocusOut.bind(this));
    this.bindEvents();
  }

  bindEvents(root = this) {
    root.querySelectorAll('summary').forEach((summary) =>
      summary.addEventListener('click', this.onSummaryClick.bind(this))
    );
    root
      .querySelectorAll(
        'button:not(.localization-selector):not(.country-selector__close-button):not(.country-filter__reset-button)'
      )
      .forEach((button) => button.addEventListener('click', this.onCloseButtonClick.bind(this)));
  }

  onKeyUp(event) {
    if (event.code.toUpperCase() !== 'ESCAPE') return;

    const openDetailsElement = event.target.closest('details[open]');
    if (!openDetailsElement) return;

    openDetailsElement === this.mainDetailsToggle
      ? this.closeMenuDrawer(event, this.mainDetailsToggle.querySelector('summary'))
      : this.closeSubmenu(openDetailsElement);
  }

  onSummaryClick(event) {
    const summaryElement = event.currentTarget;
    const detailsElement = summaryElement.parentNode;
    const isOpen = detailsElement.hasAttribute('open');

    if (detailsElement === this.mainDetailsToggle) {
      if (isOpen) event.preventDefault();
      isOpen ? this.closeMenuDrawer(event, summaryElement) : this.openMenuDrawer(summaryElement);
    } else {
      // Submenus expand in place, so the parent list stays visible and focus is not
      // trapped inside the panel the way a drill-down requires.
      setTimeout(() => {
        detailsElement.classList.add('menu-opening');
        summaryElement.setAttribute('aria-expanded', !isOpen);
      }, 100);
    }
  }

  openMenuDrawer(summaryElement) {
    setTimeout(() => {
      this.mainDetailsToggle.classList.add('menu-opening');
    });
    summaryElement.setAttribute('aria-expanded', true);
    trapFocus(this.mainDetailsToggle, summaryElement);
    document.body.classList.add(`overflow-hidden-${this.dataset.breakpoint}`);
  }

  closeMenuDrawer(event, elementToFocus = false) {
    if (event === undefined) return;

    this.mainDetailsToggle.classList.remove('menu-opening');
    this.mainDetailsToggle.querySelectorAll('details').forEach((details) => {
      details.removeAttribute('open');
      details.classList.remove('menu-opening');
      details.querySelector('summary')?.setAttribute('aria-expanded', 'false');
    });
    this.mainDetailsToggle.querySelectorAll('.submenu-open').forEach((submenu) => {
      submenu.classList.remove('submenu-open');
    });
    document.body.classList.remove(`overflow-hidden-${this.dataset.breakpoint}`);
    removeTrapFocus(elementToFocus);
    this.closeAnimation(this.mainDetailsToggle);

    this.mainDetailsToggle.querySelector('summary')?.setAttribute('aria-expanded', 'false');
  }

  onFocusOut() {
    setTimeout(() => {
      if (this.mainDetailsToggle.hasAttribute('open') && !this.mainDetailsToggle.contains(document.activeElement))
        this.closeMenuDrawer();
    });
  }

  onCloseButtonClick(event) {
    const detailsElement = event.currentTarget.closest('details');
    this.closeSubmenu(detailsElement);
  }

  closeSubmenu(detailsElement) {
    const parentMenuElement = detailsElement.closest('.submenu-open');
    parentMenuElement && parentMenuElement.classList.remove('submenu-open');
    detailsElement.classList.remove('menu-opening');
    detailsElement.querySelector('summary').setAttribute('aria-expanded', false);
    removeTrapFocus(detailsElement.querySelector('summary'));
    this.closeAnimation(detailsElement);
  }

  closeAnimation(detailsElement) {
    let animationStart;

    const handleAnimation = (time) => {
      if (animationStart === undefined) {
        animationStart = time;
      }

      const elapsedTime = time - animationStart;

      if (elapsedTime < 400) {
        window.requestAnimationFrame(handleAnimation);
      } else {
        detailsElement.removeAttribute('open');
        if (detailsElement.closest('details[open]')) {
          trapFocus(detailsElement.closest('details[open]'), detailsElement.querySelector('summary'));
        }
      }
    };

    window.requestAnimationFrame(handleAnimation);
  }
}

customElements.define('menu-drawer', MenuDrawer);

class HeaderDrawer extends MenuDrawer {
  constructor() {
    super();
    // Closing pins the drawer where it opened, so it can slide away without moving; it lets go once it's gone.
    this.mainDetailsToggle.addEventListener('toggle', () => {
      if (!this.mainDetailsToggle.open) this.mainDetailsToggle.classList.remove('menu-closing');
    });
    // On phones and tablets the drawer is the menu, so its links go in once the page is idle, not on the first tap.
    if (!window.matchMedia('(max-width: 989px)').matches) return;
    // The drawer's pickers are copies of the header's, so while the shopper has one of those open, the drawer waits for
    // its first tap instead, which closes it.
    const render = () => {
      if (!this.closest('.header-wrapper')?.querySelector('.header-utility__localization [aria-expanded="true"]')) {
        this.renderContent();
      }
    };
    const renderWhenIdle = () =>
      'requestIdleCallback' in window ? requestIdleCallback(render) : setTimeout(render, 200);
    if (document.readyState === 'complete') renderWhenIdle();
    else window.addEventListener('load', renderWhenIdle, { once: true });
  }

  openMenuDrawer(summaryElement) {
    this.renderContent();
    this.mainDetailsToggle.classList.remove('menu-closing');
    this.header = this.header || document.querySelector('.section-header');
    this.borderOffset =
      this.borderOffset || this.closest('.header-wrapper').classList.contains('header-wrapper--border-bottom') ? 1 : 0;
    // `menu-open` collapses the promo and utility rows on phones, so the header has to
    // be measured after the class lands or the drawer is offset by rows that are gone.
    this.header.classList.add('menu-open');
    this.setHeaderBottom();

    setTimeout(() => {
      this.mainDetailsToggle.classList.add('menu-opening');
    });

    summaryElement.setAttribute('aria-expanded', true);
    window.addEventListener('resize', this.onResize);
    trapFocus(this.mainDetailsToggle, summaryElement);
    document.body.classList.add(`overflow-hidden-${this.dataset.breakpoint}`);
  }

  // The drawer's menu waits in a template until the drawer first opens; the mega menu carries the same links. The
  // template holds them as a plain list, built here into the drawer's submenus, and the drawer's language and country
  // pickers are copies of the header's own.
  renderContent() {
    const template = this.querySelector('template[data-menu-drawer-content]');
    if (!template) return;
    const container = template.parentElement;
    const content = template.content.cloneNode(true);
    const caret = content.querySelector('[data-menu-drawer-caret]');
    caret.remove();
    caret.removeAttribute('data-menu-drawer-caret');
    const links = content.querySelector('[data-menu-drawer-links]');
    links.replaceWith(this.buildMenu(links, caret));
    content.querySelector('.menu-drawer__localization').append(this.copyLocalizationForms());
    template.replaceWith(content);
    initDetailsSummaries(container);
    this.bindEvents(container);
  }

  /**
   * Builds the drawer's menu from the template's list: a link stays a link, and an item with links under it becomes a
   * submenu that opens in place, with the caret after its name. The top level's submenus hold an inner wrapper.
   */
  buildMenu(list, caret, path = '') {
    const itemClass = 'menu-drawer__menu-item list-menu__item link link--text focus-inset';
    const menu = document.createElement('ul');
    menu.className = path ? 'menu-drawer__menu list-menu' : 'menu-drawer__menu has-submenu list-menu';
    menu.setAttribute('role', 'list');
    if (path) menu.tabIndex = -1;
    [...list.children].forEach((source, index) => {
      const item = document.createElement('li');
      const [label, sublist] = source.children;
      if (!sublist) {
        label.className = itemClass;
        label.classList.toggle('menu-drawer__menu-item--active', label.hasAttribute('aria-current'));
        item.append(label);
      } else {
        const id = path ? `${path}-${index + 1}` : `${index + 1}`;
        const details = document.createElement('details');
        details.id = `Details-menu-drawer-menu-item-${id}`;
        const summary = document.createElement('summary');
        summary.className = itemClass;
        summary.classList.toggle('menu-drawer__menu-item--active', source.hasAttribute('data-active'));
        summary.append(label, caret.cloneNode(true));
        const submenu = document.createElement('div');
        submenu.id = `MenuDrawer-submenu-${id}`;
        submenu.className = 'menu-drawer__submenu has-submenu gradient motion-reduce';
        const childMenu = this.buildMenu(sublist, caret, id);
        if (path) {
          submenu.append(childMenu);
        } else {
          submenu.tabIndex = -1;
          const inner = document.createElement('div');
          inner.className = 'menu-drawer__inner-submenu';
          inner.append(childMenu);
          submenu.append(inner);
        }
        details.append(summary, submenu);
        item.append(details);
      }
      menu.append(item);
    });
    return menu;
  }

  // The header's language and country pickers, copied for the drawer: the header hides its own row while the drawer is
  // open. Their ids start Utility, and the copies' start Drawer, including those in the country list's template. The
  // copies go through a template, as the drawer's menu does, so they start up only once they're in the drawer.
  copyLocalizationForms() {
    const forms = this.closest('.header-wrapper').querySelectorAll('.header-utility__localization > localization-form');
    const copies = document.createElement('template');
    copies.innerHTML = [...forms].map((form) => form.outerHTML).join('');
    const elementsIn = (root) =>
      [...root.querySelectorAll('*')].flatMap((element) =>
        element instanceof HTMLTemplateElement ? [element, ...elementsIn(element.content)] : [element]
      );
    for (const form of copies.content.children) form.removeAttribute('data-prevent-hide');
    for (const element of elementsIn(copies.content)) {
      for (const name of ['id', 'aria-controls', 'aria-describedby']) {
        const value = element.getAttribute(name);
        if (value) element.setAttribute(name, value.replace(/(^|\s)Utility/g, '$1Drawer'));
      }
    }
    return copies.content;
  }

  closeMenuDrawer(event, elementToFocus) {
    if (!elementToFocus) return;
    // The header's promo and utility rows come back as the drawer starts to close, so the page moves with the tap or
    // key press, which browsers don't count as a layout shift. The pinned drawer stays put over them as it slides away.
    if (this.mainDetailsToggle.open) {
      const drawerTop = this.mainDetailsToggle.querySelector('.menu-drawer').getBoundingClientRect().top;
      this.style.setProperty('--menu-drawer-top', `${drawerTop}px`);
      this.mainDetailsToggle.classList.add('menu-closing');
    }
    this.header?.classList.remove('menu-open');
    super.closeMenuDrawer(event, elementToFocus);
    window.removeEventListener('resize', this.onResize);
  }

  // Set on the drawer rather than the page, so only the drawer restyles.
  setHeaderBottom() {
    this.style.setProperty(
      '--header-bottom-position',
      `${parseInt(this.header.getBoundingClientRect().bottom - this.borderOffset)}px`
    );
  }

  onResize = () => {
    if (this.header) this.setHeaderBottom();
  };
}

customElements.define('header-drawer', HeaderDrawer);

class CartPerformance {
  static #metric_prefix = "cart-performance"

  static createStartingMarker(benchmarkName) {
    const metricName = `${CartPerformance.#metric_prefix}:${benchmarkName}`
    return performance.mark(`${metricName}:start`);
  }

  static measureFromEvent(benchmarkName, event) {
    const metricName = `${CartPerformance.#metric_prefix}:${benchmarkName}`
    const startMarker = performance.mark(`${metricName}:start`, {
      startTime: event.timeStamp
    });

    const endMarker = performance.mark(`${metricName}:end`);

    performance.measure(
      metricName,
      `${metricName}:start`,
      `${metricName}:end`
    );
  }

  static measureFromMarker(benchmarkName, startMarker) {
    const metricName = `${CartPerformance.#metric_prefix}:${benchmarkName}`
    const endMarker = performance.mark(`${metricName}:end`);

    performance.measure(
      metricName,
      startMarker.name,
      `${metricName}:end`
    );
  }

  static measure(benchmarkName, callback) {
    const metricName = `${CartPerformance.#metric_prefix}:${benchmarkName}`
    const startMarker = performance.mark(`${metricName}:start`);

    callback();

    const endMarker = performance.mark(`${metricName}:end`);

    performance.measure(
      metricName,
      `${metricName}:start`,
      `${metricName}:end`
    );
  }
}
