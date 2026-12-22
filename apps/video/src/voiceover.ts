// The film's voiceover, line by line, in order, told to a seller about their own products. `caption` is burned in on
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
  hundreds: {
    caption:
      "And that’s just one product. If you sell hundreds, each one runs out on its own date, and takes its own time to restock.",
    spoken:
      "And that’s just one product. If you sell hundreds, each one runs out on its own date, and takes its own time to restock."
  },
  told: {
    caption: "Copacker keeps track of all of them, and tells you what to reorder while there’s still time.",
    spoken: "Copacker keeps track of all of them, and tells you what to reorder while there’s still time."
  },
  connect: {
    caption:
      "Connect your Amazon, Shopify and eBay stores, and it tracks every unit you sell and every unit you have left.",
    spoken:
      "Connect your Amazon, Shopify and eBay stores, and it tracks every unit you sell and every unit you have left."
  },
  forecast: {
    caption: "For every product, it works out when you’ll run out, when you need to reorder, and how many to buy.",
    spoken: "For every product, it works out when you’ll run out, when you need to reorder, and how many to buy."
  },
  lost: {
    caption:
      "It also shows what you’d lose in sales by ordering late, so you don’t sell out right before the holidays.",
    spoken: "It also shows what you’d lose in sales by ordering late, so you don’t sell out right before the holidays."
  },
  order: {
    caption:
      "When it’s time, Copacker puts everything you need from a supplier on one purchase order, and you send it in one click.",
    spoken:
      "When it’s time, Copacker puts everything you need from a supplier on one purchase order, and you send it in one click."
  },
  amazon: {
    caption:
      "If it’s going to Amazon, Copacker sets up the shipment, and checks that your products can be packed the way FBA, AWD and GWD require.",
    spoken:
      "If it’s going to Amazon, Copacker sets up the shipment, and checks that your products can be packed the way FBA, AWD and GWD require."
  },
  rules: {
    caption:
      "AWD won’t take two SKUs in one carton, GWD won’t take oversize items yet, and all three limit a carton’s size, its weight and how many units it holds.",
    spoken:
      "AWD won’t take two SKUs in one carton, GWD won’t take oversize items yet, and all three limit a carton’s size, its weight and how many units it holds."
  },
  packing: {
    caption:
      "Then, as your supplier packs, they fill in the packing list, and Copacker double-checks every carton before making the labels.",
    spoken:
      "Then, as your supplier packs, they fill in the packing list, and Copacker double-checks every carton before making the labels."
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
    caption: "And when it all sells, you see what you made after product costs, Amazon fees, ads and freight.",
    spoken: "And when it all sells, you see what you made after product costs, Amazon fees, ads and freight."
  },
  agents: {
    caption: "You can also leave all of this to an AI agent, like Claude or ChatGPT.",
    spoken: "You can also leave all of this to an AI agent, like Claude or ChatGPT."
  },
  asked: {
    caption:
      "Ask it to reorder anything that’s about to run out, and it plans the orders, sends them to your suppliers and sets up the shipments.",
    spoken:
      "Ask it to reorder anything that’s about to run out, and it plans the orders, sends them to your suppliers and sets up the shipments."
  },
  stocked: {
    caption: "So everything you sell stays in stock, and the more products you have, the more work Copacker saves you.",
    spoken: "So everything you sell stays in stock, and the more products you have, the more work Copacker saves you."
  },
  end: {
    caption: "That’s Copacker. Join the waitlist at copacker.ai.",
    spoken: "That’s Copacker. Join the waitlist at copacker.ai."
  }
} as const

export type Line = keyof typeof voiceover
export const isLine = (id: string): id is Line => id in voiceover
