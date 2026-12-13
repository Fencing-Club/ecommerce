import { expect, waitFor, within } from 'storybook/test';
import { articles, detailsJacket, detailsParts, reviewData } from '../../fixtures.js';
import { loadModule, loadScript, loadStylesheet, section } from '../../liquid.js';
import { templateSection } from '../../templates.js';

const jacket = detailsJacket;
const allParts = detailsParts;

// Without the reviews app, a product with no reviews has no Reviews part.
const withoutReviewsApp = allParts.map((part) => (part.type === '_product-reviews' ? { ...part, blocks: [] } : part));
const render = (product, blocks = allParts) =>
  section('product-details', { blocks, variables: { product, pages: { contact: { url: '/pages/contact' } } } })({});
const nav = (canvas) => within(canvas.getByRole('navigation', { name: 'On this page' }));
const part = (canvas, heading) => within(canvas.getByRole('heading', { level: 2, name: heading }).closest('section'));

/**
 * `sections/product-details.liquid`: the product page's Overview, Specifications, Care, Reviews, Questions, Related
 * guides and Disclosures, under links to each but Related guides and Disclosures. Each part shows only when the product has its data, so a product with less
 * data gets a shorter page. From 750px, where these stories run, they all show, one under another. On phones the
 * parts but Overview are rows that open in a sheet, as Phone shows.
 */
export default {
  title: 'Sections/Product/Product details',
  parameters: { layout: 'fullscreen' },
  loaders: [
    loadStylesheet('section-product-details.css'),
    loadStylesheet('section-faq.css'),
    loadStylesheet('component-protection-levels.css'),
    loadModule('product-details.js'),
    loadScript('ui-select.js'),
    loadScript('product-reviews.js'),
    loadStylesheet('component-photo-viewer.css'),
    loadModule('photo-gallery.js'),
    loadModule('photo-viewer.js'),
  ],
  render: () => render(jacket),
};

export const EveryPart = {
  play: async ({ canvas, userEvent }) => {
    const links = nav(canvas).getAllByRole('link');
    await expect(links.map((link) => link.textContent)).toEqual(['Overview', 'Specifications', 'Care', 'Reviews (126)', 'Questions']);
    await expect(nav(canvas).getByRole('link', { name: 'Care' })).toHaveAttribute('href', '#product-care');

    await expect(canvas.getByRole('heading', { level: 2, name: 'Overview' })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 3, name: 'Back zip' })).toBeVisible();

    // Specifications: a table of the safety and weapon rows, then the category fields, then the rest.
    const specs = part(canvas, 'Specifications');
    await expect(specs.getAllByRole('rowheader').map((label) => label.textContent)).toEqual(['Protection', 'FIE approved', 'Weapon', 'Material', 'Weight', 'Closure']);
    const [protection, ...values] = specs.getAllByRole('cell');
    await expect(protection).toHaveTextContent(/^\s*350N/);
    await expect(values.map((value) => value.textContent.trim())).toEqual(['No', 'Foil, Epee, Saber', 'Polyester, Elastane', '600g in size 44', 'Back zip with collar strap']);

    const care = part(canvas, 'Care');
    await expect(care.getByText('Machine wash cold')).toBeVisible();
    await expect(care.getByText('No dry cleaning')).toBeVisible();
    // Reviews: the theme draws them from Judge.me's data. The app's block stays on the page, hidden, for its form.
    const reviews = part(canvas, 'Reviews');
    await expect(reviews.getByRole('img', { name: 'Rated 4.8 out of 5' })).toBeVisible();
    await expect(reviews.getAllByRole('article')).toHaveLength(3);
    // Daniel's review shows three of its five photos and the options bought; Priya's has no photos and isn't verified;
    // Tom's has the store's reply.
    const [daniel, priya, tom] = reviews.getAllByRole('article');
    await expect(within(daniel).getAllByRole('img', { name: 'Photo from Daniel K.' })).toHaveLength(3);
    await expect(within(daniel).getByRole('button', { name: '+2 more photos from Daniel K.' })).toBeVisible();
    await expect(within(daniel).getAllByRole('definition').map((value) => value.textContent)).toEqual(['M', 'Right']);
    await expect(within(priya).queryAllByRole('img', { name: /Priya S\./ })).toHaveLength(0);
    await expect(within(priya).getByText('Verified purchase')).not.toBeVisible();
    await expect(within(tom).getByText('Reply from Fencing Club')).toBeVisible();
    await expect(reviews.getByRole('button', { name: 'With photos (3)' })).toBeVisible();
    await expect(reviews.getByRole('button', { name: 'Show all 126 reviews' })).toBeVisible();
    // Judge.me's own block waits in its template until the shopper reaches for Write a review.
    await expect(canvas.queryByText('Reviews from the reviews app')).toBeNull();
    const questions = part(canvas, 'Questions');
    await expect(questions.getByText('Can’t find your answer?')).toBeVisible();
    await expect(questions.getByRole('link', { name: 'Ask a question' })).toHaveAttribute('href', '/pages/contact');

    // Every question shows.
    await expect(canvas.getByText('When will my order ship?')).toBeVisible();
    await expect(canvas.getByText('Does it come in kids sizes?')).toBeVisible();

    // Related guides: a row for each linked article, left out of the links.
    const guides = part(canvas, 'Related guides');
    await expect(guides.getByRole('link', { name: /^Choosing your first fencing kit/ })).toHaveAttribute('href', articles[0].url);
    await expect(guides.getByRole('link', { name: /^Taking care of your equipment/ })).toHaveAttribute('href', articles[1].url);
    await expect(guides.getAllByText('Aug 2026')).toHaveLength(2);
  },
};

