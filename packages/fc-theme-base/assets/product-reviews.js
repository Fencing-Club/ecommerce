/**
 * The product page's Reviews (`blocks/_product-reviews.liquid`). The block renders the first page of reviews from the
 * data Judge.me keeps on the product; this element loads the rest from Judge.me's public review API: another filter
 * chip or sort replaces the list, and Show all loads every matching review. It sends Helpful votes, remembering them
 * in the same browser storage Judge.me's widget uses, opens Judge.me's own Write a review form, starting Judge.me's
 * widget from the template the block keeps it in, and shows each review's date as a relative one, such as 2 weeks
 * ago. Read more opens text cut off at four lines, and review photos open in the photo viewer (`<photo-viewer>`) with
 * the review under them. New cards are copies of the block's empty `review-card`, filled in. It's safe to load more
 * than once.
 */
if (!customElements.get('product-reviews')) {
  const VOTES_KEY = 'judgeme_voted_reviews';
  const PAGE_SIZE = 50;

  /** The API sends a review's text and reply as HTML paragraphs; the card shows them as plain text, a line each. */
  const plainText = (html) =>
    [...new DOMParser().parseFromString(html ?? '', 'text/html').body.childNodes]
      .map((node) => node.textContent.trim())
      .filter(Boolean)
      .join('\n');

  /** Judge.me's sort and filter parameters for a chip and a sort choice. */
  function queryFor(filter, sort) {
    const query = new URLSearchParams();
    if (filter === 'photos') {
      query.set('sort_by', 'with_pictures');
    } else if (sort === 'highest_rating' || sort === 'lowest_rating') {
      query.set('sort_by', 'rating');
      query.set('sort_dir', sort === 'highest_rating' ? 'desc' : 'asc');
    } else {
      query.set('sort_by', sort);
      if (sort === 'created_at') query.set('sort_dir', 'desc');
    }
    if (filter === 'low') for (const rating of [3, 2, 1]) query.append('filter_rating[]', String(rating));
    else if (/^\d$/.test(filter)) query.set('filter_rating', filter);
    return query;
  }

  /** The date as a relative time in the page's language, such as 2 weeks ago. */
  function relativeDate(iso, now = Date.now()) {
    const seconds = (new Date(iso).getTime() - now) / 1000;
    if (Number.isNaN(seconds)) return '';
    const units = [
      ['year', 31536000],
      ['month', 2592000],
      ['week', 604800],
      ['day', 86400],
      ['hour', 3600],
      ['minute', 60],
    ];
    const format = new Intl.RelativeTimeFormat(document.documentElement.lang || undefined, { numeric: 'always' });
    for (const [unit, size] of units) {
      if (Math.abs(seconds) >= size || unit === 'minute') return format.format(Math.round(seconds / size), unit);
    }
    return '';
  }

  function readVotes() {
    try {
      return JSON.parse(localStorage.getItem(VOTES_KEY) || '{}');
    } catch {
      return {};
    }
  }

  class ProductReviews extends HTMLElement {
    // The details sheet on phones moves the reviews into it and back, so they're set up once and keep their filter,
    // sort and list across the moves.
    connectedCallback() {
      if (!this.ready) this.setUp();
      this.addEventListener('click', this.onClick);
      this.addEventListener('pointerover', this.onReachWrite);
      this.addEventListener('focusin', this.onReachWrite);
      this.select?.addEventListener('change', this.onSort);
    }

    disconnectedCallback() {
      this.removeEventListener('click', this.onClick);
      this.removeEventListener('pointerover', this.onReachWrite);
      this.removeEventListener('focusin', this.onReachWrite);
      this.select?.removeEventListener('change', this.onSort);
    }

    setUp() {
      this.ready = true;
      this.list = this.querySelector('[data-review-list]');
      this.template = this.querySelector('[data-review-template]');
      this.captionTemplate = this.querySelector('[data-review-caption]');
      this.more = this.querySelector('[data-review-more]');
      this.status = this.querySelector('[data-review-status]');
      this.select = this.querySelector('.review-toolbar__sort select');
      this.filter = 'all';
      this.sort = this.select?.value || 'created_at';
      this.matching = Number(this.dataset.total);
      // Read more shows for text cut off at four lines, measured once the card has a size.
      this.resizer = new ResizeObserver((entries) => {
        for (const entry of entries) this.updateReadMore(entry.target);
      });
      // With no reviews yet the block has only Write a review.
      if (!this.list) return;
      for (const card of this.list.querySelectorAll('[data-review]')) this.finishCard(card);
      this.updateMore(this.list.children.length);
    }

    onClick = (event) => {
      const target = event.target instanceof Element ? event.target : null;
      const chip = target?.closest('[data-review-filter]');
      if (chip) return this.chooseFilter(chip);
      if (target?.closest('[data-action="show-all-reviews"]')) return this.showAll();
      const write = target?.closest('[data-action="write-review"]');
      if (write) return this.write(write);
      const helpful = target?.closest('[data-action="helpful"]');
      if (helpful) return this.vote(helpful);
      const more = target?.closest('[data-action="read-more"]');
      if (more) return this.readMore(more);
      const reviewPhoto = target?.closest('[data-review-photo]');
      if (reviewPhoto) return this.openReviewPhotos(reviewPhoto);
    };

    onSort = () => {
      this.sort = this.select.value;
      this.load({ all: false });
    };

    chooseFilter(chip) {
      if (chip.getAttribute('aria-pressed') === 'true') return;
      for (const other of this.querySelectorAll('[data-review-filter]')) other.setAttribute('aria-pressed', String(other === chip));
      this.filter = chip.dataset.reviewFilter;
      this.matching = chip.dataset.reviewCount ? Number(chip.dataset.reviewCount) : this.filter === 'all' ? Number(this.dataset.total) : NaN;
      this.load({ all: false });
    }

    showAll() {
      this.load({ all: true });
    }

    /** Replaces the list with the first page of matching reviews, or with all of them. */
    async load({ all }) {
      const perPage = all ? PAGE_SIZE : Number(this.dataset.perPage);
      this.setAttribute('aria-busy', 'true');
      this.status.textContent = '';
      try {
        const reviews = [];
        let page = 1;
        let pages = 1;
        do {
          const data = await this.fetchPage(page, perPage);
          reviews.push(...data.reviews);
          pages = data.pagination?.total_pages ?? 1;
          page += 1;
        } while (all && page <= pages);
        this.resizer.disconnect();
        this.list.replaceChildren(...reviews.map((review) => this.card(review)));
        if (reviews.length === 0) this.status.textContent = this.dataset.noneLabel ?? '';
        this.updateMore(reviews.length, all ? false : Number.isFinite(this.matching) ? undefined : pages > 1);
      } catch {
        this.status.textContent = this.dataset.errorLabel ?? '';
      } finally {
        this.removeAttribute('aria-busy');
      }
    }

    async fetchPage(page, perPage) {
      const query = queryFor(this.filter, this.sort);
      query.set('shop_domain', this.dataset.shop);
      query.set('platform', 'shopify');
      query.set('product_id', this.dataset.productId);
      query.set('page', String(page));
      query.set('per_page', String(perPage));
      const response = await fetch(`${this.dataset.api}/reviews/reviews_for_widget?${query}`, { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error(`Reviews request failed: ${response.status}`);
      return response.json();
    }

    /** Shows Show all while more reviews match than the list holds. */
    updateMore(shown, morePages) {
      if (!this.more) return;
      const hasMore = morePages ?? (Number.isFinite(this.matching) ? this.matching > shown : false);
      this.more.hidden = !hasMore;
      const label = this.more.querySelector('.ui-button__label') ?? this.more;
      label.textContent = Number.isFinite(this.matching) ? this.dataset.showAllLabel.replace('[count]', String(this.matching)) : this.dataset.showMoreLabel;
    }

    /** A filled-in copy of the empty card. */
    card(review) {
      const card = this.template.content.firstElementChild.cloneNode(true);
      const field = (name) => card.querySelector(`[data-review-${name}]`);
      const name = review.reviewer_name ?? '';
      const rating = Number(review.rating) || 0;
      card.dataset.reviewId = review.uuid ?? '';
      card.dataset.reviewRating = String(rating);
      field('name').textContent = name;
      field('verified').hidden = !review.verified_buyer;
      const bought = this.boughtOptions(review.product_variant_title);
      field('bought').replaceChildren(
        ...bought.map(([label, value]) => {
          const row = document.createElement('div');
          row.className = 'review-card__option';
          const term = document.createElement('dt');
          term.textContent = label;
          const detail = document.createElement('dd');
          detail.textContent = value;
          row.append(term, detail);
          return row;
        }),
      );
      field('bought').hidden = bought.length === 0;
      field('date').setAttribute('datetime', review.created_at ?? '');
      this.setStars(field('stars'), rating);
      field('title').textContent = review.title ?? '';
      field('title').hidden = !review.title;
      field('body').textContent = plainText(review.body_html);
      this.fillPhotos(field('photos'), review.pictures_urls ?? [], name);
      field('helpful').textContent = this.dataset.helpfulLabel.replace('[count]', String(review.thumb_up ?? 0));
      const reply = plainText(review.reply_content);
      field('reply').hidden = !reply;
      field('reply-from').textContent = reply ? this.dataset.replyLabel.replace('[name]', review.shop_reply_name ?? '') : '';
      field('reply-body').textContent = reply;
      this.finishCard(card);
      return card;
    }

    setStars(container, rating) {
      const stars = container.querySelector('[role="img"]');
      stars.style.setProperty('--rating', String(rating));
      // One decimal place, as the theme writes ratings: 5.0, not 5.
      stars.setAttribute('aria-label', this.dataset.ratingLabel.replace('[rating]', rating.toFixed(1)));
    }

    /** Three photos, then a tile that opens the rest; the photos past the third stay in the card for the viewer. */
    fillPhotos(container, pictures, name) {
      const buttons = pictures.map((picture, index) => {
        const button = document.createElement('button');
        Object.assign(button, { type: 'button', className: 'review-card__photo', hidden: index >= 3 });
        Object.assign(button.dataset, { reviewPhoto: String(index), src: picture.huge ?? picture.original, thumb: picture.compact });
        const image = document.createElement('img');
        Object.assign(image, { src: picture.compact, alt: this.dataset.photoLabel.replace('[name]', name), width: 88, height: 88, loading: 'lazy' });
        button.append(image);
        return button;
      });
      if (pictures.length > 3) {
        const more = document.createElement('button');
        Object.assign(more, { type: 'button', className: 'review-card__photo review-card__photo--more', textContent: `+${pictures.length - 3}` });
        more.dataset.reviewPhoto = '3';
        more.setAttribute('aria-label', this.dataset.morePhotosLabel.replace('[count]', String(pictures.length - 3)).replace('[name]', name));
        buttons.push(more);
      }
      container.replaceChildren(...buttons);
      container.hidden = pictures.length === 0;
    }

    /** The options bought as name and value pairs, such as Hand and Right, from a variant title such as Right / 46. */
    boughtOptions(variantTitle) {
      if (!variantTitle) return [];
      const names = JSON.parse(this.dataset.options || '[]');
      const values = variantTitle.split(' / ');
      if (values.length !== names.length) return [[this.dataset.boughtLabel, variantTitle]];
      return values.map((value, index) => [names[index], value]);
    }

    updateReadMore(body) {
      const more = body.parentElement?.querySelector('[data-action="read-more"]');
      if (!more || 'expanded' in body.dataset) return;
      more.hidden = body.scrollHeight <= body.clientHeight + 1;
    }

    readMore(button) {
      const body = button.parentElement.querySelector('[data-review-body]');
      body.dataset.expanded = '';
      this.resizer.unobserve(body);
      button.hidden = true;
      // The button goes away, so focus moves to the text it opened.
      body.tabIndex = -1;
      body.focus({ preventScroll: true });
    }

    /** The viewer's caption: the review's stars, name and Verified purchase, then its title or, without one, its text. */
    caption({ name, rating, verified, text, body }) {
      const caption = this.captionTemplate.content.firstElementChild.cloneNode(true);
      this.setStars(caption, rating);
      caption.querySelector('[data-caption-name]').textContent = name;
      caption.querySelector('[data-caption-verified]').hidden = !verified;
      const line = caption.querySelector('[data-caption-text]');
      line.textContent = text;
      line.hidden = !text;
      if (body) line.dataset.body = '';
      return caption;
    }

    /** A review's photos, from the one tapped, with the review under each. */
    openReviewPhotos(button) {
      const card = button.closest('[data-review]');
      const title = card.querySelector('[data-review-title]');
      const caption = this.caption({
        name: card.querySelector('[data-review-name]').textContent,
        rating: Number(card.dataset.reviewRating),
        verified: !card.querySelector('[data-review-verified]').hidden,
        text: title.hidden ? card.querySelector('[data-review-body]').textContent : title.textContent,
        body: title.hidden,
      });
      const photos = [...card.querySelectorAll('.review-card__photo[data-src]')].map((photo) => ({
        src: photo.dataset.src,
        thumb: photo.dataset.thumb,
        alt: photo.querySelector('img').alt,
        caption,
      }));
      this.openViewer(photos, Number(button.dataset.reviewPhoto), button);
    }

    async openViewer(photos, index, opener) {
      await customElements.whenDefined('photo-viewer');
      const viewer = document.getElementById(this.dataset.viewer)?.closest('photo-viewer');
      viewer?.fill(photos);
      viewer?.show(index, opener);
    }

    /** The relative date, and the Helpful button pressed if this browser already voted. */
    finishCard(card) {
      const date = card.querySelector('[data-review-date]');
      const iso = date?.getAttribute('datetime');
      if (iso) date.textContent = relativeDate(iso);
      if (readVotes()[card.dataset.reviewId]?.voteType) this.markVoted(card.querySelector('[data-action="helpful"]'));
      this.resizer.observe(card.querySelector('[data-review-body]'));
    }

    markVoted(button) {
      button.setAttribute('aria-pressed', 'true');
      button.disabled = true;
    }

    async vote(button) {
      const card = button.closest('[data-review]');
      const id = card?.dataset.reviewId;
      if (!id || button.disabled) return;
      const label = button.querySelector('[data-review-helpful]');
      const count = Number(label.textContent.match(/\d+/)?.[0] ?? 0) + 1;
      this.markVoted(button);
      label.textContent = this.dataset.helpfulLabel.replace('[count]', String(count));
      const votes = readVotes();
      votes[id] = { up: count, down: 0, voteType: 'up' };
      try {
        localStorage.setItem(VOTES_KEY, JSON.stringify(votes));
      } catch {
        // Private browsing can refuse storage; the vote still counts.
      }
      const body = new URLSearchParams({ review_uuid: id, thumb_type: 'up' });
      await fetch(`${this.dataset.api}/thumbs`, { method: 'POST', body, headers: { Accept: 'application/json' } }).catch(() => {});
    }

    /** Starts Judge.me's widget when the pointer or focus reaches Write a review, ahead of the click. */
    onReachWrite = (event) => {
      if (event.target instanceof Element && event.target.closest('[data-action="write-review"]')) this.loadApp();
    };

    /**
     * Puts Judge.me's widget on the page and starts Judge.me, once. Resolves with the widget's own Write a review
     * button, or nothing when Judge.me isn't on the page. The block keeps the widget in a template, so a product page
     * loads Judge.me's widget, with its many scripts and styles, only for a shopper about to write a review.
     */
    loadApp() {
      this.app ??= new Promise((resolve) => {
        const holder = this.querySelector('.product-reviews__app');
        const template = holder?.querySelector('template');
        const judgeme = window.jdgm;
        // Without Judge.me's app embed, or with Judge.me switched off for the page, there's no form to open.
        if (!template || !judgeme?.CDN_BASE_URL || judgeme._blocked) return resolve(null);
        // Judge.me's widget draws this button, which opens the form as a dialog. The widget's server-rendered markup
        // also holds an older Write a review link, but that one opens the form inside the hidden widget.
        const drawn = new Promise((done) => {
          const observer = new MutationObserver(() => {
            const button = holder.querySelector('.jm-action-buttons__button');
            if (!button) return;
            observer.disconnect();
            done(button);
          });
          observer.observe(holder, { childList: true, subtree: true });
        });
        // Judge.me sets the form up just after drawing the button, and a click before then does nothing.
        const ready = new Promise((done) => document.addEventListener('jdgm.doneSetupReviewForm', done, { once: true }));
        resolve(Promise.all([drawn, ready]).then(([button]) => button));
        const widget = template.content.cloneNode(true);
        // Scripts copied out of a template don't run; fresh ones do. The widget's script hands Judge.me its data.
        for (const script of widget.querySelectorAll('script')) {
          const fresh = document.createElement('script');
          for (const { name, value } of script.attributes) fresh.setAttribute(name, value);
          fresh.textContent = script.textContent;
          script.replaceWith(fresh);
        }
        template.replaceWith(widget);
        // Judge.me's loader looks for widgets once, when it first runs, and found none then. Clearing its run-once flag
        // and running it again starts the widget now on the page.
        judgeme._loaderExecuted = false;
        const loader = document.createElement('script');
        loader.src = `${judgeme.CDN_BASE_URL}loader.js`;
        document.head.append(loader);
      });
      return this.app;
    }

    /** Opens Judge.me's Write a review form, with the button's spinner showing while Judge.me's widget loads. */
    async write(button) {
      if (button.classList.contains('loading')) return;
      button.classList.add('loading');
      button.setAttribute('aria-busy', 'true');
      button.querySelector('.loading__spinner')?.classList.remove('hidden');
      // A widget that never comes, such as on a broken connection, stops the spinner rather than leave it turning.
      const open = await Promise.race([this.loadApp(), new Promise((resolve) => setTimeout(resolve, 15000))]);
      button.classList.remove('loading');
      button.removeAttribute('aria-busy');
      button.querySelector('.loading__spinner')?.classList.add('hidden');
      if (!open) return;
      // On phones, Reviews opens in the details section's sheet, a modal dialog that would cover Judge.me's form.
      this.closest('dialog[open]')?.close();
      open.click();
    }
  }

  customElements.define('product-reviews', ProductReviews);
}
