import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Liquid } from 'liquidjs';
import { describe, expect, it } from 'vitest';
import { renderCartFrame } from './component-library.mjs';
import { shopifyParsing } from './helpers/shopify-liquid.mjs';
import { cartGifts, giftProducts, rewardsCopy, rewardsShop, tapeVariant } from './component-library/cart-states.mjs';

// The component lab renders the production flyout and cart page section with cart fixtures.
const render = (view, state) => new DOMParser().parseFromString(renderCartFrame(new URLSearchParams({ view, state })).replace(/<link[^>]*>/g, ''), 'text/html');
const text = element => element?.textContent.replace(/\s+/g, ' ').trim();

const engine = new Liquid({ root: resolve('snippets'), extname: '.liquid' });
shopifyParsing(engine);
engine.registerTag('doc', {
  parse(_token, tokens) {
    const stream = this.liquid.parser.parseStream(tokens);
    stream.on('token', token => { if (token.name === 'enddoc') stream.stop(); });
    stream.start();
  },
  render() { return ''; },
});
engine.registerFilter('t', key => key);
engine.registerFilter('money', amount => `$${(amount / 100).toFixed(2)}`);
engine.registerFilter('money_without_trailing_zeros', amount => `$${amount / 100}`);

// A cart line as Liquid has it, worth `price` cents before discounts.
const item = (key, price, { reward, variant = 1, quantity = 1, giftCard = false, available = true, collections = [] } = {}) => ({
  key, quantity, variant_id: variant, original_line_price: price, final_line_price: price,
  properties: reward ? { _reward: reward } : {}, product: { 'gift_card?': giftCard, collections }, variant: { available },
});
const usd = { iso_code: 'USD' };
const renderSnippet = async (name, globals, locals = {}) => engine.renderFile(name, locals, { globals: { all_products: giftProducts(), ...globals } });

describe('cart rows', () => {
  it('renders the same rows in the flyout and the cart page with view-specific ids', () => {
    for (const [view, rowId, inputId] of [['flyout', 'CartDrawer-Item-1', 'Drawer-quantity-1'], ['page', 'CartItem-1', 'Quantity-1']]) {
      const row = render(view, 'ready').getElementById(rowId);
      expect(row.dataset.lineKey).toBe('8011:jacket');
      expect(row.querySelector('input').id).toBe(inputId);
      expect(text(row.querySelector('.fc-line__price s'))).toBe('$74.00');
      expect(text(row.querySelector('.fc-line__variant'))).toBe('Right, 48');
      expect(row.querySelector('.fc-badge, a[aria-label^="Edit"]')).toBeNull();
    }
  });

  it('shows kit contents without controls of their own', () => {
    const row = render('flyout', 'ready').getElementById('CartDrawer-Item-2');
    const contents = row.querySelector('details');
    expect(contents.id).toBe('CartContents-drawer-8021-kit');
    expect(text(contents.querySelector('summary'))).toBe('3 included items');
    expect(text(contents.querySelector('li:last-child'))).toContain('Kids Plastic Training Vest');
    expect(contents.querySelector('input, button, cart-remove-button')).toBeNull();
  });

  it('caps the quantity at the stock and says so under the row', () => {
    const row = render('page', 'stock-limit').getElementById('CartItem-3');
    const input = row.querySelector('input');
    expect(input.max).toBe('2');
    expect(input.dataset.stock).toBe('2');
    const feedback = row.querySelector('.fc-feedback');
    expect(feedback.hidden).toBe(false);
    expect(feedback.dataset.tone).toBe('info');
    expect(text(feedback)).toBe('Only 2 in stock.');
  });

  it('turns an unavailable item into a remove action and blocks checkout until it goes', () => {
    const page = render('flyout', 'unavailable');
    const row = page.getElementById('CartDrawer-Item-2');
    expect(row.hasAttribute('data-unavailable')).toBe(true);
    expect(row.querySelector('quantity-input')).toBeNull();
    expect(text(row.querySelector('cart-remove-button'))).toBe('Remove');
    for (const holder of page.querySelectorAll('[data-checkout-state]')) {
      expect(holder.dataset.checkoutState).toBe('blocked');
      expect(holder.querySelector('button[name="checkout"]').disabled).toBe(true);
      expect(text(holder.querySelector('[data-checkout-reason]'))).toBe('Remove 1 unavailable item to check out');
    }
  });
});

