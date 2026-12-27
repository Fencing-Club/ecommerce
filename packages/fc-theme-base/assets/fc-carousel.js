/**
 * Drives the announcement bar and the homepage carousels.
 *
 * The announcement bar and the hero cross-fade one slide at a time. The testimonial rail translates a
 * track of cards; the number of visible cards comes from layout, so the page count adapts
 * across breakpoints. Transforms are used rather than scrolling because mandatory scroll
 * snapping cancels in-flight programmatic smooth scrolls.
 *
 * `show()` and `stopAutoplay()` are public: the theme editor script (theme-editor.js) shows the slide a merchant
 * selects and keeps the slides still while they edit.
 */
if (!customElements.get('fc-carousel')) {
  customElements.define(
    'fc-carousel',
    class FcCarousel extends HTMLElement {
      connectedCallback() {
        this.track = this.querySelector('[data-carousel-track]');
        if (!this.track) return;
        // A slide marked data-carousel-first leads the rotation and one marked data-carousel-only is the only slide, as
        // the announcement bar's vacation announcement is before and while the store is away (_announcement.liquid).
        const first = this.track.querySelector('[data-carousel-first]');
        if (first) this.track.prepend(this.trackItem(first));
        const only = this.track.querySelector('[data-carousel-only]');
        this.slides = only ? [only] : Array.from(this.querySelectorAll('[data-carousel-slide]'));
        this.dots = Array.from(this.querySelectorAll('[data-carousel-dot]'));
        if (this.slides.length === 0) return;

        this.isFade = this.dataset.carousel === 'fade';
        this.index = 0;
        this.autoplayDelay = Number(this.dataset.autoplay) || 0;

        // Everything added here comes off when the carousel leaves the page, so moving it, as the theme editor does
        // when a merchant reorders sections, doesn't double the arrows' steps.
        this.listeners = new AbortController();
        const { signal } = this.listeners;

        this.labelSlides();
        this.querySelector('[data-carousel-prev]')?.addEventListener('click', () => this.step(-1), { signal });
        this.querySelector('[data-carousel-next]')?.addEventListener('click', () => this.step(1), { signal });
        this.dots.forEach((dot, i) => dot.addEventListener('click', () => this.goTo(i), { signal }));

        this.addEventListener('keydown', this.onKeydown, { signal });

        // Hero slides after the first hold their photos back until the page has loaded (see _hero-slide.liquid).
        if (document.readyState === 'complete') this.readySlides();
        else window.addEventListener('load', this.readySlides, { once: true, signal });

        if (!this.isFade) {
          this.resizeObserver = new ResizeObserver(() => this.render());
          this.resizeObserver.observe(this);
        }

        if (this.autoplayDelay > 0 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          this.addEventListener('mouseenter', this.pause, { signal });
          this.addEventListener('mouseleave', this.play, { signal });
          this.addEventListener('focusin', this.pause, { signal });
          this.addEventListener('focusout', this.play, { signal });
          this.play();
        }

        this.render();
      }

      /** The track's child that holds `slide`: the slide itself, or on a store the block wrapper around it. */
      trackItem(slide) {
        let item = slide;
        while (item.parentElement !== this.track) item = item.parentElement;
        return item;
      }

      // Slides are theme blocks, which can't know their place, so each gets "2 of 3" from the label template here.
      labelSlides() {
        const template = this.dataset.slideLabel;
        if (!template) return;
        this.slides.forEach((slide, i) => {
          slide.setAttribute('aria-label', template.replace('[index]', String(i + 1)).replace('[count]', String(this.slides.length)));
        });
      }

      disconnectedCallback() {
        this.pause();
        this.resizeObserver?.disconnect();
        this.listeners?.abort();
      }

      readySlides = () => {
        this.toggleAttribute('data-slides-ready', true);
      };

      onKeydown = (event) => {
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          this.step(-1);
        } else if (event.key === 'ArrowRight') {
          event.preventDefault();
          this.step(1);
        }
      };

      // Keep the dots honest when the rail is dragged or flicked directly.
      gap() {
        return parseFloat(getComputedStyle(this.track).columnGap) || 0;
      }

      slideStride() {
        return this.slides[0].getBoundingClientRect().width + this.gap();
      }

      viewportWidth() {
        return (this.track.parentElement || this).clientWidth;
      }

      slidesPerPage() {
        if (this.isFade) return 1;
        const stride = this.slideStride();
        if (!stride) return 1;
        return Math.max(1, Math.round((this.viewportWidth() + this.gap()) / stride));
      }

      pageCount() {
        return Math.max(1, Math.ceil(this.slides.length / this.slidesPerPage()));
      }

      step(direction) {
        this.goTo(this.index + direction);
      }

      /** Shows the slide that holds `element`, such as a block on it, or on the rail the page that slide is on. */
      show(element) {
        const slide = this.slides.findIndex((candidate) => candidate.contains(element));
        if (slide >= 0) this.goTo(Math.floor(slide / this.slidesPerPage()));
      }

      /** Turns autoplay off for as long as the carousel is on the page, even when it's moved. */
      stopAutoplay() {
        delete this.dataset.autoplay;
        this.autoplayDelay = 0;
        this.pause();
      }

      goTo(index) {
        this.readySlides();
        const pages = this.pageCount();
        this.index = ((index % pages) + pages) % pages;
        this.render();
        this.restart();
      }

      render() {
        const pages = this.pageCount();
        if (this.index >= pages) this.index = pages - 1;

        if (this.isFade) {
          this.slides.forEach((slide, i) => {
            const active = i === this.index;
            slide.classList.toggle('is-active', active);
            slide.toggleAttribute('aria-hidden', !active);
          });
        } else {
          const stride = this.slideStride();
          const content = this.slides.length * stride - this.gap();
          const maxOffset = Math.max(0, content - this.viewportWidth());
          const offset = Math.min(this.index * this.slidesPerPage() * stride, maxOffset);
          this.track.style.transform = `translate3d(${-offset}px, 0, 0)`;
        }

        this.syncDots();
      }

      syncDots() {
        const pages = this.pageCount();
        this.dots.forEach((dot, i) => {
          const active = i === this.index;
          dot.setAttribute('aria-selected', String(active));
          dot.hidden = i >= pages;
        });
      }

      play = () => {
        if (this.autoplayDelay <= 0) return;
        this.pause();
        this.timer = setInterval(() => this.step(1), this.autoplayDelay);
      };

      pause = () => {
        clearInterval(this.timer);
        this.timer = null;
      };

      restart() {
        if (this.timer) this.play();
      }
    }
  );
}
