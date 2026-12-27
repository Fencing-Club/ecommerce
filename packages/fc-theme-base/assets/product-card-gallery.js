/**
 * A product card's photos. The arrows step through them and the progress bar follows the photo in view, including
 * after a swipe on a touch screen. Pointing at a color button under the photo, or moving focus to it, previews that
 * color's photo, and leaving puts the photo back; each change fades the new photo in. Choosing the color keeps its photo, rings the swatch and points the
 * card's links at that color. A color's photo is one of the card's photos, which the card moves to, or another photo,
 * which takes the first place. Photos after the first come as data: the card builds them, and loads them, only once the
 * shopper reaches for them.
 */
class ProductCardGallery extends HTMLElement {
  connectedCallback() {
    this.track = this.querySelector('.ui-product-card__track');
    this.segments = [...this.querySelectorAll('.ui-product-card__segment')];
    this.card = this.closest('.ui-product-card');
    this.index = 0;
    const image = this.firstImage;
    // The card's own first photo, which a color among the card's photos puts back.
    this.ownFirst = image && { src: image.getAttribute('src'), srcset: image.getAttribute('srcset'), alt: image.alt };

    // The color button a node sits in, when it's one of this card's.
    const swatchAt = (node) => {
      const swatch = node instanceof Element ? node.closest('[data-card-swatch]') : null;
      return swatch && this.card.contains(swatch) ? swatch : null;
    };
    this.onSwatchClick = (event) => {
      const swatch = swatchAt(event.target);
      if (swatch) this.choose(swatch);
    };
    // Touch screens tap to choose, so only a mouse previews.
    this.onSwatchOver = (event) => {
      const swatch = swatchAt(event.target);
      if (swatch && event.pointerType === 'mouse') this.preview(swatch);
    };
    this.onSwatchOut = (event) => {
      if (event.pointerType !== 'mouse' || !swatchAt(event.target) || swatchAt(event.relatedTarget)) return;
      // A swatch with keyboard focus keeps showing its photo when the pointer leaves.
      const focused = this.card.querySelector('[data-card-swatch]:focus-visible');
      if (focused) this.preview(focused);
      else this.endPreview();
    };
    this.onSwatchFocus = (event) => {
      const swatch = swatchAt(event.target);
      if (swatch?.matches(':focus-visible')) this.preview(swatch);
    };
    this.onSwatchBlur = (event) => {
      if (swatchAt(event.target) && !swatchAt(event.relatedTarget)) this.endPreview();
    };
    this.card?.addEventListener('click', this.onSwatchClick);
    this.card?.addEventListener('pointerover', this.onSwatchOver);
    this.card?.addEventListener('pointerout', this.onSwatchOut);
    this.card?.addEventListener('focusin', this.onSwatchFocus);
    this.card?.addEventListener('focusout', this.onSwatchBlur);

    if (!this.track || this.segments.length < 2) return;
    // Pointing at the photos, touching them or tabbing in readies the next photo, before an arrow or swipe needs it.
    this.onReach = () => this.loadPhotos(1);
    this.addEventListener('pointerenter', this.onReach);
    this.addEventListener('focusin', this.onReach);
    this.track.addEventListener('touchstart', this.onReach, { passive: true });
    this.onClick = (event) => {
      const arrow = event.target.closest('.ui-product-card__arrow');
      if (!arrow) return;
      event.preventDefault();
      this.show(this.index + Number(arrow.dataset.step));
    };
    this.onScroll = () => {
      this.loadPhotos();
      const index = Math.round(this.track.scrollLeft / this.track.clientWidth);
      // While an arrow's scroll is under way, the bar already shows where it is going.
      if (this.target !== undefined) {
        if (index === this.target) this.target = undefined;
        return;
      }
      this.mark(index);
    };
    this.addEventListener('click', this.onClick);
    this.track.addEventListener('scroll', this.onScroll, { passive: true });
  }

  disconnectedCallback() {
    this.card?.removeEventListener('click', this.onSwatchClick);
    this.card?.removeEventListener('pointerover', this.onSwatchOver);
    this.card?.removeEventListener('pointerout', this.onSwatchOut);
    this.card?.removeEventListener('focusin', this.onSwatchFocus);
    this.card?.removeEventListener('focusout', this.onSwatchBlur);
    if (this.onClick) this.removeEventListener('click', this.onClick);
    if (this.onScroll) this.track?.removeEventListener('scroll', this.onScroll);
    if (this.onReach) {
      this.removeEventListener('pointerenter', this.onReach);
      this.removeEventListener('focusin', this.onReach);
      this.track?.removeEventListener('touchstart', this.onReach);
    }
  }