describe('order summary', () => {
  it('shows codes as removable chips in the one summary footer', () => {
    const page = render('flyout', 'discounts-applied');
    const summary = page.querySelector('[data-cart-summary] [data-cart-breakdown]');
    const chip = summary.querySelector('[data-discount-chip="WELCOME10"]');
    expect(chip.querySelector('[data-remove-code="WELCOME10"]').getAttribute('aria-label')).toBe('Remove WELCOME10');
    expect(text(chip.closest('.fc-breakdown__row').querySelector('dd'))).toBe('-$19.98');
    expect(page.querySelectorAll('[data-cart-breakdown]').length).toBe(1);
    expect(page.querySelector('.fc-bar')).toBeNull();
    expect(text(page.querySelector('.fc-total__value'))).toBe('$179.82');
    expect(text(page.querySelector('.fc-savings'))).toBe('You save $34.13');
  });

  it('never invents a shipping price and leaves shipping to checkout until it is free', () => {
    const page = render('page', 'below-free-shipping');
    const row = page.querySelector('[data-cart-summary] [data-shipping-row]');
    expect(text(row.querySelector('dd'))).toBe('Free');
    expect(row.querySelector('[data-shipping-codes]')).not.toBeNull();
    expect(row.hasAttribute('data-free')).toBe(false);
    expect(row.hasAttribute('data-code-free')).toBe(false);
    // The cart's Trust signals block lists the signals set to Cart in Merchant Kit.
    expect([...page.querySelectorAll('.fc-trust li')].map(text)).toEqual(['Free 30-day returns', 'Secure checkout']);
    const note = page.querySelector('.fc-total__note');
    expect(text(note.querySelector('[data-shipping-note="paid"]'))).toBe('Shipping and taxes calculated at checkout');
    expect(text(note.querySelector('[data-shipping-note="free"]'))).toBe('Taxes calculated at checkout');
  });

  it('lists free shipping once the cart earns it', () => {
    const row = render('page', 'ready').querySelector('[data-cart-summary] [data-shipping-row]');
    expect(row.hasAttribute('data-free')).toBe(true);
    expect(text(row.querySelector('dd'))).toBe('Free');
  });

  it('shows the items subtotal only when it differs from the total', () => {
    expect(render('page', 'ready').querySelector('[data-cart-summary] [data-cart-breakdown]').textContent).not.toContain('Items subtotal');
    expect(text(render('page', 'discounts-applied').querySelector('[data-cart-summary] [data-cart-breakdown]'))).toContain('Items subtotal');
  });

  it('keeps a saved note in a card with an edit button and shows no saved indicator', async () => {
    const page = render('flyout', 'note-saved');
    const extras = page.querySelector('cart-extras');
    expect(extras.hasAttribute('data-has-note')).toBe(true);
    expect(text(extras.querySelector('[data-note-text]'))).toBe('Please ship the foil and mask together. Club pickup on Thursday.');
    expect(extras.querySelector('textarea').getAttribute('form')).toBe('CartDrawer-Form');
    expect(extras.querySelector('[data-edit-note]')).not.toBeNull();
    const locale = JSON.parse(await readFile(resolve('locales/en.default.json'), 'utf8'));
    expect(locale.sections.cart.note_saved).toBeUndefined();
    expect(renderCartFrame(new URLSearchParams({ view: 'page', state: 'note-saved' }))).not.toMatch(/note saved/i);
  });

  it('escapes the saved note', async () => {
    const cart = { note: '</textarea><script>bad()</script>' };
    document.body.innerHTML = await engine.renderFile('cart-note-editor', { context: 'drawer', form_id: 'CartDrawer-Form' }, { globals: { cart } });
    expect(document.querySelector('script')).toBeNull();
    expect(document.querySelector('textarea').value).toBe(cart.note);
  });
});

