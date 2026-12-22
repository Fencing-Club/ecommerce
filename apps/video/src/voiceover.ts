// The film's voiceover, line by line, in order, told to a seller about their own best-seller. `caption` is burned in on
// screen; `spoken` is what ElevenLabs reads, with the numbers spelled out. Both have the same number of words, so
// captions can follow the read word by word.
export const voiceover = {
  bestSeller: {
    caption: "Say this water bottle is your best-seller.",
    spoken: "Say this water bottle is your best-seller."
  },
  sells: {
    caption: "You sell 61 a day across your website and Amazon, so the stock you have left will be gone in 18 days.",
    spoken:
      "You sell sixty-one a day across your website and Amazon, so the stock you have left will be gone in eighteen days."
  },
  restock: {
    caption:
      "Getting more takes 60 days, though: 25 for your supplier to make them, and another 35 for your freight forwarder to ship them to you.",
    spoken:
      "Getting more takes sixty days, though: twenty-five for your supplier to make them, and another thirty-five for your freight forwarder to ship them to you."
  },
  late: {
    caption: "To stay in stock, you needed to reorder six weeks ago.",
    spoken: "To stay in stock, you needed to reorder six weeks ago."
  },
  told: {
    caption: "Copacker tells you while there’s still time.",
    spoken: "Copacker tells you while there’s still time."
  },
  connect: {
    caption:
      "Connect your Amazon, Shopify and eBay stores, and it tracks every unit you sell and every unit you have left.",
    spoken:
      "Connect your Amazon, Shopify and eBay stores, and it tracks every unit you sell and every unit you have left."
  },
  forecast: {
    caption: "From your sales, it works out when you’ll run out, when you need to reorder, and how many to buy.",
    spoken: "From your sales, it works out when you’ll run out, when you need to reorder, and how many to buy."
  },
  lost: {
    caption:
      "It also shows what you’d lose in sales by ordering late, so you don’t sell out right before the holidays.",
    spoken: "It also shows what you’d lose in sales by ordering late, so you don’t sell out right before the holidays."
  },
  order: {
    caption: "When it’s time, Copacker writes the purchase order, and you send it to your supplier in one click.",
    spoken: "When it’s time, Copacker writes the purchase order, and you send it to your supplier in one click."
  },
  packing: {
    caption: "They fill in the packing list as they pack your order, so you don’t have to chase them for it.",
    spoken: "They fill in the packing list as they pack your order, so you don’t have to chase them for it."
  },
  amazon: {
    caption:
      "If your stock is going to Amazon, Copacker checks that every carton meets Amazon’s requirements for FBA or AWD, then creates the shipment and makes every label.",
    spoken:
      "If your stock is going to Amazon, Copacker checks that every carton meets Amazon’s requirements for FBA or AWD, then creates the shipment and makes every label."
  },
  split: {
    caption:
      "You can send some to FBA to sell right away, and keep the rest in Amazon’s bulk storage until you need it.",
    spoken: "You can send some to FBA to sell right away, and keep the rest in Amazon’s bulk storage until you need it."
  },
  voyage: {
    caption:
      "While your order is at sea, you, your supplier and your freight forwarder all see the same updates, so nobody has to email around asking where it is.",
    spoken:
      "While your order is at sea, you, your supplier and your freight forwarder all see the same updates, so nobody has to email around asking where it is."
  },
  profit: {
    caption: "And when those bottles sell, you see what you made after product costs, Amazon fees, ads and freight.",
    spoken: "And when those bottles sell, you see what you made after product costs, Amazon fees, ads and freight."
  },
  agents: {
    caption: "You can also leave all of this to an AI agent, like Claude or ChatGPT.",
    spoken: "You can also leave all of this to an AI agent, like Claude or ChatGPT."
  },
  asked: {
    caption:
      "Ask it to reorder anything that’s about to run out, and it plans the order, sends it to your supplier and sets up the shipment.",
    spoken:
      "Ask it to reorder anything that’s about to run out, and it plans the order, sends it to your supplier and sets up the shipment."
  },
  stocked: {
    caption: "So your best-seller stays in stock, without you keeping track of it all.",
    spoken: "So your best-seller stays in stock, without you keeping track of it all."
  },
  end: {
    caption: "That’s Copacker. Join the waitlist at copacker.ai.",
    spoken: "That’s Copacker. Join the waitlist at copacker.ai."
  }
} as const

export type Line = keyof typeof voiceover
export const isLine = (id: string): id is Line => id in voiceover
