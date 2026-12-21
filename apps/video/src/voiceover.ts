// The film's voiceover, line by line, in order, told to a seller about their own best-seller. `caption` is burned in on
// screen; `spoken` is what ElevenLabs reads, spelling out how to say "Copacker", the numbers and the acronyms. Both
// have the same number of words, so captions can follow the take word by word.
export const voiceover = {
  bestSeller: {
    caption: "This is your best-seller.",
    spoken: "This is your best-seller."
  },
  sells: {
    caption: "It sells 61 a day.",
    spoken: "It sells sixty-one a day."
  },
  gone: {
    caption: "In 18 days, it’s gone.",
    spoken: "In eighteen days, it’s gone."
  },
  restock: {
    caption: "But restocking takes 60 days.",
    spoken: "But restocking takes sixty days."
  },
  late: {
    caption: "You needed to reorder six weeks ago.",
    spoken: "You needed to reorder six weeks ago."
  },
  told: {
    caption: "Copacker would have told you.",
    spoken: "Co-packer would have told you."
  },
  connect: {
    caption: "Connect Amazon, Shopify and eBay, and it tracks every unit you sell.",
    spoken: "Connect Amazon, Shopify and eBay, and it tracks every unit you sell."
  },
  forecast: {
    caption: "It knows the day you’ll run out, the day to reorder, and exactly how many.",
    spoken: "It knows the day you’ll run out, the day to reorder, and exactly how many."
  },
  lost: {
    caption: "Miss that day, and you’ll see what it costs you, right before the holidays.",
    spoken: "Miss that day, and you’ll see what it costs you, right before the holidays."
  },
  order: {
    caption: "One click writes the order. One more sends it to your supplier.",
    spoken: "One click writes the order. One more sends it to your supplier."
  },
  packing: {
    caption: "They pack it, and fill in the packing list for you.",
    spoken: "They pack it, and fill in the packing list for you."
  },
  amazon: {
    caption: "Selling on Amazon? Copacker creates the shipment, and makes every label.",
    spoken: "Selling on Amazon? Co-packer creates the shipment, and makes every label."
  },
  split: {
    caption: "Some to FBA, some to AWD, the rest near the factory.",
    spoken: "Some to F.B.A., some to A.W.D., the rest near the factory."
  },
  voyage: {
    caption: "Then it ships, and your supplier, forwarder and warehouse all work from the same order.",
    spoken: "Then it ships, and your supplier, forwarder and warehouse all work from the same order."
  },
  updates: {
    caption: "No more emails asking where it is.",
    spoken: "No more emails asking where it is."
  },
  profit: {
    caption: "And when it sells, you see what it cost, and what you kept.",
    spoken: "And when it sells, you see what it cost, and what you kept."
  },
  agents: {
    caption:
      "Or ask your agent. Connect Claude, ChatGPT or any other over MCP, and it can plan, order and ship for you.",
    spoken:
      "Or ask your agent. Connect Claude, ChatGPT or any other over M.C.P., and it can plan, order and ship for you."
  },
  stocked: {
    caption: "61 a day, and still in stock.",
    spoken: "Sixty-one a day, and still in stock."
  },
  end: {
    caption: "Copacker. Restocking, handled.",
    spoken: "Co-packer. Restocking, handled."
  }
} as const

export type Line = keyof typeof voiceover
export const isLine = (id: string): id is Line => id in voiceover