describe('free shipping', () => {
  it('shows how far the cart total is from free shipping and keeps shipping for checkout', () => {
    for (const view of ['flyout', 'page']) {
      const page = render(view, 'below-free-shipping');
      const progress = page.querySelector('[data-cart-region="progress"] .ui-reward-progress');
      expect(text(progress.querySelector('.ui-reward-progress__message'))).toBe('Add $120.10 to unlock free US shipping');
      // The track runs to the highest reward, the $500 gift.
      expect(progress.querySelector('[data-reward-fill]').getAttribute('style')).toBe('width: 5.98%');
      expect(progress.querySelector('.ui-reward-progress__stop').hasAttribute('data-reached')).toBe(false);
      expect([...progress.querySelectorAll('.ui-reward-progress__amount')].map(text)).toEqual(['$150', '$250', '$500']);
    }
  });

  it('marks free shipping reached once the total gets there', () => {
    const page = render('flyout', 'ready');
    const progress = page.querySelector('.ui-reward-progress');
    expect(text(progress.querySelector('.ui-reward-progress__message'))).toBe('Add $50.20 to unlock a free gift: Standard Socks or Point Tape');
    expect([...progress.querySelectorAll('.ui-reward-progress__stop')].map(stop => stop.hasAttribute('data-reached'))).toEqual([true, false, false]);
  });

  it('shows no progress without free shipping, in another currency or where no free rate ships', async () => {
    const cart = { items: [item('a', 5000)], total_price: 5000, currency: usd };
    const shipping = rewardsCopy([]);
    const us = { country: { iso_code: 'US' } };
    const progress = async (copy, globals = {}) =>
      (await renderSnippet('ui-reward-progress', { cart, shop: rewardsShop(copy), localization: us, ...globals })).trim();
    expect(await progress({ freeShipping: null, gifts: null })).toBe('');
    expect(await progress(shipping, { cart: { ...cart, currency: { iso_code: 'CAD' } } })).toBe('');
    expect(await progress(shipping, { localization: { country: { iso_code: 'CA' } } })).toBe('');
    expect(await progress(shipping)).toContain('general.rewards.shipping_remaining_html');
  });

  it("takes free shipping's minimum from the shopper's country, or else from a Rest of world zone", async () => {
    const minimums = [{ minimum: 100, countries: ['*'] }, { minimum: 375, countries: ['CA', 'US'] }];
    const minimum = async country => {
      const shop = rewardsShop({ freeShipping: { startsAt: null, endsAt: null, customers: null, minimums }, gifts: null });
      return (await renderSnippet('cart-free-shipping', { cart: { currency: usd }, shop, localization: { country: { iso_code: country } } })).trim();
    };
    expect(await minimum('US')).toBe('37500');
    expect(await minimum('DE')).toBe('10000');
  });
});