/** What the ratings mean, beside Protection, opens what each protection rating means. */
export const ProtectionRatings = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(part(canvas, 'Specifications').getByRole('button', { name: 'What the ratings mean' }));
    const ratings = within(canvas.getByRole('dialog', { name: 'Protection ratings' }));
    await expect(ratings.getByText('Club training and most domestic events.')).toBeVisible();
    await userEvent.click(ratings.getByRole('button', { name: 'Close' }));
    await expect(canvas.queryByRole('dialog', { name: 'Protection ratings' })).toBeNull();
  },
};

/** Features show photos only when every one has a photo. With one missing, they all show as text. */
export const FeaturesWithoutPhotos = {
  render: () => {
    const [first, ...rest] = jacket.metafields.custom.features.value;
    const features = { value: [{ ...first, image: { value: null } }, ...rest] };
    return render({ ...jacket, metafields: { ...jacket.metafields, custom: { ...jacket.metafields.custom, features } } });
  },
  play: async ({ canvas }) => {
    const overview = part(canvas, 'Overview');
    const features = within(overview.getByRole('heading', { level: 3, name: 'Back zip' }).closest('ul'));
    await expect(features.getAllByRole('heading', { level: 3 })).toHaveLength(4);
    await expect(features.queryAllByRole('presentation')).toHaveLength(0);
    await expect(features.getByText('A smooth front with nothing to catch a blade.')).toBeVisible();
  },
};

/**
 * On phones Overview shows, and the other parts are rows that open their content in a sheet under the part's heading.
 * The content goes back when the sheet closes, keeping what was picked, such as a Reviews filter.
 */
