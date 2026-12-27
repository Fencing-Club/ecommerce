/**
 * `<photo-gallery>`: photos in a sideways track (`[data-photo-track]`) that snaps to each one. Arrows
 * (`[data-photo-step]`) slide to the next one, and thumbnails and dots (`[data-photo-index]`) show theirs straight
 * away, without scrolling past the photos between. `step()` and the arrows go round: past the last photo the first slides in from the right as if it came next, and before the first the last
 * slides in from the left. The counter
 * (`[data-photo-counter]`, its `data-template` holding `[index]`) and the current thumbnail or dot follow the track as
 * it scrolls, swipes included. `show(index)` moves to a photo and `showMedia(id)` to the photo with that
 * `data-media-id`, as when a variant is picked. Quick view, the product page's gallery and its photo viewer use it.
 */
class PhotoGallery extends HTMLElement {
  connectedCallback() {
    this.track = this.querySelector('[data-photo-track]');
    this.addEventListener('click', this.onClick);
    this.track?.addEventListener('scroll', this.onScroll, { passive: true });
    this.track?.addEventListener('scrollend', this.onScrollEnd);
  }

  disconnectedCallback() {
    this.removeEventListener('click', this.onClick);
    this.track?.removeEventListener('scroll', this.onScroll);
    this.track?.removeEventListener('scrollend', this.onScrollEnd);
  }

  get slides() {
    return [...(this.track?.children ?? [])];
  }

  get current() {
    return Number(this.dataset.currentPhoto ?? 0);
  }

  /** The scroll position that brings a slide to the start of the track. */
  offsetOf(slide) {
    return slide.offsetLeft - (this.slides[0]?.offsetLeft ?? 0);
  }

  show(index, behavior = 'smooth') {
    const slides = this.slides;
    if (!this.track || slides.length === 0) return;
    // A slide still going round ends where it was headed.
    for (const animation of this.slideAnimations ?? []) animation.finish();
    const position = Math.max(0, Math.min(slides.length - 1, index));
    // Where a smooth scroll is headed, so a quick second click on an arrow goes on from there.
    this.heading = behavior === 'smooth' ? position : null;
    this.track.scrollTo({ left: this.offsetOf(slides[position]), behavior });
    // A jump doesn't always fire a scroll event, and the track may not have settled yet, so mark the photo itself.
    if (behavior === 'instant') this.select(position);
  }

  /** Moves by `delta` photos, going round from the last to the first and back. */
  step(delta) {
    const count = this.slides.length;
    if (count === 0) return;
    const target = (this.heading ?? this.current) + delta;
    if (target >= 0 && target < count) this.show(target);
    else if (count > 1) this.wrap(target < 0 ? count - 1 : 0, Math.sign(delta));
  }

  /**
   * Goes round to the photo at the other end as if it came next: jumps to it, then slides the photo that was shown out
   * one way and the new one in from the other, so the track never scrolls back past the photos between. Snapping is
   * off meanwhile, since it follows the moving photos and would pull the track along with them.
   */
  wrap(index, direction) {
    const slides = this.slides;
    const leaving = slides[this.heading ?? this.current];
    const arriving = slides[index];
    const distance = this.offsetOf(leaving) - this.offsetOf(arriving);
    const pitch = slides[1].offsetLeft - slides[0].offsetLeft;
    this.show(index, 'instant');
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timing = { duration: 350, easing: 'ease-out' };
    const animations = [
      leaving.animate({ transform: [`translateX(${-distance}px)`, `translateX(${-distance - direction * pitch}px)`] }, timing),
      arriving.animate({ transform: [`translateX(${direction * pitch}px)`, 'translateX(0)'] }, timing),
    ];
    this.slideAnimations = animations;
    this.track.style.scrollSnapType = 'none';
    animations[1].finished.then(() => {
      if (this.slideAnimations === animations) this.track.style.scrollSnapType = '';
    });
  }

  showMedia(mediaId, behavior) {
    const index = this.slides.findIndex((slide) => slide.dataset.mediaId === String(mediaId));
    if (index >= 0) this.show(index, behavior);
  }

  mark() {
    const slides = this.slides;
    if (!this.track || slides.length === 0 || this.track.clientWidth === 0) return;
    let index = 0;
    let nearest = Infinity;
    slides.forEach((slide, position) => {
      const distance = Math.abs(this.offsetOf(slide) - this.track.scrollLeft);
      if (distance < nearest) {
        nearest = distance;
        index = position;
      }
    });
    if (index === this.heading) this.heading = null;
    this.select(index);
  }

  /** Marks a photo as the one shown: the counter, the thumbnail or dot, and a change event. */
  select(index) {
    if (String(index) === this.dataset.currentPhoto) return;
    this.dataset.currentPhoto = String(index);
    const counter = this.querySelector('[data-photo-counter]');
    if (counter) counter.textContent = counter.dataset.template.replace('[index]', String(index + 1));
    for (const item of this.querySelectorAll('[data-photo-index]')) {
      if (Number(item.dataset.photoIndex) === index) {
        item.setAttribute('aria-current', 'true');
        this.reveal(item);
      } else item.removeAttribute('aria-current');
    }
    this.dispatchEvent(new CustomEvent('photo-gallery:change', { bubbles: true, detail: { index } }));
  }

  /** Scrolls a row of thumbnails sideways, when it's wider than its box, to center the current one. */
  reveal(item) {
    const row = item.parentElement;
    if (!row || row.scrollWidth <= row.clientWidth) return;
    const offset = item.getBoundingClientRect().left - row.getBoundingClientRect().left;
    row.scrollTo({ left: row.scrollLeft + offset - (row.clientWidth - item.offsetWidth) / 2, behavior: 'smooth' });
  }

  // A scroll that stopped short, as when a swipe cuts in, no longer has a photo it's headed to.
  onScrollEnd = () => {
    this.heading = null;
  };

  onScroll = () => {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.mark());
  };

  onClick = (event) => {
    const item = event.target.closest('[data-photo-index]');
    if (item && this.contains(item)) this.show(Number(item.dataset.photoIndex), 'instant');
    const arrow = event.target.closest('[data-photo-step]');
    if (arrow && this.contains(arrow)) this.step(Number(arrow.dataset.photoStep));
  };
}

if (!customElements.get('photo-gallery')) customElements.define('photo-gallery', PhotoGallery);