describe('free gifts', () => {
  const giftKey = 'Free gift at $250';
  const values = options => [...options.querySelectorAll('.fc-gift__input')].map(input => input.value);

  it('offers the gifts for a reached tier in a panel and says how far the next tier is', () => {
    const names = options => [...options.querySelectorAll('.fc-gift__input')].map(input => input.dataset.giftName);
    for (const [view, context] of [['flyout', 'drawer'], ['page', 'page']]) {
      const page = render(view, 'gift-ready');
      const panel = page.querySelector('[data-cart-region="gifts"] .fc-gift-choice');
      const title = panel.querySelector('h3');
      expect(text(title)).toBe('Your free gift is ready');
      expect(panel.getAttribute('aria-labelledby')).toBe(title.id);
      const options = panel.querySelector('cart-gift-options');
      expect(options.dataset.giftKey).toBe(giftKey);
      expect(options.querySelector('fieldset').getAttribute('aria-labelledby')).toBe(title.id);
      expect(names(options)).toEqual(['Standard Socks', 'Point Tape']);
      expect(values(options)).toEqual(['Standard Socks', `variant-${tapeVariant}`]);
      expect(options.querySelector('.fc-gift__input').name).toBe(`CartGift-${context}-25000`);
      expect(options.querySelector('.fc-gift__input:checked')).toBeNull();
      expect(text(options.querySelector('.fc-gift__price'))).toBe('Free$11.95');
      expect([...options.querySelectorAll('.fc-gift')].map(option => text(option.querySelector('.fc-gift__description')) || '')).toEqual(['Knee-high socks for training.', '']);
      expect(text(panel.querySelector('.fc-gift-choice__next'))).toBe("Another gift unlocks at $500. You're $224.25 away.");
      expect(text(page.querySelector('.ui-reward-progress__message'))).toBe('Add $224.25 to unlock a free gift: Single Weapon Bag or Epee Rewire Kit (FIE)');
      expect(page.querySelector('[data-gift-line], cart-gift-sync')).toBeNull();
    }
  });

  it('names each tier when two panels show and says every reward is unlocked', () => {
    const page = render('flyout', 'gift-two-ready');
    const panels = [...page.querySelectorAll('.fc-gift-choice')];
    expect(panels.map(panel => text(panel.querySelector('h3')))).toEqual(['Your $250 gift is ready', 'Your $500 gift is ready']);
    expect(values(panels[1])).toEqual(['Single Weapon Bag', 'Epee Rewire Kit (FIE)']);
    expect(page.querySelector('.fc-gift-choice__next')).toBeNull();
    expect(text(page.querySelector('.ui-reward-progress__message'))).toBe('Every reward unlocked');
    expect([...page.querySelectorAll('.ui-reward-progress__stop')].every(stop => stop.hasAttribute('data-reached'))).toBe(true);
  });

  it('shows a chosen gift as a free line after the products, with no quantity or remove controls', () => {
    const page = render('page', 'gift-chosen');
    expect(page.querySelector('.fc-gift-choice')).toBeNull();
    expect(page.querySelectorAll('[data-cart-lines] > .fc-line').length).toBe(4);
    const line = page.querySelector('.fc-lines--gifts > [data-gift-line]');
    expect(line.dataset.giftKey).toBe(giftKey);
    expect(text(line.querySelector('.fc-line__name'))).toBe('Standard Socks');
    expect(text(line.querySelector('.fc-line__price s'))).toBe('$11.95');
    expect(text(line.querySelector('.fc-line__free'))).toBe('Free');
    expect(text(line.querySelector('.fc-line__description'))).toBe('Knee-high socks for training.');
    expect(line.querySelector('.fc-line__variant, .fc-badge')).toBeNull();
    expect(line.querySelector('quantity-input, cart-remove-button')).toBeNull();
    const change = line.querySelector('details.fc-gift-change');
    expect(change.id).toBe('CartGiftChange-page-25000');
    expect(text(change.querySelector('summary'))).toBe('Change gift');
    expect(change.querySelector('fieldset').classList.contains('fc-gifts--list')).toBe(true);
    expect(change.querySelector('.fc-gift__input:checked').value).toBe('Standard Socks');
    expect(text(page.querySelector('.fc-total__value'))).toBe('$275.75');
  });

  it('shows an unavailable gift but keeps it from being chosen', () => {
    const tape = render('flyout', 'gift-unavailable').querySelector('.fc-gift[data-unavailable]');
    expect(text(tape.querySelector('.fc-gift__name'))).toBe('Point Tape');
    expect(tape.querySelector('input').disabled).toBe(true);
    expect(text(tape.querySelector('.fc-gift__price'))).toBe('Unavailable');
  });

  it('clears a chosen gift without a notice when the cart drops under its tier', () => {
    const page = render('flyout', 'gift-removed');
    expect(page.querySelector('.fc-gift-notice')).toBeNull();
    expect(JSON.parse(page.querySelector('cart-gift-sync').dataset.clear)).toEqual([giftKey]);
    expect(page.querySelector('[data-gift-line], .fc-gift-choice')).toBeNull();
  });

  it('adds the gift of a tier that has only one, with no choice to make', () => {
    for (const view of ['flyout', 'page']) {
      const page = render(view, 'gift-added');
      expect(page.querySelector('.fc-gift-choice, .fc-gift-change')).toBeNull();
      const lines = [...page.querySelectorAll('.fc-lines--gifts > [data-gift-line]')];
      expect(lines.map(line => line.dataset.giftKey)).toEqual(['Free gift at $175', 'Free gift at $375']);
      expect(lines.map(line => text(line.querySelector('.fc-line__name')))).toEqual(['Harut point protectors', 'The Fencing Journal']);
      expect(lines.map(line => line.querySelector('.fc-line__name').tagName)).toEqual(['P', 'P']);
      expect(lines.map(line => text(line.querySelector('.fc-line__description')))).toEqual(['A set of 3 to keep your point safe in your bag.', 'Log bouts, drills and goals in one place.']);
      expect(text(lines[0].querySelector('.fc-line__price'))).toBe('Free');
      const sync = page.querySelector('cart-gift-sync');
      expect(JSON.parse(sync.dataset.set)).toEqual([['Free gift at $175', 'Harut point protectors'], ['Free gift at $375', 'The Fencing Journal']]);
      expect(sync.hasAttribute('data-clear')).toBe(false);
      expect([...page.querySelectorAll('.ui-reward-progress__amount')].map(text)).toEqual(['$150', '$175', '$375']);
      expect(text(page.querySelector('.ui-reward-progress__message'))).toBe('Every reward unlocked');
    }
  });

  it('clears a single gift when the cart drops under its tier', () => {
    const page = render('flyout', 'gift-added-removed');
    expect(JSON.parse(page.querySelector('cart-gift-sync').dataset.clear)).toEqual(['Free gift at $175']);
    expect(page.querySelector('[data-gift-line]')).toBeNull();
  });

  it('clears choices that match no gift and attributes left from removed tiers', async () => {
    const attributes = { [giftKey]: 'Old mug', 'Free gift at $400': 'Standard Socks', 'Gift wrap': 'Yes' };
    const cart = { items: [item('a', 27575)], total_price: 27575, currency: usd, attributes };
    document.body.innerHTML = await renderSnippet('cart-gifts', { cart, shop: rewardsShop(rewardsCopy()) }, { context: 'page' });
    expect(document.querySelectorAll('.fc-gift-choice').length).toBe(1);
    expect(document.querySelector('.fc-gift__input:checked')).toBeNull();
    expect(JSON.parse(document.querySelector('cart-gift-sync').dataset.clear)).toEqual([giftKey, 'Free gift at $400']);
  });

  it("counts gifts before discounts and doesn't count gift cards toward them", async () => {
    // $300 in the cart, $200 of it a gift card, leaves $100: under the $250 tier the shopper had chosen socks for.
    const giftCard = { items: [item('card', 20000, { giftCard: true }), item('a', 10000)], total_price: 30000, currency: usd, attributes: { [giftKey]: 'Standard Socks' } };
    const globals = { cart: giftCard, shop: rewardsShop(rewardsCopy()) };
    document.body.innerHTML = await renderSnippet('cart-gifts', globals, { context: 'page' });
    expect(JSON.parse(document.querySelector('cart-gift-sync').dataset.clear)).toEqual([giftKey]);
    document.body.innerHTML = await renderSnippet('cart-gift-lines', globals, { context: 'page' });
    expect(document.querySelector('[data-gift-line]')).toBeNull();
    // A $30 code takes a $260 cart to $230, which still reaches the $250 tier, as checkout counts it.
    const discounted = { items: [item('a', 26000)], total_price: 23000, currency: usd, attributes: { [giftKey]: 'Standard Socks' } };
    document.body.innerHTML = await renderSnippet('cart-gift-lines', { ...globals, cart: discounted }, { context: 'page' });
    expect(text(document.querySelector('[data-gift-line] .fc-line__name'))).toBe('Standard Socks');
  });

  it('takes the tiers from the copy while gifts run for this shopper, in the store currency without amounts of their own', async () => {
    const tier = (id, minimum, gifts) => ({ id, minimum, attribute: `Free gift at $${minimum}`, gifts });
    const socks = { id: 'g1', type: 'custom', name: 'Socks', image: null, description: '', count: 1, value: null };
    const tape = { id: 'g2', type: 'product', handle: 'point-tape', variantId: String(tapeVariant), description: '', count: 1 };
    const tiers = async (gifts, { currency = 'USD', customer, products = giftProducts() } = {}) => {
      const shop = rewardsShop({ freeShipping: null, gifts });
      return (await renderSnippet('cart-gift-tiers', { cart: { currency: { iso_code: currency } }, shop, customer, all_products: products })).trim();
    };
    const gifts = (overrides = {}) => ({ startsAt: null, endsAt: null, customers: null, oncePerCustomer: false, tiers: [tier('a', 175, [socks]), tier('b', 375, [tape]), tier('c', 1000, [socks])], ...overrides });
    expect(await tiers(gifts())).toBe('17500,37500,100000');
    expect(await tiers(gifts(), { products: giftProducts(false) })).toBe('17500,100000');
    expect(await tiers(null)).toBe('');
    expect(await tiers(gifts(), { currency: 'CAD' })).toBe('');
    expect(await tiers(gifts({ endsAt: '2020-01-01T00:00:00Z' }))).toBe('');
    expect(await tiers(gifts({ startsAt: '2999-01-01T00:00:00Z' }))).toBe('');
    const members = gifts({ customers: { match: 'any', tags: ['Club'] } });
    expect(await tiers(members)).toBe('');
    expect(await tiers(members, { customer: { tags: ['Club'] } })).toBe('17500,37500,100000');
    expect(await tiers(gifts({ customers: { match: 'none', tags: ['Wholesale'] } }), { customer: { tags: ['Wholesale'] } })).toBe('');
    expect(await tiers(gifts({ oncePerCustomer: true }), { customer: { tags: ['Rewards gift'] } })).toBe('');
  });

  it("uses a tier's own amount in the cart's currency, and its own dates and customer rule", async () => {
    const socks = { id: 'g1', type: 'custom', name: 'Socks', image: null, description: '', count: 1, value: null };
    const tier = (minimum, rules = {}) => ({ id: `t${minimum}`, minimum, attribute: `Free gift at $${minimum}`, gifts: [socks], ...rules });
    const tiers = async (list, { currency = 'USD', customer } = {}) => {
      const shop = rewardsShop({ freeShipping: null, gifts: { startsAt: null, endsAt: null, customers: null, oncePerCustomer: false, tiers: list } });
      return (await renderSnippet('cart-gift-tiers', { cart: { currency: { iso_code: currency } }, shop, customer })).trim();
    };
    const own = [tier(175, { amounts: { CAD: 250 } }), tier(375)];
    expect(await tiers(own)).toBe('17500,37500');
    expect(await tiers(own, { currency: 'CAD' })).toBe('25000');
    expect(await tiers(own, { currency: 'EUR' })).toBe('');
    expect(await tiers([tier(175, { endsAt: '2020-01-01T00:00:00Z' }), tier(375, { startsAt: '2999-01-01T00:00:00Z' }), tier(500)])).toBe('50000');
    const members = [tier(175, { customers: { match: 'any', tags: ['Club member'] } }), tier(375, { customers: null })];
    expect(await tiers(members)).toBe('37500');
    expect(await tiers(members, { customer: { tags: ['Club member'] } })).toBe('17500,37500');
    expect(await tiers([tier(175, { customers: { match: 'none', tags: ['Wholesale'] } })], { customer: { tags: ['Wholesale'] } })).toBe('');

    // A CAD cart reaches the tier at its own CA$250, not at $175.
    const cart = amount => ({ items: [item('a', amount)], total_price: amount, currency: { iso_code: 'CAD' }, attributes: {} });
    const shop = rewardsShop({ freeShipping: null, gifts: { startsAt: null, endsAt: null, customers: null, oncePerCustomer: false, tiers: own } });
    document.body.innerHTML = await renderSnippet('cart-gifts', { cart: cart(20000), shop }, { context: 'page' });
    expect(document.querySelector('cart-gift-sync')).toBeNull();
    document.body.innerHTML = await renderSnippet('cart-gifts', { cart: cart(26000), shop }, { context: 'page' });
    expect(JSON.parse(document.querySelector('cart-gift-sync').dataset.set)).toEqual([['Free gift at $175', 'Socks']]);
  });

  it("counts only the products the copy's counting rule lets count toward tiers", async () => {
    const sale = { id: 4501, title: 'Sale' };
    const weapons = { id: 4502, title: 'Weapons' };
    const lines = [item('foil', 12000, { collections: [weapons] }), item('mask', 6400, { collections: [sale] }), item('socks', 2000)];
    const total = async counting => {
      const shop = rewardsShop({ ...rewardsCopy(), gifts: { ...rewardsCopy().gifts, counting } });
      return (await renderSnippet('cart-gift-total', { cart: { items: lines }, shop })).trim();
    };
    const rule = (mode, ...collections) => ({ mode, collections: collections.map(collection => ({ ...collection, id: String(collection.id) })) });
    expect(await total(null)).toBe('20400');
    expect(await total(rule('except', sale))).toBe('14000');
    expect(await total(rule('only', weapons))).toBe('12000');
    expect(await total(rule('only', weapons, sale))).toBe('18400');
  });

  it('clears a custom gift choice once its stock runs out, so the shopper picks again', async () => {
    const outOfStock = cartGifts().map(entry => ({ ...entry, gifts: entry.gifts.map(gift => (gift.name === 'Standard Socks' ? { ...gift, available: false } : gift)) }));
    const shop = rewardsShop(rewardsCopy(outOfStock));
    const cart = { items: [item('a', 27575)], total_price: 27575, currency: usd, attributes: { [giftKey]: 'Standard Socks' } };
    document.body.innerHTML = await renderSnippet('cart-gifts', { cart, shop }, { context: 'page' });
    expect(JSON.parse(document.querySelector('cart-gift-sync').dataset.clear)).toEqual([giftKey]);
    const socks = document.querySelector('.fc-gift__input[value="Standard Socks"]');
    expect(socks.disabled).toBe(true);
    expect(socks.checked).toBe(false);
    document.body.innerHTML = await renderSnippet('cart-gift-lines', { cart, shop }, { context: 'page' });
    expect(document.querySelector('[data-gift-line]')).toBeNull();
  });

  it('adds a product gift as a line for its tier and shows it with the gift lines, not the product rows', async () => {
    const tape = { id: 'g-tape', type: 'product', handle: 'point-tape', variantId: String(tapeVariant), description: 'A roll of white tape.', count: 1 };
    const shop = rewardsShop(rewardsCopy([{ id: 't100', minimum: 100, attribute: 'Free gift at $100', gifts: [tape] }]));
    const cart = { items: [item('a', 12000)], total_price: 12000, currency: usd, attributes: {} };
    document.body.innerHTML = await renderSnippet('cart-gifts', { cart, shop }, { context: 'page' });
    expect(JSON.parse(document.querySelector('cart-gift-sync').dataset.add)).toEqual([{ id: tapeVariant, quantity: 1, properties: { _reward: 't100' } }]);
    document.body.innerHTML = await renderSnippet('cart-gift-lines', { cart, shop }, { context: 'page' });
    expect(text(document.querySelector('[data-gift-line] .fc-line__name'))).toBe('Point Tape');
    expect(text(document.querySelector('[data-gift-line] .fc-line__price s'))).toBe('$8.95');

    const added = { ...cart, items: [item('a', 12000), item('tape', 1790, { reward: 't100', variant: tapeVariant, quantity: 2 })] };
    document.body.innerHTML = await renderSnippet('cart-gifts', { cart: added, shop }, { context: 'page' });
    const sync = document.querySelector('cart-gift-sync');
    expect(JSON.parse(sync.dataset.updates)).toEqual({ tape: 1 });
    expect(sync.hasAttribute('data-add')).toBe(false);
  });

  it('shows a chosen product gift with the gift lines, with Change gift', () => {
    const page = render('page', 'gift-product');
    expect(page.querySelectorAll('[data-cart-lines] > .fc-line').length).toBe(4);
    const line = page.querySelector('.fc-lines--gifts > [data-gift-line]');
    expect(text(line.querySelector('.fc-line__name'))).toBe('Point Tape');
    expect(line.querySelector('.fc-gift__input:checked').value).toBe(`variant-${tapeVariant}`);
    expect(JSON.parse(line.querySelector('cart-gift-options').dataset.giftLines)).toEqual(['8071:tape']);
    expect(page.querySelector('.fc-gift-choice, cart-gift-sync')).toBeNull();
  });

  it('removes gift lines of tiers the cart dropped under or that are gone', async () => {
    const shop = rewardsShop(rewardsCopy());
    const lines = [item('a', 5000), item('tape', 895, { reward: 't250', variant: tapeVariant }), item('old', 1000, { reward: 't999', variant: 42 })];
    document.body.innerHTML = await renderSnippet('cart-gifts', { cart: { items: lines, total_price: 6895, currency: usd, attributes: {} }, shop }, { context: 'page' });
    expect(JSON.parse(document.querySelector('cart-gift-sync').dataset.updates)).toEqual({ tape: 0, old: 0 });
  });

  it("puts a gift's name in its marker's tooltip as text, not markup", async () => {
    const mask = { id: 'g1', type: 'custom', name: '<b>Mask</b> bag', image: null, description: '', count: 1, value: null };
    const shop = rewardsShop({ freeShipping: null, gifts: { ...rewardsCopy().gifts, tiers: [{ id: 't', minimum: 175, attribute: 'Free gift at $175', gifts: [mask] }] } });
    document.body.innerHTML = await renderSnippet('ui-reward-progress', { cart: { items: [item('a', 4000)], total_price: 4000, currency: usd }, shop, settings: {} });
    expect(document.querySelector('b')).toBeNull();
    expect(document.querySelector('.ui-reward-progress__stop').dataset.tooltip).toBe('<b>Mask</b> bag');
  });
});