export const Phone = {
  globals: { viewport: { value: 'mobile2' } },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Overview' })).toBeVisible();
    await expect(canvas.getByText('Back zip')).toBeVisible();
    const rows = ['Specifications', 'Care', /^Reviews/, 'Questions', 'Related guides'].map((name) => canvas.getByRole('button', { name }));
    for (const row of rows) await expect(row).toBeVisible();
    await expect(rows[2]).toHaveAccessibleName('Reviews Rated 4.8 out of 5 126 reviews');
    await expect(canvas.queryByRole('heading', { name: 'Specifications' })).toBeNull();

    await userEvent.click(rows[0]);
    const sheet = within(canvas.getByRole('dialog', { name: 'Specifications' }));
    await expect(sheet.getAllByRole('rowheader')[0]).toHaveTextContent('Protection');
    await expect(sheet.getByText('Back zip with collar strap')).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Close' })).toHaveFocus();
    await userEvent.click(sheet.getByRole('button', { name: 'Close' }));
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await expect(rows[0]).toHaveFocus();

    const api = stubReviewApi([reviewData.reviews[2]]);
    try {
      await userEvent.click(rows[2]);
      let reviews = within(canvas.getByRole('dialog', { name: 'Reviews' }));
      await userEvent.click(reviews.getByRole('button', { name: '4 stars' }));
      await waitFor(() => expect(reviews.getAllByRole('article')).toHaveLength(1));
      await userEvent.click(reviews.getByRole('button', { name: 'Close' }));
      await expect(canvas.queryByRole('dialog')).toBeNull();
      await userEvent.click(rows[2]);
      reviews = within(canvas.getByRole('dialog', { name: 'Reviews' }));
      await expect(reviews.getByRole('button', { name: '4 stars' })).toHaveAttribute('aria-pressed', 'true');
      await expect(reviews.getAllByRole('article')).toHaveLength(1);

      // Tapping the row again straight after closing, before the sheet's close event comes, opens it again.
      reviews.getByRole('button', { name: 'Close' }).click();
      rows[2].click();
      reviews = within(canvas.getByRole('dialog', { name: 'Reviews' }));
      await expect(reviews.getAllByRole('article')).toHaveLength(1);
    } finally {
      api.restore();
    }
  },
};

// A product with no reviews yet asks for the first one.
const noReviews = { ...jacket, metafields: { ...jacket.metafields, reviews: { rating_count: { value: 0 } }, judgeme: {} } };

export const NoReviewsYet = {
  render: () => render(noReviews),
  play: async ({ canvas }) => {
    await expect(nav(canvas).getByRole('link', { name: 'Reviews' })).toHaveAttribute('href', '#product-reviews');
    const reviews = part(canvas, 'Reviews');
    await expect(reviews.getByText('No reviews yet. Tell other athletes how it fits and holds up.')).toBeVisible();
    await expect(reviews.getByRole('button', { name: 'Write a review' })).toBeVisible();
    await expect(reviews.queryByRole('article')).toBeNull();
  },
};

/** Without the reviews app there's no way to write one, so a product with no reviews has no Reviews part. */
export const NoReviewsApp = {
  render: () => render(noReviews, withoutReviewsApp),
  play: async ({ canvas }) => {
    await expect(nav(canvas).queryByRole('link', { name: /Reviews/ })).toBeNull();
    await expect(canvas.queryByRole('heading', { name: 'Reviews' })).toBeNull();
  },
};

/** With only a review or two there's nothing to filter or sort, so the star bars, chips and sort drop out. */
export const FewReviews = {
  render: () => {
    const reviews = reviewData.reviews.slice(0, 2);
    const data = { ...reviewData, number_of_reviews: 2, average_rating: '5.00', pagination: { total_pages: 1, current_page: 1, per_page: 5 }, reviews };
    return render({ ...jacket, metafields: { ...jacket.metafields, reviews: { rating_count: { value: 2 } }, judgeme: { review_widget_data: { value: data } } } });
  },
  play: async ({ canvas }) => {
    const reviews = part(canvas, 'Reviews');
    await expect(reviews.getAllByRole('article')).toHaveLength(2);
    // The phone row's button holds the count as hidden text too.
    await expect(reviews.getByText('2 reviews', { ignore: 'button *, script, style' })).toBeVisible();
    await expect(reviews.queryByRole('button', { name: 'All' })).toBeNull();
    await expect(reviews.queryByText(/^\d stars?: \d+$/)).toBeNull();
    await expect(reviews.getByRole('button', { name: 'Write a review' })).toBeVisible();
  },
};

/** Text past four lines is cut off; Read more shows the rest and moves focus to it. */
export const ReviewsReadMore = {
  render: () => {
    const body = Array.from(
      { length: 8 },
      () => 'I fence three nights a week and compete most weekends, so a jacket has to hold up to a lot of washing and lunging.',
    ).join(' ');
    const [first, ...rest] = reviewData.reviews;
    const data = { ...reviewData, reviews: [{ ...first, body }, ...rest] };
    return render({ ...jacket, metafields: { ...jacket.metafields, judgeme: { review_widget_data: { value: data } } } });
  },
  play: async ({ canvas, userEvent }) => {
    const [long, short] = canvas.getAllByRole('article');
    const more = await within(long).findByRole('button', { name: 'Read more' });
    await expect(within(short).queryByRole('button', { name: 'Read more' })).toBeNull();
    await userEvent.click(more);
    await expect(within(long).queryByRole('button', { name: 'Read more' })).toBeNull();
    await expect(within(long).getByText(/^I fence three nights a week/)).toHaveFocus();
  },
};

