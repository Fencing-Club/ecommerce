// A toast: a short confirmation that closes itself after 5 seconds, or after data-duration milliseconds. It waits while
// the pointer is over it or focus is in it, and Escape closes it at once. On touch screens a swipe down or sideways
// throws it away; a short drag springs back. Closing it fires toast:close, which bubbles.
//
// It rises into place as it arrives (UI/Toast in component-ui.css) and drops away as it goes. Reduced motion fades it
// in and out without moving it.
if (!customElements.get('ui-toast')) {
  // How far a swipe must go, in pixels, or how fast, in pixels per millisecond, to throw the toast away.
  const THROW_DISTANCE = 48;
  const THROW_SPEED = 0.5;

  customElements.define(
    'ui-toast',
    class UiToast extends HTMLElement {
      connectedCallback() {
        if (this.ready) return;
        this.ready = true;
        this.addEventListener('pointerenter', () => this.hold());
        this.addEventListener('focusin', () => this.hold());
        this.addEventListener('pointerleave', () => {
          if (!this.matches(':focus-within') && !this.swipe) this.wait();
        });
        this.addEventListener('focusout', (event) => {
          if (!this.contains(event.relatedTarget) && !this.matches(':hover')) this.wait();
        });
        this.addEventListener('keydown', (event) => {
          if (event.key === 'Escape') this.close();
        });
        this.addEventListener('pointerdown', this.onPointerDown);
        // A swipe that ends on the button isn't a press of it.
        this.addEventListener(
          'click',
          (event) => {
            if (!this.swiped) return;
            this.swiped = false;
            event.preventDefault();
            event.stopPropagation();
          },
          { capture: true },
        );
        this.wait();
      }

      disconnectedCallback() {
        clearTimeout(this.timer);
      }

      hold() {
        clearTimeout(this.timer);
      }

      wait() {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.close(), Number(this.dataset.duration) || 5000);
      }

      get reducedMotion() {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      }

      // Follows a finger or pen along whichever way it first moves: down or right throws the toast away, the other
      // ways only give a little.
      onPointerDown = (event) => {
        if (event.pointerType === 'mouse' || this.closing) return;
        this.swiped = false;
        const start = { x: event.clientX, y: event.clientY, time: event.timeStamp };
        let axis = null;
        const travel = (moveEvent) => {
          const distance = axis === 'x' ? moveEvent.clientX - start.x : moveEvent.clientY - start.y;
          return { distance, shift: distance > 0 ? distance : distance * 0.2 };
        };
        const move = (moveEvent) => {
          const dx = moveEvent.clientX - start.x;
          const dy = moveEvent.clientY - start.y;
          if (!axis) {
            if (Math.hypot(dx, dy) < 8) return;
            axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
            this.swipe = axis;
            this.hold();
          }
          const { distance, shift } = travel(moveEvent);
          this.style.transform = `translate${axis.toUpperCase()}(${shift}px)`;
          this.style.opacity = String(1 - Math.min(Math.max(distance, 0) / 240, 0.5));
        };
        const end = (endEvent) => {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', end);
          window.removeEventListener('pointercancel', end);
          if (!axis) return;
          this.swipe = null;
          this.swiped = true;
          const { distance } = travel(endEvent);
          const speed = distance / Math.max(endEvent.timeStamp - start.time, 1);
          if (endEvent.type === 'pointerup' && (distance > THROW_DISTANCE || speed > THROW_SPEED)) {
            this.close({ thrown: axis });
            return;
          }
          const from = { transform: this.style.transform, opacity: this.style.opacity };
          this.style.transform = '';
          this.style.opacity = '';
          this.animate([from, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
          if (!this.matches(':focus-within')) this.wait();
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', end);
        window.addEventListener('pointercancel', end);
      };

      /** Closes the toast. `thrown` is the axis a swipe threw it along, so it keeps going that way. */
      close({ thrown } = {}) {
        if (this.closing) return;
        this.closing = true;
        clearTimeout(this.timer);
        // Focus in the toast goes back where it was when the toast showed, so it isn't lost with the toast.
        if (this.contains(document.activeElement) && this.returnFocus?.isConnected) {
          this.returnFocus.focus({ preventScroll: true });
        }
        this.inert = true;
        this.dispatchEvent(new CustomEvent('toast:close', { bubbles: true }));
        const style = getComputedStyle(this);
        const at = style.transform === 'none' ? '' : style.transform;
        const from = { transform: at || 'none', opacity: style.opacity };
        let to = { transform: `${at} translateY(0.8rem) scale(0.98)`, opacity: 0 };
        let timing = { duration: 160, easing: 'cubic-bezier(0.4, 0, 1, 1)' };
        if (thrown) {
          to = { transform: `${at} translate${thrown.toUpperCase()}(120%)`, opacity: 0 };
          timing = { duration: 200, easing: 'cubic-bezier(0.2, 0, 0, 1)' };
        } else if (this.reducedMotion) {
          to = { transform: from.transform, opacity: 0 };
          timing = { duration: 150, easing: 'linear' };
        }
        this.animate([from, to], { ...timing, fill: 'forwards' }).finished.then(
          () => this.remove(),
          () => this.remove(),
        );
      }
    },
  );
}

// Where toasts show, rendered once on every page by the layout. It's a polite live region, so screen readers read each
// toast as it arrives. It keeps above any bar along the bottom of the screen that carries data-toast-avoid, such as the
// product page's buy bar on phones.
if (!customElements.get('ui-toaster')) {
  customElements.define(
    'ui-toaster',
    class UiToaster extends HTMLElement {
      /**
       * Shows a toast filled in from the template and returns it. Any toast showing goes as it arrives, in the same place,
       * so nothing jumps. `image` is a photo's URL and `link` is `{ label, href }`; each part left out is left out of
       * the toast.
       */
      show({ title, body, image, link }) {
        const toast = this.querySelector('template').content.querySelector('ui-toast').cloneNode(true);
        toast.querySelector('.ui-toast__title').textContent = title;
        const text = toast.querySelector('.ui-toast__body');
        if (body) text.textContent = body;
        else text.remove();
        const media = toast.querySelector('.ui-toast__media');
        if (image) media.querySelector('img').src = image;
        else media.replaceWith(media.querySelector('.ui-toast__badge'));
        const action = toast.querySelector('.ui-toast__action');
        if (link) {
          action.href = link.href;
          (action.querySelector('.ui-button__label') ?? action).textContent = link.label;
        } else action.remove();
        toast.returnFocus = document.activeElement;
        for (const showing of this.querySelectorAll('ui-toast')) showing.close();
        this.append(toast);
        this.keepClear();
        return toast;
      }

      // Each frame a toast shows, lifts the toasts over the bars in the bottom half of the screen. A hidden bar sits
      // below the screen's edge, so it lifts nothing.
      keepClear() {
        if (this.frame) return;
        const step = () => {
          if (!this.querySelector('ui-toast')) {
            this.frame = null;
            return;
          }
          let lift = 0;
          for (const bar of document.querySelectorAll('[data-toast-avoid]')) {
            const box = bar.getBoundingClientRect();
            if (box.height && box.top > window.innerHeight / 2) lift = Math.max(lift, window.innerHeight - box.top);
          }
          this.style.setProperty('--toast-lift', `${Math.round(lift)}px`);
          this.frame = requestAnimationFrame(step);
        };
        step();
      }
    },
  );
}