describe('whole-cart messages', () => {
  it('never shows a load failure as an empty cart', () => {
    for (const view of ['flyout', 'page']) {
      const failed = render(view, 'ready').querySelector('[data-cart-message="failed"]');
      expect(text(failed.querySelector('h2'))).toBe("We couldn't load your cart");
      expect(failed.querySelector('[data-cart-retry]')).not.toBeNull();
      expect(text(failed)).not.toContain('empty');
    }
    expect(render('flyout', 'ready').querySelector('[data-cart-message="failed"] a').getAttribute('href')).toBe('/lab/cart-store');
  });

  it('marks an empty cart and offers the shortcut and collections from the theme settings', () => {
    const page = render('page', 'empty');
    expect(page.querySelector('cart-items').dataset.cartState).toBe('empty');
    const empty = page.querySelector('[data-cart-message="empty"]');
    expect(text(empty.querySelector('.ui-button--primary'))).toBe('Shop starter kits');
    expect([...page.querySelectorAll('.fc-popular__name')].map(text)).toEqual(['Starter kits', 'Uniforms', 'Weapons']);
  });

  it('keeps reward amounts out of the empty message', () => {
    for (const view of ['flyout', 'page']) {
      const body = text(render(view, 'empty').querySelector('[data-cart-message="empty"] .ui-message__body'));
      expect(body).toBe('Find everything you need for your next bout, from a first kit to competition gear.');
    }
  });
});