/** A review's photo opens the photo viewer at that photo, with the review under it. */
export const ReviewPhotos = {
  play: async ({ canvas, userEvent }) => {
    const [daniel] = canvas.getAllByRole('article');
    const second = within(daniel).getAllByRole('button', { name: 'Photo from Daniel K.' })[1];
    await userEvent.click(second);
    const viewer = within(canvas.getByRole('dialog', { name: 'Review photos' }));
    await waitFor(() => expect(viewer.getByText('2 of 5')).toBeVisible());
    await expect(viewer.getByText('Daniel K.')).toBeVisible();
    await expect(viewer.getByText('Verified purchase')).toBeVisible();
    await expect(viewer.getByText("Finally a jacket that doesn't fight me")).toBeVisible();
    await expect(viewer.getAllByRole('button', { name: /^Show photo/ })).toHaveLength(5);
    await userEvent.click(viewer.getByRole('button', { name: 'Close photos' }));
    await expect(second).toHaveFocus();

  },
};

const labelValues = (...labels) => ({ value: labels.map((label) => ({ label })) });
const specRows = (canvas) => {
  const specs = part(canvas, 'Specifications');
  const labels = specs.getAllByRole('rowheader').map((label) => label.textContent);
  return Object.fromEntries(specs.getAllByRole('cell').map((cell, index) => [labels[index], cell.textContent.trim()]));
};

/**
 * Weight is the chosen variant's, naming its size. Picking another variant in the buy box shows its weight, and a
 * variant with no weight hides the row. A variant from another product, such as a quick view's, changes nothing.
 */
export const WeightFollowsTheVariant = {
  play: async ({ canvas }) => {
    const pick = (id) => document.dispatchEvent(new CustomEvent('product-options:variant', { detail: { variant: { id } } }));
    await expect(specRows(canvas).Weight).toBe('600g in size 44');
    pick(703);
    await waitFor(() => expect(specRows(canvas).Weight).toBe('650g in size 48'));
    pick(704);
    await waitFor(() => expect(specRows(canvas)).not.toHaveProperty('Weight'));
    pick(999);
    await expect(specRows(canvas)).not.toHaveProperty('Weight');
    pick(702);
    await waitFor(() => expect(specRows(canvas).Weight).toBe('625g in size 46'));
  },
};

/**
 * A blade: an option with only one value shows as a row, and a spec named like one of the options has no row, since
 * the option shows it. Blade size comes from the option, and Wiring is its picker.
 */
export const WeaponSpecs = {
  render: () =>
    render(
      {
        title: 'BF Epee Blade (FIE Maraging)',
        description: '',
        media: [],
        options: ['Blade size', 'Wiring'],
        options_with_values: [
          { name: 'Blade size', values: [{ name: '#5' }] },
          { name: 'Wiring', values: [{ name: 'Pre-wired' }, { name: 'Unwired' }] },
        ],
        variants: [{ id: 801, weight: 95 }],
        selected_or_first_available_variant: { id: 801, weight: 95 },
        metafields: {
          custom: {
            fie_status: { value: 'FIE' },
            weapon: { value: ['Epee'] },
            material: { value: 'Maraging steel' },
            specs: { value: [{ label: { value: 'Wiring' }, value: { value: 'Pre-wired' } }] },
          },
          shopify: { 'blade-size-number': labelValues('5') },
        },
      },
      withoutReviewsApp,
    ),
  play: async ({ canvas }) => {
    await expect(part(canvas, 'Specifications').getAllByRole('rowheader').map((label) => label.textContent)).toEqual(['FIE approved', 'Weapon', 'Blade size', 'Material', 'Weight']);
    await expect(specRows(canvas)).toEqual({ 'FIE approved': 'Yes', Weapon: 'Epee', 'Blade size': '#5', Material: 'Maraging steel', Weight: '95g' });
  },
};

