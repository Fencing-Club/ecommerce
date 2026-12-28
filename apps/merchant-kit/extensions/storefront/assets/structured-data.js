// Only supplement a visible, canonical storefront page. Never rewrite another publisher's script.
;(() => {
  const input = document.getElementById("store-schema-candidates")
  if (!input || input.dataset.loaded || document.querySelectorAll("#store-schema-candidates").length !== 1) return
  input.dataset.loaded = "true"
  const output = document.createElement("script")
  output.type = "application/ld+json"
  output.id = "store-schema-supplement"
  output.dataset.storeSchema = "coverage-v1"
  const many = (value) => (Array.isArray(value) ? value : [value])
  const local = (value) => value.replace(/^https?:\/\/schema\.org\//, "")
  const schema = "https://schema.org"
  // Generated Schema.org guards
  const productKinds =
    "BusOrCoach Car DietarySupplement Drug IndividualProduct Motorcycle MotorizedBicycle Product ProductCollection ProductGroup ProductModel SomeProducts Vehicle".split(
      " "
    )
  const articleKinds =
    "APIReference AdvertiserContentArticle AnalysisNewsArticle Article AskPublicNewsArticle BackgroundNewsArticle BlogPosting DiscussionForumPosting LiveBlogPosting MedicalScholarlyArticle NewsArticle OpinionNewsArticle Report ReportageNewsArticle ReviewNewsArticle SatiricalArticle ScholarlyArticle SocialMediaPosting TechArticle".split(
      " "
    )
  const videoKinds = "VideoObject VideoObjectSnapshot".split(" ")
  // End Schema.org guards
  const path = location.pathname + location.search
  const published = 'script[type], [itemscope], [itemtype], [itemprop], [typeof], [vocab], [property^="schema:"]'

  // A small conservative subset for the storefront. Leave complex contexts to the Worker.
  function inventory(inspectOffers) {
    const base = new URL(document.querySelector("base[href]")?.getAttribute("href") ?? "", location.href)
    if (base.origin !== location.origin) return null
    const seen = new Set()
    const products = []
    const fragments = new Map()
    const offers = inspectOffers ? new Set() : null
    let ambiguousOffers = false
    let store
    let budget = 12000
    let keyCount = 0
    function visit(node, depth, variant = false) {
      if (depth > 36 || --budget < 0) throw Error()
      if (!node || typeof node !== "object") return
      if (Array.isArray(node)) {
        for (const child of node) visit(child, depth + 1, variant)
        return
      }
      if (typeof node["@id"] === "string" && !node["@id"].startsWith("_:")) {
        const id = new URL(node["@id"], base).href
        if (offers && node["@type"] && many(node["@type"]).some((type) => local(type) === "Offer")) {
          if (offers.has(id)) ambiguousOffers = true
          offers.add(id)
        }
        const fields = fragments.get(id) ?? new Set()
        for (const key of Object.keys(node)) fields.add(local(key))
        fragments.set(id, fields)
      }
      for (const [key, value] of Object.entries(node)) {
        keyCount++
        if (key === "@context") {
          if (typeof value !== "string" || !/^https?:\/\/schema\.org\/?$/.test(value)) throw Error()
        } else if (key === "@type") {
          for (const type of many(value)) {
            if (typeof type !== "string" || local(type).includes(":")) throw Error()
            seen.add(local(type))
            if (!(variant && local(type) === "Product") && productKinds.includes(local(type))) products.push(node)
          }
        } else {
          if (
            key.startsWith("@") &&
            !["@graph", "@included", "@id", "@list", "@set", "@language", "@value"].includes(key)
          )
            throw Error()
          seen.add(local(key))
          visit(value, depth + 1, local(key) === "hasVariant" && node["@type"] === "ProductGroup")
        }
      }
    }
    let bytes = 512000
    for (const el of document.querySelectorAll(published)) {
      if (el === output) continue
      if (el.tagName !== "SCRIPT") return null
      if (el.type.split(";")[0].trim().toLowerCase() !== "application/ld+json") continue
      bytes -= el.textContent.length
      if (bytes < 0) return null
      const data = JSON.parse(el.textContent)
      if (!data || typeof data !== "object") return null
      if (el.id === "store-schema-publisher" && el.dataset.storeSchema === "store-facts-v1") store = data
      // A valid JSON object's key count falls after parsing only if a key was overwritten.
      const before = keyCount
      visit(data, 0)
      let keys = 0
      for (const token of el.textContent.matchAll(/"(?:[^"\\]|\\.)*"|:/g)) if (token[0] === ":") keys++
      if (keyCount - before !== keys) return null
    }
    return { seen, products, fragments, base, store, ambiguousOffers }
  }

  // Adapters read public product summaries only. The shared policy below owns the decision to publish.
  const numbers = (text) => text?.match(/[-+]?\d+(?:[.,]\d+)?/g)?.map((n) => Number(n.replace(",", "."))) ?? []

  function scoreAndCount(text, value, count) {
    return scaledScore(text, value, count, true)
  }

  function textualSummary(summary, value, count) {
    return scoreAndCount(summary.innerText, value, count)
  }

  function matchesPair(average, total, value, count) {
    return /^\d(?:\.\d+)?$/.test(average) && Number(average) === value && total === String(count)
  }

  // A widget's data attributes are a cross-check, never a substitute for rendered values.
  function widgetSummary(summary, value, count) {
    const text = summary.innerText.trim()
    const labels = [summary, ...summary.querySelectorAll("[aria-label]")]
      .filter((element) => visible(element))
      .map((element) => element.getAttribute("aria-label"))
      .filter((label) => numbers(label).length)
    if (!labels.every((label) => scaledScore(label, value, count))) return false
    if (labels.length && /^(?:\(\d+\)|\d+ reviews?)$/i.test(text) && numbers(text)[0] === count)
      return [...summary.querySelectorAll("svg")].some((icon) => displayed(icon))
    // Adjacent count and unit spans can render as "(1review)".
    const pair = /^(\d(?:[.,]\d+)?)\s*\(\s*(\d+)(?:\s*reviews?)?\s*\)$/i.exec(text)
    if (pair) return matchesPair(pair[1].replace(",", "."), pair[2], value, count)
    return scoreAndCount(text, value, count) && /(?:\(\d+(?:\s+reviews?)?\)|\d+\s+reviews?)$/i.test(text)
  }

  function spokenPair(stars, value, count) {
    const pair = /^(\d(?:[.,]\d+)?) stars?, (\d+) reviews?$/i.exec(stars.getAttribute("aria-label") ?? "")
    return pair && matchesPair(pair[1].replace(",", "."), pair[2], value, count)
  }

  function klaviyoSummary(summary, value, count) {
    const wrapper = ".kl_reviews__star_rating_widget"
    if (!summary.querySelector(wrapper)) return widgetSummary(summary, value, count)
    const stars = one(summary, wrapper)
    if (!stars || !spokenPair(stars, value, count)) return false
    const caption = label(stars, ".kl_reviews__star_rating_widget__label")
    if (caption !== count + (count === 1 ? " review" : " reviews") || summary.innerText.trim() !== caption) return false
    const icons = stars.querySelectorAll(".kl_reviews__stars_badge svg")
    return (
      icons.length === 5 &&
      [...icons].every((icon, i) => {
        const fill = i + 1 <= value ? "full" : i < value ? "partial" : "empty"
        return displayed(icon) && icon.classList.contains("kl_reviews__" + fill + "_star")
      })
    )
  }

  function junipSummary(summary, value, count) {
    const average = summary.getAttribute("data-product-rating-average")
    const total = summary.getAttribute("data-product-rating-count")
    if ((average !== null || total !== null) && !matchesPair(average, total, value, count)) return false
    const wrapper = ".junip-product-summary-star-ratings-container"
    if (!summary.querySelector(wrapper)) return widgetSummary(summary, value, count)
    const stars = one(summary, wrapper)
    const caption = one(summary, ".junip-product-summary-review-count")
    if (!stars || !caption || !stars.contains(caption)) return false
    return (
      spokenPair(stars, value, count) &&
      caption.innerText.trim() === "(" + count + ")" &&
      [...stars.querySelectorAll("svg")].some((icon) => displayed(icon))
    )
  }

  function productWidget(selector, identity) {
    return { selector, owner: selector, identity, matches: widgetSummary }
  }

  function starPercentMatches(width, index, value) {
    const expected = Math.max(0, Math.min(1, value - index)) * 100
    return /^\d+(?:\.\d+)?%$/.test(width) && Math.abs(Number.parseFloat(width) - expected) <= 0.5
  }

  function starFillMatches(fill, index, value) {
    return displayed(fill) && starPercentMatches(fill.style.width, index, value)
  }

  // Fera sets opacity to zero on the spoken score. The stars and displayed count must still be visible.
  function feraSpokenValue(root) {
    const labels = root.querySelectorAll(".fera--srOnly")
    const field = labels[0]
    if (
      labels.length === 1 &&
      field.checkVisibility?.({ visibilityProperty: true }) &&
      !field.closest('[hidden],[inert],[aria-hidden="true"]')
    )
      return field.innerText.trim()
  }

  function feraWidget(identity) {
    return {
      ...productWidget("[data-fera-container][" + identity + "]", identity),
      scope: "[data-fera-container]",
      watch: ["data-fera-container", "data-rating", "data-fera-star-fill", "inert"],
      matches(summary, value, count) {
        if (!summary.querySelector(".fera-averageRating")) return widgetSummary(summary, value, count)
        const rating = one(summary, ".fera-averageRating")
        const stars = rating && one(rating, ".fera-averageRating-average-stars")
        const caption = rating && one(rating, ".fera-averageRating-count")
        if (!stars || !caption || !one(stars, ".fera-stars-bg")) return false
        if (
          !matchesPair(
            stars.getAttribute("data-rating"),
            label(caption, ".fera-averageRating-count-total"),
            value,
            count
          )
        )
          return false
        if (!matchesPair(feraSpokenValue(stars), feraSpokenValue(caption), value, count)) return false
        // Fera exposes the exact score to screen readers and paints a percentage of each visible star.
        const fills = stars.querySelectorAll("[data-fera-star-fill]")
        return (
          fills.length === 5 &&
          [...fills].every(
            (fill, index) =>
              fill.getAttribute("data-fera-star-fill") === String(index) && starFillMatches(fill, index, value)
          )
        )
      }
    }
  }

  // Dawn exposes the exact score on the star graphic and repeats the count for screen readers.
  function themeSummary(summary, value, count) {
    if (!summary.querySelector(".rating-star, .rating-count")) return textualSummary(summary, value, count)
    const graphic = one(summary, '.rating[role="img"]')
    const caption = one(summary, ".rating-count")
    if (!graphic || !caption || !scaledScore(graphic.getAttribute("aria-label"), value, count)) return false
    const stars = graphic.querySelectorAll(".rating-star")
    const shown = caption.querySelectorAll('[aria-hidden="true"]')
    const spoken = one(caption, ".visually-hidden")
    if (stars.length !== 1 || !displayed(stars[0]) || shown.length !== 1 || !displayed(shown[0]) || !spoken)
      return false
    const totals = numbers(spoken.innerText)
    const scores = summary.querySelectorAll(".rating-text")
    return (
      shown[0].innerText.trim() === "(" + count + ")" &&
      totals.length === 1 &&
      totals[0] === count &&
      scores.length <= 1 &&
      (!displayed(scores[0]) || scaledScore(scores[0].innerText, value, count))
    )
  }

  function stampedSummary(summary, value, count) {
    if (!summary.querySelector(".stamped-badge")) return textualSummary(summary, value, count)
    const badge = one(summary, ".stamped-badge")
    if (!badge || Number(badge.getAttribute("data-rating")) !== value) return false
    const stars = one(badge, ".stamped-badge-starrating")
    const caption = one(badge, ".stamped-badge-caption")
    if (!stars || !caption || !scoreAndCount(stars.getAttribute("aria-label"), value, count)) return false
    const shown = numbers(caption.innerText)
    return (
      shown.length === 1 &&
      shown[0] === count &&
      caption.getAttribute("data-reviews") === String(count) &&
      Number(caption.getAttribute("data-rating")) === value
    )
  }

  // Yotpo can announce the average in a separate span and draw each star with two gradient stops.
  function yotpoStars(summary, value, count) {
    const spoken = one(summary, ".sr-only")
    const caption = label(summary, ".yotpo-sr-bottom-line-text")
    const parent = summary.getAttribute("aria-label")
    if (
      !spoken ||
      spoken.closest("[inert]") ||
      !scaledScore(spoken.innerText, value, count) ||
      !/^\d+ reviews?$/i.test(caption) ||
      numbers(caption)[0] !== count ||
      (parent && !scoreAndCount(parent, value, count))
    )
      return false
    const stars = summary.querySelectorAll("svg.star-container")
    return (
      stars.length === 5 &&
      [...stars].every((star, index) => {
        const stops = star.querySelectorAll("stop")
        if (!displayed(star) || stops.length !== 2) return false
        const fill = stops[0].getAttribute("offset")
        return fill === stops[1].getAttribute("offset") && starPercentMatches(fill, index, value)
      })
    )
  }

  function yotpoSummary(summary, value, count) {
    if (summary.querySelector(".yotpo-sr-bottom-line-score")) {
      const score = one(summary, ".yotpo-sr-bottom-line-score")
      const caption = one(summary, ".yotpo-sr-bottom-line-text")
      if (!score || !caption) return false
      const total = numbers(caption.innerText)
      const label = score.getAttribute("aria-label")
      const parent = summary.getAttribute("aria-label")
      return (
        total.length === 1 &&
        total[0] === count &&
        /^\d(?:[.,]\d+)?$/.test(score.innerText.trim()) &&
        numbers(score.innerText)[0] === value &&
        scoreAndCount(label, value, count) &&
        (!parent || scoreAndCount(parent, value, count))
      )
    }
    if (summary.querySelector(".sr-only")) return yotpoStars(summary, value, count)
    const shown = numbers(summary.innerText)
    return shown.length === 1 && shown[0] === count && scoreAndCount(summary.getAttribute("aria-label"), value, count)
  }

  // A second number alone could be a conflicting review count, as in "4.5 stars from 5 reviews".
  function scaledScore(text, value, count, requireCount = false) {
    const scores = numbers(text)
    if (scores[0] !== value || scores[1] !== 5 || !/^\D*\d(?:[.,]\d+)?\s*(?:\/|out\s+of)\s*5\b/i.test(text))
      return false
    return scores.length === 2 ? !requireCount : scores.length === 3 && scores[2] === count
  }

  function okendoSummary(summary, value, count) {
    const total = one(summary, ".oke-sr-count-number")
    if (!total) return false
    const text = total.innerText.trim()
    if (!/^\d+$/.test(text) || Number(text) !== count) return false
    if (summary.querySelectorAll(".oke-sr-rating").length > 1 || summary.querySelectorAll(".oke-sr-stars").length > 1)
      return false
    const score = summary.querySelector(".oke-sr-rating")
    const stars = summary.querySelector(".oke-sr-stars")
    if (stars?.querySelectorAll(".oke-a11yText").length > 1) return false
    const description = stars?.querySelector(".oke-a11yText")
    const labeled = visible(description)
    if (labeled && !scaledScore(description.innerText, value, count)) return false
    if (visible(score)) {
      const average = score.innerText.trim().replace(",", ".")
      return /^\d(?:\.\d+)?$/.test(average) && Number(average) === value
    }
    // Star-only layouts expose the exact score to screen readers beside the visible graphic.
    return labeled && visible(stars.querySelector(".oke-stars-foreground"))
  }

  // Loox rounds its graphic to half stars. Keep the score from the product and badge.
  function roundedStars(summary, value, shownChild) {
    const icons = summary.querySelectorAll("svg.loox-icon")
    if (icons.length !== 5) return false
    const halves = Math.round(value * 2)
    const marked = summary.querySelector("[data-lx-fill]")
    return [...icons].every((icon, index) => {
      const symbols = icon.querySelectorAll("use")
      if (!shownChild(icon) || symbols.length !== 1 || symbols[0].getAttribute("href") !== "#looxicons-rating-icon")
        return false
      if (!marked) return halves === 10
      const remaining = halves - 2 * index
      return icon.getAttribute("data-lx-fill") === (remaining >= 2 ? "full" : remaining === 1 ? "half" : "empty")
    })
  }

  // A comma in Loox's count-only label separates thousands. Scores can still use decimal commas.
  function looxNumbers(text) {
    const grouped = /^(?:\((\d{1,3}(?:,\d{3})+)\)|(\d{1,3}(?:,\d{3})+) reviews?)$/i.exec(text?.trim())
    return grouped ? [Number((grouped[1] ?? grouped[2]).replaceAll(",", ""))] : numbers(text)
  }

  function badge({ average, total, label, stars, score, rounded, countInLabel }) {
    return {
      watch: [average, total, score, rounded && "data-lx-fill"].filter(Boolean),
      matches(summary, value, count) {
        const raw = summary.getAttribute(average)
        const amount = summary.getAttribute(total)
        if (!/^\d(?:\.\d+)?$/.test(raw) || !/^\d+$/.test(amount) || Number(raw) !== value || Number(amount) !== count)
          return false
        const labels = summary.querySelectorAll(label)
        if (labels.length > 1) return false
        const countLabel = labels[0]
        // Loox labels the entire badge and marks the visible child text and stars as decorative.
        const name = countInLabel ? looxNumbers(summary.getAttribute("aria-label")) : []
        if (name.length && (name.length !== 1 || name[0] !== count)) return false
        const shownChild = name.length ? displayed : visible
        if (countLabel && !shownChild(countLabel)) return false
        const text = (countLabel || summary).innerText.trim()
        const shown = countInLabel ? looxNumbers(text) : numbers(text)
        // Two numbers can describe a scale. Require a separate parenthesized count.
        const withCount = /^\d(?:[.,]\d+)?\s*\(\s*\d+[^()\d]*\)$/.test(text) && shown[0] === value && shown[1] === count
        const full = scoreAndCount(text, value, count) || withCount
        if (!full && (shown.length !== 1 || shown[0] !== count)) return false
        const graphic = summary.querySelector(stars)
        const marked = rounded && summary.querySelector("[data-lx-fill]")
        if (marked && !rounded(summary, value, shownChild)) return false
        if (!shownChild(graphic)) return full
        const description = graphic.getAttribute("aria-label")
        const accessible = numbers(description)
        const exact = score && graphic.getAttribute(score)
        if (exact != null && (!/^\d(?:\.\d+)?$/.test(exact) || Number(exact) !== value)) return false
        if (accessible.length) {
          return accessible.length === 1 ? accessible[0] === value : scaledScore(description, value, count)
        }
        return full || exact != null || Boolean(countLabel && (marked || rounded?.(summary, value, shownChild)))
      }
    }
  }

  function reviewsIoSummary(summary, value, count) {
    const icons = summary.querySelectorAll("i")
    const captions = summary.querySelectorAll(".ruk-rating-snippet-count")
    if (!icons.length && !captions.length) return widgetSummary(summary, value, count)
    const spoken = /^(\d(?:[.,]\d+)?) stars? - (\d+) reviews?$/i.exec(summary.getAttribute("aria-label") ?? "")
    if (!spoken || !matchesPair(spoken[1].replace(",", "."), spoken[2], value, count)) return false
    // The button announces both values, so REVIEWS.io marks its visible count as decorative.
    if (captions.length !== 1 || !displayed(captions[0])) return false
    const text = captions[0].innerText.trim()
    if (text !== summary.innerText.trim() || !/^\(\d+ reviews?\)$/i.test(text) || numbers(text)[0] !== count)
      return false
    // Check the quarter-star graphic against the precise score. Never derive the score from rounded icons.
    const quarters = Math.round(value * 4)
    return (
      icons.length === 5 &&
      [...icons].every((icon, index) => {
        const fill = Math.min(4, Math.max(0, quarters - index * 4)) * 25
        return displayed(icon) && icon.className === "ruk-icon-percentage-star--" + fill
      })
    )
  }

  // A standalone Shopify app section has no product ID. Only the current product's Air
  // metafields and matching Shopify page identity can bind this single summary to the page.
  const airBlock =
    'main > section.shopify-section > div > .shopify-app-block[data-block-handle="app-summary-block"] > .AirReviews-Widget--AppBlockSummary > .AirReviews-Widget--Stars'

  function airSummary(summary, value, count) {
    const average = summary.getAttribute("data-review-avg")
    const total = summary.getAttribute("data-review-count")
    const standalone = !summary.closest("[data-product-id]") && summary.matches(airBlock)
    if ((!standalone || average !== null || total !== null) && !matchesPair(average, total, value, count)) return false
    if (!widgetSummary(summary, value, count)) return false
    if (!summary.querySelector(".AirReviews-StarRate")) return !standalone
    const stars = one(summary, ".AirReviews-StarRate")
    if (!stars || !scaledScore(stars.getAttribute("aria-label"), value, count)) return false
    const fills = stars.querySelectorAll(".AirReviews-StarRate__Icon--Positive")
    const backgrounds = stars.querySelectorAll(".AirReviews-StarRate__Icon--Negative")
    return (
      label(summary, ".AirReviews-StarRate--Count") === "(" + count + ")" &&
      backgrounds.length === 5 &&
      [...backgrounds].every(displayed) &&
      fills.length === 5 &&
      [...fills].every((fill, index) => starFillMatches(fill, index, value))
    )
  }

  // Keep widget selectors, product identity, evidence and mutation dependencies together.
  const reviewAdapters = [
    { ...productWidget(".klaviyo-star-rating-widget", "data-id"), matches: klaviyoSummary },
    feraWidget("data-product_id"),
    feraWidget("data-product-id"),
    {
      ...productWidget(".alireviews-review-star-rating", "product-id"),
      watch: ["product-handle"],
      matches(summary, value, count, url) {
        if (
          summary.getAttribute("product-handle") !== new URL(url).pathname.split("/").pop() ||
          summary.classList.contains("alr-wh-review-star-rating--no-reviews")
        )
          return false
        const caption = ".alr-wh-review-star-rating-number"
        if (!summary.querySelector(caption)) return widgetSummary(summary, value, count)
        const text = label(summary, caption)
        const pair = /^(\d(?:[.,]\d+)?)\s*\((\d+) reviews?\)$/i.exec(text)
        return (
          pair &&
          matchesPair(pair[1].replace(",", "."), pair[2], value, count) &&
          summary.getAttribute("aria-label") === text &&
          summary.innerText.trim() === text &&
          !summary.querySelector("[aria-label]")
        )
      }
    },
    {
      ...productWidget(".ruk_rating_snippet", "data-sku"),
      matches: reviewsIoSummary,
      productId(skus, url, owner) {
        // The installed app block places the product pair last. The manual snippet places it first.
        const tokens = skus?.split(";") ?? []
        const [id, handle] = owner.closest("reviewsio-product-ratings") ? tokens.slice(-2) : tokens
        if (/^\d+$/.test(id) && handle && new URL(url).pathname.split("/").pop() === handle) return id
      }
    },
    {
      ...productWidget(".trustpilot-widget[data-sku]", "data-sku"),
      scope: ".trustpilot-widget",
      productId(skus) {
        // Only the leading Shopify product token identifies the product. Later tokens can be variants.
        return /^TRUSTPILOT_SKU_VALUE_(\d+)(?:,|$)/.exec(skus)?.[1]
      },
      matches(summary, value, count) {
        return (
          !summary.querySelector("iframe") &&
          /^\d/.test(summary.innerText.trim()) &&
          widgetSummary(summary, value, count)
        )
      }
    },
    {
      ...productWidget(".junip-product-summary", "data-product-id"),
      watch: ["data-product-rating-average", "data-product-rating-count"],
      matches: junipSummary
    },
    {
      ...productWidget("ryviu-widget-total", "product_id"),
      watch: ["reviews_data"],
      matches(summary, value, count) {
        const [total, average] = summary.getAttribute("reviews_data")?.split(";", 2) ?? []
        if (!matchesPair(average, total, value, count) || !widgetSummary(summary, value, count)) return false
        if (!summary.querySelector(".trw-avg,.trw-count")) return true
        return matchesPair(label(summary, ".trw-avg")?.replace(",", "."), label(summary, ".trw-count"), value, count)
      }
    },
    {
      selector: ".AirReviews-Widget--Stars",
      identity: "data-product-id",
      watch: ["data-review-avg", "data-review-count", "data-block-handle"],
      pageSummary(summary, data, meta) {
        return (
          data.airReviews &&
          (meta?.product?.id != null || meta?.page?.resourceId != null) &&
          !summary.closest("[data-product-id]") &&
          one(document, airBlock) === summary
        )
      },
      matches: airSummary
    },
    {
      selector: ".jdgm-prev-badge",
      owner: ".jdgm-preview-badge[data-id]",
      identity: "data-id",
      ...badge({
        average: "data-average-rating",
        total: "data-number-of-reviews",
        stars: ".jdgm-prev-badge__stars",
        score: "data-score",
        label: ".jdgm-prev-badge__text"
      })
    },
    {
      selector: ".loox-rating",
      owner: ".loox-rating",
      identity: "data-id",
      ...badge({
        average: "data-rating",
        total: "data-raters",
        stars: "[role=img],svg,.loox-icon",
        label: ".loox-rating-label",
        countInLabel: true,
        rounded: roundedStars
      })
    },
    {
      selector: ".yotpo-sr-bottom-line-summary",
      owner: "[data-yotpo-product-id]",
      identity: "data-yotpo-product-id",
      watch: ["offset", "inert"],
      matches: yotpoSummary
    },
    { selector: ".yotpo-bottomline", matches: textualSummary },
    {
      selector: ".stamped-product-reviews-badge",
      identity: "data-id",
      watch: ["data-rating", "data-reviews"],
      matches: stampedSummary
    },
    {
      selector: ".oke-sr",
      owner: "[data-oke-reviews-product-id]",
      identity: "data-oke-reviews-product-id",
      productId: (id) => /^shopify-(\d+)$/.exec(id)?.[1],
      matches: okendoSummary
    },
    { selector: ".rating-wrapper", matches: themeSummary },
    { selector: "[data-rating-summary]", matches: textualSummary }
  ]
  const reviewSelectors = reviewAdapters.map((adapter) => adapter.selector)
  const providerSelector = reviewAdapters
    .filter((adapter) => adapter.identity)
    .map((adapter) => adapter.scope ?? adapter.selector)
    .join(",")
  const widgetSelector = reviewSelectors.join(",")
  const providerAttributes = new Set(
    reviewAdapters.flatMap(({ identity, watch = [] }) => (identity ? [identity, ...watch] : watch))
  )

  function rating(data) {
    const rows = data.ratings.filter(([value, count]) => value != null || count != null)
    if (data.airReviews) rows.push(data.airReviews)
    // REVIEWS.io writes the standard score alone. Validate its complete pair first, then cross-check that score.
    if (data.reviewsIo) rows.unshift(data.reviewsIo)
    if (!rows.length) return
    const [value, count, min, max] = rows[0].map(Number)
    if (
      !Number.isSafeInteger(count) ||
      count < 1 ||
      min !== 1 ||
      max !== 5 ||
      value < min ||
      value > max ||
      !rows.every(
        (row) =>
          row.length === 4 &&
          row.every((v, i) => {
            if (data.reviewsIo && row === data.ratings[0] && i === 1 && v === null) return true
            return /^\d+(?:\.\d+)?$/.test(String(v)) && Number(v) === [value, count, min, max][i]
          })
      )
    )
      return
    if (!/^\d+$/.test(data.product)) return
    let verified = false
    const main = 'main,[role="main"]'
    const meta = globalThis.ShopifyAnalytics?.meta
    const page = meta?.page
    if (
      (page?.resourceType != null && page.resourceType !== "product") ||
      (page?.resourceId != null && String(page.resourceId) !== data.product) ||
      (meta?.product?.id != null && String(meta.product.id) !== data.product)
    )
      return
    const standalone = !document.querySelector(main) && meta?.product?.id != null
    for (const summary of document.querySelectorAll(widgetSelector)) {
      if (!visible(summary)) continue
      const adapter = reviewAdapters.find((a) => summary.matches(a.selector))
      // A generic theme label inside a provider badge cannot bypass the provider's product or score checks.
      if (!adapter.identity && (summary.closest(providerSelector) || summary.querySelector(widgetSelector))) continue
      const owner = adapter.owner ? summary.closest(adapter.owner) : summary
      const ownerId = adapter.identity ? owner?.getAttribute(adapter.identity) : undefined
      // Some themes have no main landmark. In that case require two explicit product IDs.
      if (!summary.closest(main) && !(standalone && ownerId && summary.closest("section,article"))) continue
      const container = adapter.identity === "data-product-id" ? summary.parentElement : summary
      const containerId = container?.closest("[data-product-id]")?.dataset.productId
      // Recommendation cards may contain uninitialized badges. Skip only a proven different product.
      if (!ownerId && /^\d+$/.test(containerId) && containerId !== data.product) continue
      const widgetId = adapter.productId ? adapter.productId(ownerId, data.url, owner) : ownerId
      if (adapter.owner && !widgetId) return
      if (widgetId && containerId && widgetId !== containerId) {
        if ([widgetId, containerId].includes(data.product)) return
        continue
      }
      if ((widgetId ?? containerId) !== data.product && !adapter.pageSummary?.(summary, data, meta)) continue
      if (!adapter.matches(summary, value, count, data.url)) return
      verified = true
    }
    if (verified)
      return { "@type": "AggregateRating", ratingValue: value, ratingCount: count, bestRating: max, worstRating: min }
  }

  const conditions = new Map([
    ["new", "NewCondition"],
    ["used", "UsedCondition"],
    ["refurbished", "RefurbishedCondition"]
  ])
  const lifecycle = new Map([
    ["preorder", "PreOrder"],
    ["backorder", "BackOrder"],
    ["discontinued", "Discontinued"]
  ])
  // A featured product is separate only when both its URL and ID identify another product page.
  function pageProducts(products, base) {
    if (products.length < 2) return products
    return products.filter((product) => {
      if (typeof product.url !== "string" || typeof product["@id"] !== "string") return true
      const page = new URL(product.url, base)
      const id = new URL(product["@id"], base)
      return (
        page.origin !== location.origin ||
        page.pathname.split("/").at(-1) === location.pathname.split("/").at(-1) ||
        !/\/products\/[\w-]+$/.test(page.pathname) ||
        page.search ||
        page.hash ||
        !id.hash ||
        id.href !== page.href + id.hash
      )
    })
  }

  function matchesVariant(unit, offer, url, base) {
    return [unit.url, unit["@id"], offer["@id"]].every((value) => {
      if (value == null) return true
      const ref = new URL(value, base)
      return (
        !ref.searchParams.has("variant") ||
        ref.origin + ref.pathname + ref.search === url.origin + url.pathname + url.search
      )
    })
  }

  // Match the exact variant in Shopify's offer URL, independent of array order.
  function qualify(unit, offer, data, matched) {
    if (!data.variants || (!offer.url && !offer["@id"])) return false
    const url = new URL(offer.url ?? offer["@id"], data.url)
    const ids = url.searchParams.getAll("variant")
    if (
      url.origin !== location.origin ||
      url.pathname !== location.pathname ||
      ids.length !== 1 ||
      url.username ||
      url.password ||
      !/^\?variant=\d+$/.test(url.search) ||
      !matchesVariant(unit, offer, url, data.url)
    )
      return false
    const matches = data.variants.filter((v) => v.id === ids[0])
    if (matches.length !== 1 || matched.has(ids[0])) return false
    matched.add(ids[0])
    const { status, condition, min, max, increment, breaks } = matches[0]
    if (
      increment !== 1 ||
      breaks !== 0 ||
      !Number.isSafeInteger(min) ||
      min < 1 ||
      (max !== null && (!Number.isSafeInteger(max) || max < min))
    )
      return false
    if (status) {
      const state = lifecycle.get(status)
      if (!state || local(offer.availability) !== (state === "Discontinued" ? "OutOfStock" : "InStock")) return false
      offer.availability = schema + "/" + state
    }
    if (condition) {
      const item = conditions.get(condition)
      if (!item || (offer.itemCondition && local(offer.itemCondition) !== item)) return false
      offer.itemCondition = schema + "/" + item
    }
    if (min > 1 || max !== null) {
      if (offer.eligibleQuantity) return false
      offer.eligibleQuantity = {
        "@type": "QuantitativeValue",
        minValue: min,
        unitCode: "C62",
        ...(max === null ? {} : { maxValue: max })
      }
    }
    return true
  }

  // Use actual offer IDs on other themes. Never infer a subject from the order of variants.
  function linkOffers(data, { products, fragments, base, store, ambiguousOffers }, candidateNode) {
    if (
      ambiguousOffers ||
      !data.variants?.length ||
      data.variants.length > 250 ||
      (data.variants.length > 50 && data.variantCount !== data.variants.length) ||
      products.length > 1 ||
      store?.["@context"] !== schema ||
      store.url !== location.origin ||
      store["@id"] !== location.origin + "/#organization" ||
      !many(store["@type"]).includes("OnlineStore") ||
      document.querySelectorAll("#store-schema-publisher").length !== 1 ||
      document.querySelector("[data-store-schema-references],script[data-store-url][data-store-name]")
    )
      return []
    const policy = store.hasMerchantReturnPolicy
    const service = store.hasShippingService
    const returns =
      policy?.["@type"] === "MerchantReturnPolicy" &&
      policy["@id"] === store.url + "/#return-policy" &&
      policy.returnPolicyCategory &&
      Array.isArray(policy.applicableCountry) &&
      policy.applicableCountry.length
    const shipping =
      service?.["@type"] === "ShippingService" &&
      service["@id"] === store.url + "/#shipping" &&
      Array.isArray(service.shippingConditions) &&
      service.shippingConditions.length &&
      service.shippingConditions.every((item) => item.shippingRate?.currency === data.currency)
    if (!shipping && !returns) return []
    const root = products[0] ?? candidateNode
    if (!root || !["Product", "ProductGroup"].includes(root["@type"])) return []
    if (products.length) {
      if (root.url !== data.url || root.name !== data.node.name) return []
      if (root["@id"] && !new URL(root["@id"], base).href.startsWith(data.url + "#")) return []
    }
    const variants = new Map(data.variants.map((v) => [v.id, v]))
    if (variants.size !== data.variants.length) return []
    const units = root["@type"] === "ProductGroup" ? many(root.hasVariant) : [root]
    const pending = new Map()
    const matched = new Set()
    for (const unit of units) {
      if (unit?.["@type"] !== "Product") return []
      for (const offer of many(unit.offers)) {
        if (offer?.["@type"] !== "Offer" || typeof offer.url !== "string") return []
        const url = new URL(offer.url, base)
        const variant = variants.get(url.searchParams.get("variant"))
        if (
          !variant ||
          !/^\?variant=\d+$/.test(url.search) ||
          url.href !== data.url + "?variant=" + variant.id ||
          !matchesVariant(unit, offer, url, base) ||
          matched.has(variant.id) ||
          offer.priceCurrency !== data.currency
        )
          return []
        matched.add(variant.id)
        let fields
        let link = {}
        if (products.length) {
          if (typeof offer["@id"] !== "string" || offer["@id"].startsWith("_:")) continue
          const id = new URL(offer["@id"], base)
          if (!id.hash || !(id.href === url.href + id.hash || id.href === data.url + id.hash)) continue
          fields = fragments.get(id.href)
          if (!fields || fields.has("seller")) continue
          link = { "@id": id.href }
        } else {
          fields = new Set(Object.keys(offer))
          if (fields.has("seller")) continue
        }
        if (returns && !fields.has("hasMerchantReturnPolicy")) link.hasMerchantReturnPolicy = { "@id": policy["@id"] }
        if (shipping && !variant.digital && !fields.has("shippingDetails"))
          link.shippingDetails = { "@type": "OfferShippingDetails", hasShippingService: { "@id": service["@id"] } }
        if (link.shippingDetails || link.hasMerchantReturnPolicy) pending.set(offer, link)
      }
    }
    if (data.variantCount && matched.size !== data.variantCount) return []
    if (products.length) return [...pending.values()].map((link) => ({ "@context": schema, ...link }))
    // For a missing product the supplement owns the offer, including offers without an ID.
    for (const [offer, link] of pending) Object.assign(offer, link)
    return []
  }

  // Without a current store review, keep only catalog fields. Never copy a seller,
  // contact, policy or shipping graph from a nested Shopify product or offer.
  function catalogProduct(node) {
    const fields = (source, keys) =>
      Object.fromEntries(
        keys.filter((key) => ["string", "number"].includes(typeof source[key])).map((key) => [key, source[key]])
      )
    const map = (value, read) => (Array.isArray(value) ? value.map(read) : read(value))
    const product = (item) => {
      const result = fields(item, [
        "@type",
        "@id",
        "url",
        "name",
        "description",
        "image",
        "brand",
        "category",
        "productGroupID",
        "sku",
        "mpn",
        "gtin",
        "gtin8",
        "gtin12",
        "gtin13",
        "gtin14",
        "isbn",
        "color",
        "size",
        "material",
        "pattern"
      ])
      if (Array.isArray(item.image) && item.image.every((image) => typeof image === "string")) result.image = item.image
      if (item.brand?.["@type"] === "Brand" && typeof item.brand.name === "string")
        result.brand = { "@type": "Brand", name: item.brand.name }
      if (item.offers)
        result.offers = map(item.offers, (offer) =>
          fields(offer, [
            "@type",
            "@id",
            "url",
            "price",
            "priceCurrency",
            "availability",
            "itemCondition",
            "priceValidUntil",
            "sku"
          ])
        )
      return result
    }
    const root = product(node)
    if (node.hasVariant) root.hasVariant = map(node.hasVariant, product)
    return root
  }

  function candidate(data, { seen, products, fragments, base }) {
    const node = data.node
    const type = node["@type"]
    if (!type || (!data.product && seen.has(type)) || (!node.name?.trim() && !node.headline?.trim())) return
    const any = (...names) => names.some((name) => seen.has(name))
    if (data.product) {
      const hasReviews = any(
        "Review",
        "AggregateRating",
        "aggregateRating",
        "review",
        "ratingValue",
        "ratingCount",
        "reviewCount"
      )
      // A fragment can extend a single identified product. Never merge price or availability across offers.
      if (products.length) {
        const existing = products[0]
        if (
          products.length !== 1 ||
          existing["@type"] !== type ||
          existing.url !== data.url ||
          typeof existing["@id"] !== "string" ||
          existing.name !== node.name
        )
          return
        // Shopify's structured_data filter emits root-relative product IDs. Resolve every
        // fragment against the same document base before checking the canonical subject.
        const subject = new URL(existing["@id"], base)
        if (!subject.hash || !subject.href.startsWith(data.url + "#")) return
        if (node["@id"] && new URL(node["@id"], base).href !== subject.href) return
        const extra = {}
        const fields = fragments.get(subject.href)
        for (const key of ["image", "description", "brand"]) {
          if (!fields.has(key) && node[key]) extra[key] = node[key]
        }
        if (!hasReviews) {
          const stars = rating(data)
          if (stars) extra.aggregateRating = stars
        }
        if (Object.keys(extra).length) return { "@context": schema, "@id": subject.href, ...extra }
        return
      }
      if (
        !["Product", "ProductGroup"].includes(type) ||
        hasReviews ||
        any(...productKinds, "Offer", "AggregateOffer", "offers", "hasVariant", "sku")
      )
        return
      const units = type === "ProductGroup" ? many(node.hasVariant) : [node]
      const matched = new Set()
      if (
        !units.length ||
        !data.variants?.length ||
        data.variants.length > 50 ||
        !data.currency ||
        !units.every((unit) => {
          const offers = many(unit.offers)
          return (
            offers.length &&
            offers.every(
              (o) =>
                o?.["@type"] === "Offer" &&
                o.priceCurrency === data.currency &&
                /^\d+(\.\d+)?$/.test(String(o.price)) &&
                ["InStock", "OutOfStock", "PreOrder", "BackOrder", "Discontinued"].includes(local(o.availability)) &&
                qualify(unit, o, data, matched)
            )
          )
        })
      )
        return
      if (matched.size !== data.variants.length) return
      for (const item of [node, ...units]) {
        delete item.aggregateRating
        delete item.review
      }
      const stars = rating(data)
      if (stars) node.aggregateRating = stars
    } else if (["Article", "NewsArticle", "BlogPosting"].includes(type)) {
      if (any(...articleKinds, "headline")) return
    } else if (type === "CollectionPage") {
      if (any("WebPage", "ItemList", ...productKinds)) return
    } else if (
      type === "WebPage" &&
      (any(...articleKinds, "ContactPage", "AboutPage") || [...seen].some((t) => t.endsWith("Page")))
    )
      return
    return { ...node, "@context": schema }
  }

  const displayed = (el) =>
    el?.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) && !el.closest("[hidden]")
  const visible = (el) => displayed(el) && !el.closest('[aria-hidden="true"]')
  const trail = "nav[aria-label]"
  const listSelector = "main [data-product-grid],main #product-grid"
  const faqSelector =
    "main [data-faq],main .faq,main #faq,main section[aria-label],main section[aria-labelledby],main section:has(> :is(h1,h2,h3))"
  const faqHeading =
    /^(faq[s]?|q\s*(?:&|and)\s*a|questions\s*(?:&|and)\s*answers|frequently asked questions|questions fréquentes|foire aux questions|preguntas frecuentes|häufig gestellte fragen|domande frequenti)$/i

  function linkList(selector, breadcrumb) {
    const roots = [...document.querySelectorAll(selector)].filter(
      (el) =>
        !breadcrumb ||
        /^(breadcrumbs?|fil d['’]ariane|migas de pan|brotkrumennavigation|filo di arianna)$/i.test(
          el.getAttribute("aria-label")?.trim()
        )
    )
    if (roots.length !== 1 || !visible(roots[0])) return
    const items = roots[0].querySelectorAll(breadcrumb ? "li" : 'a[href*="/products/"]')
    if (items.length < 2 || items.length > 100) return
    const steps = []
    const links = new Set()
    for (const el of items) {
      if (!visible(el)) return
      const link = breadcrumb ? el.querySelector("a") : el
      if (breadcrumb && link && (el.querySelectorAll("a").length !== 1 || !visible(link))) return
      const last = breadcrumb && el === items[items.length - 1]
      const href = link?.href || (last ? location.origin + location.pathname : "")
      if (!href) return
      const url = new URL(href)
      if (url.origin !== location.origin || url.search || url.hash || url.username || url.password) return
      if (last && url.pathname !== location.pathname) return
      if (!breadcrumb && !/\/products\/[^/]+$/.test(url.pathname)) return
      if (links.has(href)) {
        if (breadcrumb) return
        continue
      }
      links.add(href)
      const step = { "@type": "ListItem", position: steps.length + 1 }
      if (breadcrumb) {
        const name = (link ?? el).innerText.trim()
        if (!name || name.length > 180) return
        steps.push({ ...step, item: href, name })
      } else steps.push({ ...step, url: href })
    }
    if (steps.length > 1) return { "@type": breadcrumb ? "BreadcrumbList" : "ItemList", itemListElement: steps }
  }

  function isFaq(section) {
    if (section.hasAttribute("data-faq")) return true
    const label =
      section.getAttribute("aria-label") ||
      document.getElementById(section.getAttribute("aria-labelledby"))?.innerText ||
      section.querySelector("h1,h2,h3")?.innerText
    return faqHeading.test(label?.trim())
  }

  // Closed native disclosures are accessible via their summary. Accept only simple
  // answer blocks that don't contain controls, scripts or independently hidden text.
  function disclosure(details) {
    const [summary, ...blocks] = details.children
    if (!summary?.matches("summary") || !visible(summary) || !blocks.length) return
    if ([...details.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return
    const answers = []
    for (const block of blocks) {
      if (!block.matches("div,p,ul,ol") || block.closest('[hidden],[aria-hidden="true"]')) return
      for (const child of [block, ...block.querySelectorAll("*")]) {
        if (!child.matches("div,p,ul,ol,li,a,span,strong,em,b,i,br") || child.matches('[hidden],[aria-hidden="true"]'))
          return
        const style = getComputedStyle(child)
        if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return
      }
      const copy = block.cloneNode(true)
      for (const part of copy.querySelectorAll("br,p,li,div,ul,ol")) part.after(" ")
      answers.push(copy.textContent.replace(/\s+/g, " ").trim())
    }
    return [summary.innerText.trim(), answers.join(" ").trim()]
  }

  function questions() {
    const sections = [...document.querySelectorAll(faqSelector)].filter(isFaq)
    if (sections.length !== 1 || !visible(sections[0])) return
    const section = sections[0]
    // An interactive forum or customer answer widget is not a merchant FAQ.
    if (
      section.querySelector(
        'form,textarea,input,button,[contenteditable]:not([contenteditable="false"]),[role="textbox"]'
      )
    )
      return
    const pairs = section.querySelectorAll("[data-question],details")
    if (!pairs.length || pairs.length > 30) return
    if (section.querySelectorAll("[data-question]").length !== section.querySelectorAll("[data-answer]").length) return
    const result = []
    const names = new Set()
    for (const question of pairs) {
      if (!visible(question)) return
      let pair
      if (question.matches("details")) pair = disclosure(question)
      else {
        const answer = question.nextElementSibling
        if (!answer?.matches("[data-answer]") || !visible(answer)) return
        pair = [question.innerText.trim(), answer.innerText.trim()]
      }
      if (!pair) return
      const [name, text] = pair
      if (!name || !text || name.length > 300 || text.length > 3000 || names.has(name)) return
      names.add(name)
      result.push({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })
    }
    return result
  }

  const contentSelector = "[data-mk-program],[data-mk-video],[data-mk-recipe]"
  const one = (root, selector) => {
    const matches = root.querySelectorAll(selector)
    if (matches.length === 1 && visible(matches[0])) return matches[0]
  }
  const label = (root, selector) => one(root, selector)?.innerText.trim()
  function mediaUrl(value) {
    if (!value || !URL.canParse(value, location.href)) return
    const url = new URL(value, location.href)
    if (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      (!url.search || /^\?v=\d+$/.test(url.search)) &&
      !url.hash
    )
      return url.href
  }
  function contentNodes(data, { seen, fragments }) {
    const nodes = []
    const recipe = one(document, "main [data-mk-recipe]")
    if (recipe && !seen.has("Recipe")) {
      const name = label(recipe, "[data-name]")
      const image = mediaUrl(one(recipe, "img")?.getAttribute("src"))
      const texts = (selector) => [...recipe.querySelectorAll(selector)].map((el) => visible(el) && el.innerText.trim())
      const ingredients = texts("[data-ingredient]")
      const steps = texts("[data-step]")
      if (name && image && ingredients.length && steps.length && ingredients.every(Boolean) && steps.every(Boolean)) {
        nodes.push({
          "@context": schema,
          "@type": "Recipe",
          name,
          image,
          recipeIngredient: ingredients,
          recipeInstructions: steps.map((text) => ({ "@type": "HowToStep", text }))
        })
      }
    }
    const video = one(document, "main [data-mk-video]")
    if (video && ![...videoKinds, "video"].some((term) => seen.has(term))) {
      const player = one(video, "video")
      const name = label(video, "[data-name]")
      const thumbnailUrl = mediaUrl(player?.getAttribute("poster"))
      // A single unconditional source identifies the same file for every browser.
      const sources = player?.querySelectorAll("source")
      const source =
        sources?.length === 1 &&
        sources[0].parentElement === player &&
        !sources[0].hasAttribute("media") &&
        !player.hasAttribute("src")
          ? sources[0]
          : undefined
      const contentUrl = mediaUrl((sources?.length ? source : player)?.getAttribute("src"))
      const date = one(video, "time[datetime]")
      const uploadDate = date?.innerText.trim() && date.getAttribute("datetime")
      const description = label(video, "[data-description]")
      if (
        name &&
        thumbnailUrl &&
        contentUrl &&
        (!player.currentSrc || mediaUrl(player.currentSrc) === contentUrl) &&
        /^\d{4}-\d{2}-\d{2}$/.test(uploadDate) &&
        Number.isFinite(Date.parse(uploadDate)) &&
        new Date(uploadDate).toISOString().startsWith(uploadDate) &&
        Date.parse(uploadDate) <= Date.now()
      ) {
        nodes.push({
          "@context": schema,
          "@type": "VideoObject",
          name,
          thumbnailUrl,
          contentUrl,
          uploadDate,
          ...(description ? { description } : {})
        })
      }
    }
    const program = one(document, "main [data-mk-program]")
    if (
      program &&
      !["hasMemberProgram", "MemberProgram", "MemberProgramTier", "hasTiers", "isTierOf", "hasTierBenefit"].some(
        (term) => seen.has(term)
      )
    ) {
      const store = JSON.parse(document.getElementById("store-schema-publisher").textContent)
      const name = label(program, "[data-program-name]")
      const description = label(program, "[data-description]")
      const tiers = [...program.querySelectorAll("[data-tier]")]
      const hasTiers = []
      const names = new Set()
      for (const tier of tiers) {
        const title = label(tier, "[data-tier-name]")
        const tierDescription = label(tier, "[data-tier-description]")
        const id = tier.id
        if (
          !visible(tier) ||
          !title ||
          names.has(title) ||
          fragments.has(data.url + "#" + id) ||
          ["organization", "return-policy", "shipping"].includes(id) ||
          !/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(id) ||
          document.querySelectorAll("#" + id).length !== 1
        )
          break
        names.add(title)
        const hasTierBenefit = []
        if (label(tier, "[data-member-price]")) hasTierBenefit.push(schema + "/TierBenefitLoyaltyPrice")
        const points = label(tier, "[data-points-per-unit]")
        if (points && !/^[1-9]\d{0,5}$/.test(points)) break
        if (points) hasTierBenefit.push(schema + "/TierBenefitLoyaltyPoints")
        if (!hasTierBenefit.length) break
        hasTiers.push({
          "@type": "MemberProgramTier",
          "@id": data.url + "#" + id,
          name: title,
          ...(tierDescription ? { description: tierDescription } : {}),
          hasTierBenefit,
          ...(points ? { membershipPointsEarned: Number(points) } : {})
        })
      }
      if (
        name &&
        description &&
        hasTiers.length &&
        tiers.length === hasTiers.length &&
        many(store["@type"]).includes("OnlineStore") &&
        store["@id"] === location.origin + "/#organization"
      ) {
        nodes.push({
          "@context": schema,
          "@id": store["@id"],
          hasMemberProgram: { "@type": "MemberProgram", name, description, url: data.url, hasTiers }
        })
      }
    }
    return nodes
  }

  function refresh() {
    try {
      const data = JSON.parse(input.textContent)
      const url = new URL(data.url)
      if (
        !input.isConnected ||
        url.origin !== location.origin ||
        url.pathname !== location.pathname ||
        path !== location.pathname + location.search ||
        document.querySelector('link[rel="canonical"]')?.href !== url.href ||
        document.querySelectorAll('link[rel="canonical"]').length !== 1
      )
        return output.remove()
      if (data.productOnly) {
        if (!data.product || !["Product", "ProductGroup"].includes(data.node["@type"])) return output.remove()
        data.node = catalogProduct(data.node)
      } else if (!document.getElementById("store-schema-publisher")) return output.remove()
      const evidence = inventory(data.inspectOffers)
      if (!evidence) return output.remove()
      if (data.product) evidence.products = pageProducts(evidence.products, evidence.base)
      const { seen } = evidence
      const node = candidate(data, evidence)
      if (node?.["@type"] === "CollectionPage" && !location.search) {
        const list = linkList(listSelector, false)
        if (list) node.mainEntity = list
      }
      if (node?.["@type"] === "WebPage" && !seen.has("Question") && !seen.has("Answer")) {
        const pairs = questions()
        if (pairs) {
          node["@type"] = "FAQPage"
          node.mainEntity = pairs
        }
      }
      const nodes = node ? [node] : []
      if (!data.productOnly) {
        if (data.product && data.inspectOffers) nodes.push(...linkOffers(data, evidence, node))
        nodes.push(...contentNodes(data, evidence))
        if (!seen.has("BreadcrumbList") && !seen.has("breadcrumb")) {
          const crumbs = linkList(trail, true)
          if (crumbs) nodes.push({ "@context": schema, ...crumbs })
        }
      }
      if (!nodes.length) return output.remove()
      const body = JSON.stringify(nodes.length === 1 ? nodes[0] : nodes).replaceAll("<", "\\u003c")
      if (body.length > 131072) return output.remove()
      if (output.textContent !== body) output.textContent = body
      if (!output.isConnected) document.head.append(output)
    } catch {
      output.remove()
    }
  }

  let scheduled = false
  function schedule() {
    if (scheduled) return
    scheduled = true
    queueMicrotask(() => {
      scheduled = false
      refresh()
    })
  }
  const reviews = [...reviewSelectors, trail, listSelector, faqSelector, contentSelector].join(",")
  const relevant =
    published + "," + reviews + ',link[rel="canonical"],base[href],script[data-store-url][data-store-name]'
  const changedTree = relevant + ',main,[role="main"]'
  const observer = new MutationObserver((records) => {
    for (const r of records) {
      if (r.target === output) continue
      if (
        r.type === "attributes" &&
        ["class", "style", "hidden"].includes(r.attributeName) &&
        !(
          r.attributeName === "class" && r.oldValue?.split(/\s+/).some((name) => reviewSelectors.includes("." + name))
        ) &&
        !r.target.closest?.(reviews) &&
        !r.target.querySelector?.(reviews)
      )
        continue
      if (
        r.type === "attributes" ||
        r.target.closest?.(relevant) ||
        (r.target.matches?.("main section") && [...r.removedNodes].some((n) => n.matches?.("h1,h2,h3"))) ||
        r.target.parentElement?.closest(relevant) ||
        [...r.addedNodes, ...r.removedNodes].some(
          (n) => n !== output && (n.matches?.(changedTree) || n.querySelector?.(changedTree))
        )
      )
        return schedule()
    }
  })
  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeOldValue: true,
    attributeFilter: [
      "itemtype",
      "data-store-schema",
      "data-store-schema-references",
      "data-store-url",
      "data-store-name",
      "itemscope",
      "itemprop",
      "typeof",
      "vocab",
      "type",
      "property",
      "data-rating-summary",
      "hidden",
      "class",
      "style",
      "data-product-id",
      ...providerAttributes,
      "data-faq",
      "role",
      "contenteditable",
      "data-mk-program",
      "data-mk-recipe",
      "data-mk-video",
      "data-tier",
      "data-program-name",
      "data-description",
      "data-tier-name",
      "data-tier-description",
      "data-member-price",
      "data-points-per-unit",
      "data-ingredient",
      "data-step",
      "data-name",
      "src",
      "poster",
      "media",
      "datetime",
      "data-question",
      "data-answer",
      "data-product-grid",
      "aria-label",
      "aria-labelledby",
      "open",
      "id",
      "aria-hidden",
      "rel",
      "href"
    ]
  })
  addEventListener("pageshow", schedule)
  globalThis.navigation?.addEventListener("currententrychange", schedule)
  addEventListener("resize", schedule)
  addEventListener("popstate", schedule)
  addEventListener("change", schedule)
  refresh()
})()