  /**
   * Builds the photos after the first from the card's data, without their sources. The card sends them as data rather
   * than elements, so a page of cards stays small until the shopper reaches for one card's photos. Each photo's srcset
   * is its src at each of the card's widths.
   */
  buildPhotos() {
    const data = this.querySelector(':scope > script[data-card-photos]');
    if (!data) return;
    const { sizes, widths, photos } = JSON.parse(data.textContent);
    const sized = (src, width) => {
      const url = new URL(src, document.baseURI);
      url.searchParams.set('width', width);
      return url.href;
    };
    const images = photos.map(({ src, alt }) => {
      const image = document.createElement('img');
      image.className = 'ui-product-card__image';
      image.alt = alt;
      image.sizes = sizes;
      image.loading = 'lazy';
      image.dataset.src = src;
      image.dataset.srcset = widths
        .split(',')
        .map((width) => `${sized(src, width.trim())} ${width.trim()}w`)
        .join(', ');
      return image;
    });
    this.track.append(...images);
    data.remove();
  }

  /**
   * Gives photos after the first their sources, the next `count` of them or all. The card builds them without, so a
   * page of cards downloads one photo each until the shopper reaches for more. They stay lazy, so only the ones near
   * the photo in view download.
   */
  loadPhotos(count = Infinity) {
    this.buildPhotos();
    const waiting = [...this.track.querySelectorAll('.ui-product-card__image[data-src]')].slice(0, count);
    for (const image of waiting) {
      if (image.dataset.srcset) image.srcset = image.dataset.srcset;
      image.src = image.dataset.src;
      delete image.dataset.srcset;
      delete image.dataset.src;
    }
  }

  show(index, { instant = false } = {}) {
    const count = this.segments.length;
    if (count < 2) return;
    this.loadPhotos();
    this.target = (index + count) % count;
    this.mark(this.target);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.track.scrollTo({ left: this.target * this.track.clientWidth, behavior: instant || reduced ? 'instant' : 'smooth' });
  }

  mark(index) {
    this.index = index;
    this.segments.forEach((segment, i) => segment.toggleAttribute('data-current', i === index));
  }

  get firstImage() {
    return this.track?.querySelector('.ui-product-card__image');
  }

  setFirstPhoto({ src, srcset, alt }) {
    const image = this.firstImage;
    if (!image || !src || image.getAttribute('src') === src) return;
    image.srcset = srcset ?? '';
    image.src = src;
    image.alt = alt ?? '';
  }

  /** Shows a color's photo: moves to it among the card's photos, or puts it first. */
  showColor(swatch, options) {
    if (swatch.dataset.photoIndex !== undefined) {
      // Another color's photo may hold the first place; the card's own goes back.
      if (this.ownFirst) this.setFirstPhoto(this.ownFirst);
      this.show(Number(swatch.dataset.photoIndex), options);
      return;
    }
    if (!swatch.dataset.photoSrc) return;
    this.setFirstPhoto({ src: swatch.dataset.photoSrc, srcset: swatch.dataset.photoSrcset, alt: swatch.dataset.photoAlt });
    this.show(0, options);
  }

  /** Which photo is in view: its place and the photo in the first place. */
  get showing() {
    return `${this.index} ${this.firstImage?.getAttribute('src')}`;
  }

  /** Changes the photo in view, fading the new one in over the tile so a color change reads as one, not a jump. */
  swap(change) {
    const before = this.showing;
    change();
    if (!this.track || this.showing === before) return;
    this.fade?.cancel();
    this.fade = this.track.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 200, easing: 'cubic-bezier(0, 0, 0.2, 1)' });
  }

  /** Shows a color's photo for now, remembering what was in view so it can come back. */
  preview(swatch) {
    if (!this.resting) {
      const image = this.firstImage;
      this.resting = { index: this.index, src: image?.getAttribute('src'), srcset: image?.getAttribute('srcset'), alt: image?.alt };
    }
    this.swap(() => this.showColor(swatch, { instant: true }));
  }

  /** Puts back the photo that was in view before the preview. */
  endPreview() {
    if (!this.resting) return;
    const { index, ...photo } = this.resting;
    this.resting = undefined;
    this.swap(() => {
      this.setFirstPhoto(photo);
      this.show(index, { instant: true });
    });
  }

  /** Makes a color the card's current one. */
  choose(swatch) {
    this.resting = undefined;
    for (const other of this.card.querySelectorAll('[data-card-swatch]')) {
      other.setAttribute('aria-pressed', String(other === swatch));
    }
    if (swatch.dataset.url) {
      for (const link of this.card.querySelectorAll('.ui-product-card__track, .ui-product-card__link')) {
        link.href = swatch.dataset.url;
      }
    }
    this.swap(() => this.showColor(swatch));
  }
}

if (!customElements.get('product-card-gallery')) customElements.define('product-card-gallery', ProductCardGallery);