/** A weapon part: a set Insulated of false reads No, a pack shows its count, and the product's own specs come last. */
export const PartSpecs = {
  render: () =>
    render(
      {
        title: 'Epee point screws (10 pack)',
        description: '',
        media: [],
        metafields: {
          custom: {
            weapon: { value: ['Epee'] },
            material: { value: 'Steel' },
            insulated: { value: false },
            thread: { value: 'M2' },
            pack_quantity: { value: 10 },
            specs: { value: [{ label: { value: 'Finish' }, value: { value: 'Black oxide' } }] },
          },
        },
      },
      withoutReviewsApp,
    ),
  play: async ({ canvas }) => {
    await expect(part(canvas, 'Specifications').getAllByRole('rowheader').map((label) => label.textContent)).toEqual(['Weapon', 'Material', 'Insulated', 'Thread', 'Pack of', 'Finish']);
    await expect(specRows(canvas)).toMatchObject({ Insulated: 'No', 'Pack of': '10', Finish: 'Black oxide' });
  },
};

/** A reel cable: a length reads in its unit. */
export const CordSpecs = {
  render: () =>
    render(
      {
        title: 'Reel cable (16m)',
        description: '',
        media: [],
        metafields: {
          custom: {
            weapon: { value: ['Foil', 'Epee', 'Saber'] },
            connector: { value: '3-prong' },
            length: { value: { value: 16, unit: 'm' } },
          },
        },
      },
      withoutReviewsApp,
    ),
  play: async ({ canvas }) => {
    await expect(specRows(canvas)).toEqual({ Weapon: 'Foil, Epee, Saber', Connector: '3-prong', Length: '16m' });
  },
};

export const DescriptionOnly = {
  render: () => render({ title: 'Blade tape', description: '<p>Cloth tape for the last 6 inches of a blade.</p>', media: [], metafields: {} }, withoutReviewsApp),
  play: async ({ canvas }) => {
    await expect(nav(canvas).getAllByRole('link').map((link) => link.textContent)).toEqual(['Overview']);
    await expect(canvas.getByText('Cloth tape for the last 6 inches of a blade.')).toBeVisible();
    await expect(canvas.queryByRole('heading', { name: 'Specifications' })).toBeNull();
  },
};

export const NoDetails = {
  render: () => render({ title: 'Gift card', description: '', media: [], metafields: {} }, withoutReviewsApp),
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('product-details')).toBeNull();
  },
};

// The theme editor's preview, where `request.design_mode` is true.
const renderInEditor = (product) =>
  section('product-details', {
    blocks: withoutReviewsApp,
    variables: { product, pages: { contact: { url: '/pages/contact' } } },
    globals: { request: { page_type: 'product', design_mode: true } },
  })({});
const placeholders = {
  Specifications: 'This product has no specs, such as Safety Level, Weapon or Specs. Add them in admin.',
  Care: 'This product has no Care symbols or Care note. Add them in admin.',
  Reviews: 'This product has no reviews yet. Add your reviews app’s block here so shoppers can write one.',
  Questions: 'This product has no Questions. Add them in admin.',
  'Related guides': 'This product has no Journal articles. Add them in admin.',
  Disclosures: 'This product has no disclosures set to show on the product page. Add them in admin.',
};

/**
 * In the theme editor, a part the product has nothing for shows its heading over a note on what's missing, so the
 * merchant can see and select every part. Shoppers never get these, and the links leave them out.
 */
export const PlaceholdersInTheThemeEditor = {
  render: () => renderInEditor({ title: 'Blade tape', description: '<p>Cloth tape for the last 6 inches of a blade.</p>', media: [], metafields: {} }),
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Cloth tape for the last 6 inches of a blade.')).toBeVisible();
    for (const [heading, text] of Object.entries(placeholders)) {
      await expect(part(canvas, heading).getByText('Shoppers don’t see this part')).toBeVisible();
      await expect(part(canvas, heading).getByText(text)).toBeVisible();
    }
    await expect(nav(canvas).getAllByRole('link').map((link) => link.textContent)).toEqual(['Overview']);
  },
};

