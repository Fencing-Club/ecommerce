/**
 * 3D models on the product page, loaded only for a product with one (`snippets/product-gallery.liquid`). The photo
 * viewer shows each model in Shopify's model viewer, which `model_viewer_tag` writes and Shopify loads by itself; it
 * turns as it's dragged and zooms with the scroll wheel or a pinch. Shopify's model viewer UI is left out, since its
 * zoom and full screen buttons aren't in the design.
 *
 * - `<product-model>` holds a model in the viewer, rings it for keyboard focus and hides its hint after the first drag.
 * - `<product-ar>` holds View in your space under the gallery. It loads Shopify XR through `Shopify.loadFeatures`,
 *   which shows the button only on phones that can show the model in AR and opens the phone's AR viewer from it. The
 *   button opens the model the gallery shows, or the first one while it shows a photo.
 */
class ProductModel extends HTMLElement {
  connectedCallback() {
    this.addEventListener('pointermove', this.onPointerMove);
    this.addEventListener('focusin', this.onFocus);
    this.addEventListener('focusout', this.onFocus);
  }

  disconnectedCallback() {
    this.removeEventListener('pointermove', this.onPointerMove);
    this.removeEventListener('focusin', this.onFocus);
    this.removeEventListener('focusout', this.onFocus);
  }

  // The model takes focus inside its shadow root, where the tile's rounded corners clip its ring, so the tile draws the
  // ring for keyboard focus.
  onFocus = (event) => {
    const inner = this.querySelector('model-viewer')?.shadowRoot?.activeElement;
    this.toggleAttribute('data-focus-visible', event.type === 'focusin' && Boolean(inner?.matches(':focus-visible')));
  };

  // A move with a button or finger down is a drag.
  onPointerMove = (event) => {
    if (event.buttons === 0) return;
    const hint = this.querySelector('[data-model-hint]');
    if (hint) hint.hidden = true;
    this.removeEventListener('pointermove', this.onPointerMove);
  };
}

class ProductAr extends HTMLElement {
  connectedCallback() {
    this.gallery = this.closest('photo-gallery');
    this.gallery?.addEventListener('photo-gallery:change', this.onChange);
    window.Shopify?.loadFeatures?.([{ name: 'shopify-xr', version: '1.0', onLoad: this.setUp }]);
  }

  disconnectedCallback() {
    this.gallery?.removeEventListener('photo-gallery:change', this.onChange);
  }

  setUp = (errors) => {
    if (errors || !this.isConnected) return;
    if (!window.ShopifyXR) {
      document.addEventListener('shopify_xr_initialized', () => this.setUp(), { once: true });
      return;
    }
    const models = this.querySelector('script[data-product-models]');
    if (models) window.ShopifyXR.addModels(JSON.parse(models.textContent));
    window.ShopifyXR.setupXRElements();
  };

  onChange = (event) => {
    const button = this.querySelector('[data-shopify-xr]');
    if (!button) return;
    button.dataset.firstModel ??= button.dataset.shopifyModel3dId;
    const item = this.gallery?.querySelector('[data-photo-track]')?.children[event.detail.index];
    button.dataset.shopifyModel3dId = item?.dataset.modelId ?? button.dataset.firstModel;
  };
}

if (!customElements.get('product-model')) customElements.define('product-model', ProductModel);
if (!customElements.get('product-ar')) customElements.define('product-ar', ProductAr);