describe('cart sources', () => {
  it('builds the flyout and the cart page from the same parts', async () => {
    const drawer = await readFile(resolve('sections/cart-drawer.liquid'), 'utf8');
    const page = await readFile(resolve('sections/main-cart-items.liquid'), 'utf8');
    for (const source of [drawer, page]) {
      for (const part of ["render 'cart-lines'", "render 'cart-summary'", "render 'cart-message', kind: 'empty'", "render 'cart-message', kind: 'failed'", "render 'cart-skeleton'"]) expect(source).toContain(part);
    }
  });

  it('uses no dot glyphs as separators and no apostrophes in Mens or Womens', async () => {
    const files = (await readdir(resolve('snippets'))).filter(name => name.startsWith('cart-')).map(name => resolve('snippets', name));
    files.push(resolve('sections/cart-drawer.liquid'), resolve('sections/main-cart-items.liquid'), resolve('assets/cart-experience.css'));
    const locale = JSON.parse(await readFile(resolve('locales/en.default.json'), 'utf8'));
    const sources = [...(await Promise.all(files.map(file => readFile(file, 'utf8')))), JSON.stringify(locale.sections.cart)];
    for (const source of sources) {
      expect(source).not.toMatch(/[·•]/);
      expect(source).not.toMatch(/\b(Men|Women)['’]s\b/);
    }
  });
});