/** A product with nothing to show still has the section in the editor, with every part as a placeholder. */
export const NoDetailsInTheThemeEditor = {
  render: () => renderInEditor({ title: 'Gift card', description: '', media: [], metafields: {} }),
  play: async ({ canvas }) => {
    await expect(part(canvas, 'Overview').getByText('This product has no description or Features. Add them in admin.')).toBeVisible();
    await expect(canvas.getAllByText('Shoppers don’t see this part')).toHaveLength(7);
  },
};

// A product's disclosures, as its shopify.disclosure field gives them: each a title, a rich text warning and the
// surfaces it shows on.
const disclosure = (title, warning, surfaces = ['product_page']) => ({
  title: { value: title },
  symbol: { value: null },
  content: { value: `<p>${warning}</p>` },
  display_preferences: { value: { surfaces } },
});
const withDisclosures = (...disclosures) => ({
  ...jacket,
  metafields: { ...jacket.metafields, shopify: { ...jacket.metafields.shopify, disclosure: { value: disclosures } } },
});

const twoDisclosures = withDisclosures(
  disclosure('California Proposition 65', 'This product can expose you to chemicals known to the State of California to cause cancer.'),
  disclosure('Not protective equipment for other sports', 'Use this protector for fencing only, under a jacket rated for your level.'),
);

// The disclosures' accordion (a native details, whose role is group) and what it shows: the second name is in the
// summary, then again over its warning.
const disclosuresIn = (canvas) => {
  const disclosures = part(canvas, 'Disclosures');
  const [secondInSummary, secondInContent] = disclosures.getAllByText('Not protective equipment for other sports');
  return {
    accordion: disclosures.getByRole('group'),
    first: disclosures.getByText('California Proposition 65'),
    secondInSummary,
    secondInContent,
    warnings: [disclosures.getByText(/chemicals known to the State of California/), disclosures.getByText(/Use this protector for fencing only/)],
  };
};
const expectClosed = async ({ accordion, first, secondInSummary, secondInContent, warnings }) => {
  await expect(accordion).not.toHaveAttribute('open');
  await expect(first).toBeVisible();
  await expect(secondInSummary).toBeVisible();
  await expect(secondInContent).not.toBeVisible();
  for (const warning of warnings) await expect(warning).not.toBeVisible();
};
const expectOpen = async ({ accordion, first, secondInSummary, secondInContent, warnings }) => {
  await expect(accordion).toHaveAttribute('open');
  await expect(first).toBeVisible();
  await expect(secondInSummary).not.toBeVisible();
  await expect(secondInContent).toBeVisible();
  for (const warning of warnings) await expect(warning).toBeVisible();
};

/**
 * Disclosures: the product's required safety and regulatory warnings in one accordion. Closed, its summary names each;
 * open, it keeps the first name over that one's warning, and the next follows under its own name. The links leave it
 * out.
 */
export const Disclosures = {
  render: () => render(twoDisclosures),
  play: async ({ canvas, userEvent }) => {
    const disclosures = disclosuresIn(canvas);
    await expectClosed(disclosures);
    await userEvent.click(disclosures.first);
    await expectOpen(disclosures);
    await userEvent.click(disclosures.first);
    await waitFor(() => expectClosed(disclosures));
    await expect(nav(canvas).queryByRole('link', { name: 'Disclosures' })).toBeNull();
  },
};

/** With Open by default, the disclosures start open, and the summary closes them. */
export const DisclosuresOpenByDefault = {
  render: () =>
    render(
      twoDisclosures,
      allParts.map((block) => (block.type === '_product-disclosures' ? { ...block, settings: { open_by_default: true } } : block)),
    ),
  play: async ({ canvas, userEvent }) => {
    const disclosures = disclosuresIn(canvas);
    await expectOpen(disclosures);
    await userEvent.click(disclosures.first);
    await waitFor(() => expectClosed(disclosures));
  },
};

