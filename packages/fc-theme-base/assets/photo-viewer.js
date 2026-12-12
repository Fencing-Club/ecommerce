/**
 * `<photo-viewer>`: the photo viewer's dialog (`snippets/photo-viewer.liquid`). `show(index, opener)` opens it at a
 * photo, and the arrow keys move between photos, from a 3D model too. Close and Escape shut it, and focus goes back to
 * the opener. Videos pause when the photo changes or the viewer closes. `fill(photos)` swaps in other photos, each
 * with an optional caption under it, as Reviews does each time it opens the viewer. The arrows and thumbnails hide
 * with one photo. Photos the page passes in a `template[data-photo-viewer-later]` go in when the viewer first opens.
 */
const pauseMedia = (root) => {
  for (const video of root.querySelectorAll('video')) video.pause();
  for (const frame of root.querySelectorAll('iframe')) {
    // YouTube and Vimeo both listen for a pause message; other players ignore it.
    frame.contentWindow?.postMessage('{"event":"command","func":"pauseVideo","args":""}', '*');
    frame.contentWindow?.postMessage('{"method":"pause"}', '*');
  }
};

class PhotoViewer extends HTMLElement {
  connectedCallback() {
    this.dialog = this.querySelector('dialog');
    this.gallery = this.querySelector('photo-gallery');
    this.captions = [];
    this.addEventListener('click', this.onClick);
    // Capturing, so the arrow keys reach the viewer before a 3D model, which turns with them, takes them.
    this.addEventListener('keydown', this.onKeyDown, { capture: true });
    this.addEventListener('photo-gallery:change', this.onChange);
    this.dialog?.addEventListener('close', this.onClose);
    this.updateControls();
  }

  disconnectedCallback() {
    this.removeEventListener('click', this.onClick);
    this.removeEventListener('keydown', this.onKeyDown, { capture: true });
    this.removeEventListener('photo-gallery:change', this.onChange);
    this.dialog?.removeEventListener('close', this.onClose);
  }

  /** Opens the viewer at a photo; focus goes back to `opener` when it closes. */
  show(index, opener) {
    if (!this.dialog || this.dialog.open) return;
    this.renderLater();
    this.opener = opener;
    this.dialog.showModal();
    this.gallery?.show(index, 'instant');
    this.querySelector('[data-photo-viewer-close]')?.focus();
  }

  /**
   * Swaps in other photos.
   *
   * @param {{ src: string, thumb: string, alt: string, caption?: Node }[]} photos The full-size photo, its thumbnail,
   *   its alt text and what shows under it.
   */
  fill(photos) {
    const counter = this.querySelector('[data-photo-counter]');
    counter.dataset.countTemplate ??= counter.dataset.template;
    counter.dataset.template = counter.dataset.countTemplate.replace('[count]', String(photos.length));
    this.querySelector('[data-photo-track]').replaceChildren(
      ...photos.map(({ src, alt }) => {
        const slide = document.createElement('div');
        slide.className = 'photo-viewer__slide';
        const image = document.createElement('img');
        Object.assign(image, { src, alt });
        slide.append(image);
        return slide;
      }),
    );
    this.querySelector('[data-photo-thumbs]').replaceChildren(
      ...photos.map(({ thumb }, index) => {
        const button = document.createElement('button');
        Object.assign(button, { type: 'button', className: 'photo-viewer__thumb' });
        button.dataset.photoIndex = String(index);
        button.setAttribute('aria-label', this.dataset.thumbLabel.replace('[index]', String(index + 1)));
        const image = document.createElement('img');
        Object.assign(image, { src: thumb, alt: '', width: 52, height: 52 });
        button.append(image);
        return button;
      }),
    );
    this.captions = photos.map((photo) => photo.caption ?? null);
    // A new set of photos starts unmarked, so opening it marks the first one shown and draws its caption.
    if (this.gallery) delete this.gallery.dataset.currentPhoto;
    this.updateControls();
  }

  renderLater() {
    const templates = this.querySelectorAll('template[data-photo-viewer-later]');
    if (templates.length === 0) return;
    for (const template of templates) template.replaceWith(template.content);
    this.updateControls();
  }

  updateControls() {
    const single = (this.querySelector('[data-photo-track]')?.children.length ?? 0) < 2;
    for (const arrow of this.querySelectorAll('[data-photo-step]')) arrow.hidden = single;
    const thumbs = this.querySelector('[data-photo-thumbs]');
    if (thumbs) thumbs.hidden = single;
  }

  onClick = (event) => {
    if (event.target instanceof Element && event.target.closest('[data-photo-viewer-close]')) this.dialog?.close();
  };

  onKeyDown = (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    // Video controls and embedded players use the arrow keys themselves.
    if (!(event.target instanceof Element) || event.target.closest('video, iframe')) return;
    event.preventDefault();
    // Left and right move between photos from a model too, rather than turning it.
    if (event.target.closest('model-viewer')) event.stopPropagation();
    this.gallery?.step(event.key === 'ArrowRight' ? 1 : -1);
  };

  onChange = (event) => {
    pauseMedia(this);
    const caption = this.querySelector('[data-photo-caption]');
    const content = this.captions[event.detail.index];
    caption?.replaceChildren(...(content ? [content.cloneNode(true)] : []));
  };

  onClose = () => {
    pauseMedia(this);
    this.opener?.focus();
  };
}

if (!customElements.get('photo-viewer')) customElements.define('photo-viewer', PhotoViewer);
