/**
 * The product page's Reviews (`blocks/_product-reviews.liquid`). The block renders the first page of reviews from the
 * data Judge.me keeps on the product; this element loads the rest from Judge.me's public review API: another filter
 * chip or sort replaces the list, and Show all loads every matching review. It sends Helpful votes, remembering them
 * in the same browser storage Judge.me's widget uses, opens Judge.me's own Write a review form from the hidden app
 * block, and shows each review's date as a relative one, such as 2 weeks ago. New cards are copies of the block's
 * empty `review-card`, filled in. It's safe to load more than once.
 */
if (!customElements.get('product-reviews')) {
  const VOTES_KEY = 'judgeme_voted_reviews';
  const PAGE_SIZE = 50;

  /** The API sends a review's text as HTML paragraphs; the card shows it as plain text. */
  const plainText = (html) =>
    [...new DOMParser().parseFromString(html ?? '', 'text/html').body.childNodes]
      .map((node) => node.textContent.trim())
      .filter(Boolean)
      .join(' ');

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
    connectedCallback() {
      this.list = this.querySelector('[data-review-list]');
      this.template = this.querySelector('[data-review-template]');
      this.more = this.querySelector('[data-review-more]');
      this.status = this.querySelector('[data-review-status]');
      this.select = this.querySelector('.review-toolbar__sort select');
      this.filter = 'all';
      this.sort = this.select?.value || 'created_at';
      this.matching = Number(this.dataset.total);
      this.addEventListener('click', this.onClick);
      this.select?.addEventListener('change', this.onSort);
      for (const card of this.list.querySelectorAll('[data-review]')) this.finishCard(card);
      this.updateMore(this.list.children.length);
    }

    disconnectedCallback() {
      this.removeEventListener('click', this.onClick);
      this.select?.removeEventListener('change', this.onSort);
    }

    onClick = (event) => {
      const target = event.target instanceof Element ? event.target : null;
      const chip = target?.closest('[data-review-filter]');
      if (chip) return this.chooseFilter(chip);
      if (target?.closest('[data-action="show-all-reviews"]')) return this.showAll();
      if (target?.closest('[data-action="write-review"]')) return this.write();
      const helpful = target?.closest('[data-action="helpful"]');
      if (helpful) return this.vote(helpful);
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
      card.dataset.reviewId = review.uuid ?? '';
      field('initials').textContent = name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((word) => word[0].toUpperCase())
        .join('');
      field('name').textContent = name;
      field('verified').hidden = !review.verified_buyer;
      field('date').setAttribute('datetime', review.created_at ?? '');
      const stars = field('stars').querySelector('[role="img"]');
      const rating = Number(review.rating) || 0;
      stars.style.setProperty('--rating', `${(rating / 5) * 100}%`);
      stars.setAttribute('aria-label', this.dataset.ratingLabel.replace('[rating]', String(rating)));
      field('title').textContent = review.title ?? '';
      field('title').hidden = !review.title;
      field('body').textContent = plainText(review.body_html);
      const meta = this.optionsText(review.product_variant_title);
      field('meta').textContent = meta;
      field('meta').hidden = !meta;
      const photos = (review.pictures_urls ?? []).map((picture) => (typeof picture === 'string' ? picture : (picture.compact ?? picture.small ?? picture.original))).filter(Boolean);
      field('photos').replaceChildren(
        ...photos.map((src) => {
          const image = document.createElement('img');
          Object.assign(image, { className: 'review-card__photo', src, alt: this.dataset.photoLabel.replace('[name]', name), width: 64, height: 64, loading: 'lazy' });
          return image;
        }),
      );
      field('photos').hidden = photos.length === 0;
      field('helpful').textContent = this.dataset.helpfulLabel.replace('[count]', String(review.thumb_up ?? 0));
      this.finishCard(card);
      return card;
    }

    /** The options bought, such as Hand: Right, Size: 46, from a variant title such as Right / 46. */
    optionsText(variantTitle) {
      if (!variantTitle) return '';
      const names = JSON.parse(this.dataset.options || '[]');
      const values = variantTitle.split(' / ');
      if (values.length !== names.length) return variantTitle;
      return values.map((value, index) => this.dataset.optionLabel.replace('[name]', names[index]).replace('[value]', value)).join(', ');
    }

    /** The relative date, and the Helpful button pressed if this browser already voted. */
    finishCard(card) {
      const date = card.querySelector('[data-review-date]');
      const iso = date?.getAttribute('datetime');
      if (iso) date.textContent = relativeDate(iso);
      if (readVotes()[card.dataset.reviewId]?.voteType) this.markVoted(card.querySelector('[data-action="helpful"]'));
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

    /** Opens Judge.me's Write a review form, which its hidden widget owns. */
    write() {
      this.querySelector('.product-reviews__app .jm-action-buttons__button, .product-reviews__app .jdgm-write-rev-link')?.click();
    }
  }

  customElements.define('product-reviews', ProductReviews);
}