/** A disclosure meant for another surface, such as checkout, stays off the product page. */
export const DisclosureForCheckoutOnly = {
  render: () => render(withDisclosures(disclosure('Shipping restriction', 'Ships to US addresses only.', ['checkout']))),
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('heading', { name: 'Disclosures' })).toBeNull();
    await expect(canvas.queryByText('Ships to US addresses only.')).toBeNull();
  },
};

// A custom part the merchant adds, with text, and one left empty.
const returnsPart = {
  id: 'returns',
  type: '_product-custom',
  settings: { heading: 'Returns', text: '<p>Returns are free within 30 days in the US.</p><p>Send gear back unworn, in its packaging.</p>' },
};
const emptyPart = { id: 'sizing', type: '_product-custom', settings: { heading: 'Sizing notes', text: '' } };

/**
 * A custom part shows its heading and text as the other parts do, with its own link. One without text is left out,
 * so a part connected to a product metafield shows only on products that fill it in.
 */
export const CustomPart = {
  render: () => render(jacket, [...allParts, returnsPart, emptyPart]),
  play: async ({ canvas }) => {
    await expect(nav(canvas).getByRole('link', { name: 'Returns' })).toHaveAttribute('href', '#product-custom-returns');
    await expect(part(canvas, 'Returns').getByText('Send gear back unworn, in its packaging.')).toBeVisible();
    await expect(canvas.queryByRole('heading', { name: 'Sizing notes' })).toBeNull();
  },
};

/** Each part's Heading setting renames it, in its heading and in the links; Reviews keeps its count. */
export const CustomHeadings = {
  render: () =>
    render(
      jacket,
      allParts.map((part) => {
        if (part.id === 'specs') return { ...part, settings: { heading: 'Specs' } };
        if (part.id === 'reviews') return { ...part, settings: { heading: 'Ratings' } };
        return part;
      }),
    ),
  play: async ({ canvas }) => {
    await expect(nav(canvas).getAllByRole('link').map((link) => link.textContent)).toEqual(['Overview', 'Specs', 'Care', 'Ratings (126)', 'Questions']);
    await expect(canvas.getByRole('heading', { level: 2, name: 'Specs' })).toBeVisible();
  },
};

/** In the theme editor, a custom part without text shows its heading over a note on how to fill it in. */
export const EmptyCustomPartInTheThemeEditor = {
  render: () =>
    section('product-details', {
      blocks: [...withoutReviewsApp, emptyPart],
      variables: { product: jacket, pages: { contact: { url: '/pages/contact' } } },
      globals: { request: { page_type: 'product', design_mode: true } },
    })({}),
  play: async ({ canvas }) => {
    const sizing = part(canvas, 'Sizing notes');
    await expect(sizing.getByText('Shoppers don’t see this part')).toBeVisible();
    await expect(sizing.getByText('This part has no text. Add it in the part’s settings, or connect a product metafield.')).toBeVisible();
    await expect(nav(canvas).queryByRole('link', { name: 'Sizing notes' })).toBeNull();
  },
};

/** Judge.me's review API, stubbed for a story: it answers review lists with `reviews` and records what it's sent. */
const stubReviewApi = (reviews) => {
  const sent = [];
  const original = window.fetch;
  // The API sends the text only as HTML, in body_html; the product's data has plain text in body too.
  const fromApi = reviews.map(({ body, ...review }) => review);
  window.fetch = async (url, options = {}) => {
    sent.push({ url: String(url), method: options.method ?? 'GET' });
    return new Response(JSON.stringify({ reviews: fromApi, pagination: { total_pages: 1 } }), { headers: { 'Content-Type': 'application/json' } });
  };
  return { sent, restore: () => (window.fetch = original) };
};

/**
 * Judge.me's app embed, stubbed for a story: its `jdgm` global, and a loader that draws the widget's own Write a review
 * button and announces its form is set up, as Judge.me's widget does, and counts the button's clicks. The reviews
 * script runs the loader from `CDN_BASE_URL`, so the stub's loader is a data URL, with `//` turning the loader's file
 * name into a comment.
 */
