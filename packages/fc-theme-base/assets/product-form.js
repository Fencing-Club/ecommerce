if (!customElements.get('product-form')) {
  customElements.define(
    'product-form',
    class ProductForm extends HTMLElement {
      constructor() {
        super();

        this.form = this.querySelector('form');
        this.variantIdInput.disabled = false;
        this.form.addEventListener('submit', this.onSubmitHandler.bind(this));
        this.cart = document.querySelector('cart-drawer');
        this.submitButton = this.querySelector('[type="submit"]');
        this.submitButtonText = this.submitButton.querySelector('span');
        // The theme settings pick what an add does: show a toast (confirmAdd), or open the cart drawer.
        this.opensCart = this.cart?.hasAttribute('data-open-on-add') ?? false;
        if (this.opensCart) this.submitButton.setAttribute('aria-haspopup', 'dialog');

        this.hideErrors = this.dataset.hideErrors === 'true';
      }

      onSubmitHandler(evt) {
        evt.preventDefault();
        // Complete the kit's button sends this form from outside it, so the pressed button shows the progress.
        const button = evt.submitter?.matches('[type="submit"]') ? evt.submitter : this.submitButton;
        if (button.getAttribute('aria-disabled') === 'true') return;

        this.handleErrorMessage();

        button.setAttribute('aria-disabled', true);
        button.classList.add('loading');
        button.querySelector('.loading__spinner')?.classList.remove('hidden');

        const config = fetchConfig('javascript');
        config.headers['X-Requested-With'] = 'XMLHttpRequest';
        delete config.headers['Content-Type'];

        const formData = new FormData(this.form);
        if (this.cart) {
          formData.append(
            'sections',
            this.cart.getSectionsToRender().map((section) => section.id)
          );
          formData.append('sections_url', window.location.pathname);
          if (this.opensCart) this.cart.setActiveElement(document.activeElement);
        }
        const variantId = formData.get('id');
        const quantity = parseInt(formData.get('quantity')) || 1;
        this.addExtras(formData, button);
        // How many units go in, counting every line, for the toast's title.
        const units = formData.has('items[][quantity]')
          ? formData.getAll('items[][quantity]').reduce((sum, value) => sum + Number(value), 0)
          : quantity;
        config.body = formData;
        const linesUpdateDeferred = this.createCartLinesUpdateEvent(variantId, quantity);

        const operation = () => fetch(`${routes.cart_add_url}`, config)
          .then((response) => response.json())
          .then(async (response) => {
            if (response.status) {
              publish(PUB_SUB_EVENTS.cartError, {
                source: 'product-form',
                productVariantId: variantId,
                errors: response.errors || response.description,
                message: response.message,
              });
              this.handleErrorMessage(response.description);
              this.dispatchCartErrorEvent(response.description || response.message, 'INVALID');
              linesUpdateDeferred?.reject(new Error(response.description || response.message));

              const soldOutMessage = this.submitButton.querySelector('.sold-out-message');
              if (!soldOutMessage) return;
              this.submitButton.setAttribute('aria-disabled', true);
              this.submitButtonText.classList.add('hidden');
              soldOutMessage.classList.remove('hidden');
              this.error = true;
              return;
            } else if (!this.cart) {
              this.resolveCartLinesUpdate(linesUpdateDeferred);
              window.location = window.routes.cart_url;
              return;
            }

            this.resolveCartLinesUpdate(linesUpdateDeferred);

            const startMarker = CartPerformance.createStartingMarker('add:wait-for-subscribers');
            if (!this.error)
              await publish(PUB_SUB_EVENTS.cartUpdate, {
                source: 'product-form',
                productVariantId: variantId,
                cartData: response,
              }).then(() => {
                CartPerformance.measureFromMarker('add:wait-for-subscribers', startMarker);
              });
            this.error = false;
            const quickAddModal = this.closest('quick-add-modal');
            if (quickAddModal) {
              document.body.addEventListener(
                'modalClosed',
                () => {
                  setTimeout(() => {
                    CartPerformance.measure("add:paint-updated-sections", () => {
                      this.cart.renderContents(response, { open: this.opensCart });
                    });
                    this.confirmAdd(response, units);
                  });
                },
                { once: true }
              );
              quickAddModal.hide(true);
            } else {
              CartPerformance.measure("add:paint-updated-sections", () => {
                this.cart.renderContents(response, { open: this.opensCart });
              });
              this.confirmAdd(response, units);
            }
          })
          .catch((e) => {
            console.error(e);
            this.handleErrorMessage(window.cartStrings.error);
            this.dispatchCartErrorEvent(e.message || 'Network error', 'SERVICE_UNAVAILABLE');
            linesUpdateDeferred?.reject(e);
          })
          .finally(() => {
            button.classList.remove('loading');
            if (!this.error) button.removeAttribute('aria-disabled');
            button.querySelector('.loading__spinner')?.classList.add('hidden');

            CartPerformance.measureFromEvent("add:user-action", evt);
          });
        const cartController = customElements.get('cart-items');
        if (cartController) return cartController.mutate(operation);
        return operation();
      }

      /**
       * Sends the buy box's extras with this product in one add. They're the form's fields marked `data-extra`, each
       * holding a variant's id: a ticked checkbox, or a field for each row of dropdowns. Kit pieces go only when
       * Complete the kit's button sent the form, and then they go alone, without this product.
       * Bundle and save's rows, there while Mix and match is on, take the place of this product's own line. Rows on the
       * same variant go as one line. This product's line properties, such as Pre-order, stay with its variant's line.
       */
      addExtras(formData, button) {
        const withKit = button.hasAttribute('data-with-kit');
        const withOwn = !withKit;
        const extras = [...this.form.elements].filter(
          (field) =>
            field.dataset.extra &&
            !field.disabled &&
            (field.type !== 'checkbox' || field.checked) &&
            (field.dataset.extra !== 'kit' || withKit)
        );
        if (extras.length === 0) return;
        const lines = new Map();
        const add = (id, quantity) => lines.set(id, (lines.get(id) ?? 0) + quantity);
        if (withOwn && !extras.some((extra) => extra.dataset.extra === 'bundle')) {
          add(String(formData.get('id')), Number.parseInt(formData.get('quantity'), 10) || 1);
        }
        for (const extra of extras) add(extra.value, 1);
        const own = String(formData.get('id'));
        const properties = [...formData.entries()].filter(([name]) => name.startsWith('properties['));
        formData.delete('id');
        formData.delete('quantity');
        for (const [name] of properties) formData.delete(name);
        for (const [id, quantity] of lines) {
          formData.append('items[][id]', id);
          formData.append('items[][quantity]', String(quantity));
          if (id !== own) continue;
          for (const [name, value] of properties) formData.append(`items[][properties]${name.slice('properties'.length)}`, value);
        }
      }

      // Unless the theme settings open the cart after an add, it stays closed. A toast shows the photo and name of what
      // went in, with the number of units in its title when there's more than one, and its View cart button opens the
      // cart; closing the cart then returns focus to the button that added.
      confirmAdd(response, units = 1) {
        if (this.opensCart) return;
        const items = response.items ?? [response];
        const [item] = items;
        const toaster = document.querySelector('ui-toaster');
        if (!item || !toaster) return;
        const strings = window.cartStrings;
        const more = items.length - 1;
        const photo = item.featured_image?.url ?? item.image;
        let image = null;
        if (photo) {
          image = new URL(photo, window.location.href);
          image.searchParams.set('width', '88');
        }
        const toast = toaster.show({
          title: units > 1 ? strings.addedCount.replace('[quantity]', units) : strings.added,
          body: more
            ? (more === 1 ? strings.addedMoreOne : strings.addedMoreOther)
                .replace('[title]', item.product_title)
                .replace('[count]', more)
            : item.product_title,
          image: image?.href,
          link: { label: strings.viewCart, href: window.routes.cart_url },
        });
        toast.querySelector('.ui-toast__action').addEventListener('click', (event) => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          const returnTo = toast.returnFocus;
          toast.close();
          this.cart.open(returnTo?.isConnected ? returnTo : document.querySelector('#cart-icon-bubble'));
        });
      }

      handleErrorMessage(errorMessage = false) {
        if (this.hideErrors) return;

        this.errorMessageWrapper =
          this.errorMessageWrapper || this.querySelector('.product-form__error-message-wrapper');
        if (!this.errorMessageWrapper) return;
        this.errorMessage = this.errorMessage || this.errorMessageWrapper.querySelector('.product-form__error-message');

        this.errorMessageWrapper.toggleAttribute('hidden', !errorMessage);

        if (errorMessage) {
          this.errorMessage.textContent = errorMessage;
        }
      }

      toggleSubmitButton(disable = true, text) {
        if (disable) {
          this.submitButton.setAttribute('disabled', 'disabled');
          if (text) this.submitButtonText.textContent = text;
        } else {
          this.submitButton.removeAttribute('disabled');
          this.submitButtonText.textContent = window.variantStrings.addToCart;
        }
      }

      createCartLinesUpdateEvent(variantId, quantity) {
        const { CartLinesUpdateEvent } = window.StandardEvents || {};
        if (!CartLinesUpdateEvent) return null;

        const deferred = CartLinesUpdateEvent.createPromise();
        this.dispatchEvent(
          new CartLinesUpdateEvent({
            action: 'add',
            context: 'product',
            lines: [{ merchandiseId: variantId, quantity }],
            promise: deferred.promise,
          })
        );
        return deferred;
      }

      resolveCartLinesUpdate(deferred) {
        if (!deferred) return;
        const { CartLinesUpdateEvent } = window.StandardEvents || {};
        if (!CartLinesUpdateEvent) return;

        const pendingCartDataPromise = typeof CartItems !== 'undefined'
          ? CartItems.fetchCartData()
          : fetch(`${routes.cart_url}.json`).then((response) => response.json());

        pendingCartDataPromise
          .then((cart) => {
            if (!cart?.currency) return deferred.reject(new Error('Missing currency in cart response'));
            deferred.resolve({ cart: CartLinesUpdateEvent.createCartFromAjaxResponse(cart) });
          })
          .catch((e) => deferred.reject(e));
      }

      dispatchCartErrorEvent(message, code) {
        const { CartErrorEvent } = window.StandardEvents || {};
        if (!CartErrorEvent) return;
        this.dispatchEvent(new CartErrorEvent({ error: message, code }));
      }

      get variantIdInput() {
        return this.form.querySelector('[name=id]');
      }
    }
  );
}