const stubJudgeme = () => {
  const original = window.jdgm;
  const loader = `
    window.jdgm.opened = 0;
    const button = document.createElement('button');
    button.className = 'jm-action-buttons__button';
    button.addEventListener('click', () => (window.jdgm.opened += 1));
    document.querySelector('.product-reviews__app').append(button);
    document.dispatchEvent(new CustomEvent('jdgm.doneSetupReviewForm'));
  `;
  window.jdgm = { CDN_BASE_URL: `data:text/javascript,${encodeURIComponent(loader)}//`, _loaderExecuted: true };
  return { opened: () => window.jdgm.opened ?? 0, restore: () => (window.jdgm = original) };
};

/** Judge.me's widget goes on the page only when the shopper reaches for Write a review, which opens its form. */
export const ReviewsWriteAReview = {
  play: async ({ canvas, userEvent }) => {
    const judgeme = stubJudgeme();
    try {
      const reviews = part(canvas, 'Reviews');
      await expect(reviews.queryByText('Reviews from the reviews app')).toBeNull();
      const write = reviews.getByRole('button', { name: 'Write a review' });
      await userEvent.click(write);
      await waitFor(() => expect(judgeme.opened()).toBe(1));
      await expect(reviews.getByText('Reviews from the reviews app')).toBeInTheDocument();
      await expect(write).not.toHaveAttribute('aria-busy');

      // The widget loads once; Write a review opens its form again at once.
      await userEvent.click(write);
      await waitFor(() => expect(judgeme.opened()).toBe(2));
      await expect(reviews.getAllByText('Reviews from the reviews app')).toHaveLength(1);
    } finally {
      judgeme.restore();
    }
  },
};

/** A filter chip loads the matching reviews from Judge.me in place of the list. */
export const ReviewsFilter = {
  play: async ({ canvas, userEvent }) => {
    const api = stubReviewApi([reviewData.reviews[2]]);
    try {
      const reviews = part(canvas, 'Reviews');
      await userEvent.click(reviews.getByRole('button', { name: '4 stars' }));
      await waitFor(() => expect(reviews.getAllByRole('article')).toHaveLength(1));
      await expect(reviews.getByRole('button', { name: '4 stars' })).toHaveAttribute('aria-pressed', 'true');
      await expect(reviews.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'false');
      await expect(reviews.getByRole('heading', { level: 3, name: 'Sleeves run a little long' })).toBeVisible();
      await expect(reviews.getByText(/^Comfortable and well made\./)).toBeVisible();
      await expect(api.sent[0].url).toContain('filter_rating=4');
      await expect(reviews.getByRole('button', { name: 'Show all 15 reviews' })).toBeVisible();
    } finally {
      api.restore();
    }
  },
};

/** Helpful counts a vote once, and the button stays pressed. */
export const ReviewsHelpful = {
  play: async ({ canvas, userEvent }) => {
    localStorage.removeItem('judgeme_voted_reviews');
    const api = stubReviewApi([]);
    try {
      const helpful = canvas.getByRole('button', { name: 'Helpful (24)' });
      await userEvent.click(helpful);
      await expect(helpful).toHaveAccessibleName('Helpful (25)');
      await expect(helpful).toHaveAttribute('aria-pressed', 'true');
      await expect(helpful).toBeDisabled();
      await expect(api.sent).toEqual([expect.objectContaining({ method: 'POST', url: expect.stringContaining('/thumbs') })]);
    } finally {
      api.restore();
      localStorage.removeItem('judgeme_voted_reviews');
    }
  },
};

/**
 * As `templates/product.json` sets it up: every part in its order. The Judge.me block the template puts in Reviews
 * renders from the app on the store, so it's left out here and the part shows the theme's own reviews.
 */
export const FromTemplate = {
  render: templateSection('product', 'product-details', { variables: { product: jacket } }),
  play: async ({ canvas }) => {
    const links = nav(canvas).getAllByRole('link');
    await expect(links.map((link) => link.textContent)).toEqual(['Overview', 'Specifications', 'Care', 'Reviews (126)', 'Questions']);
    await expect(part(canvas, 'Reviews').getAllByRole('article')).toHaveLength(3);
    await expect(part(canvas, 'Questions').getByRole('link', { name: 'Ask a question' })).toHaveAttribute('href', '/pages/contact');
    await expect(canvas.getByRole('heading', { level: 2, name: 'Related guides' })).toBeVisible();
  },
};
