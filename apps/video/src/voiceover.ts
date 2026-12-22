// The film's voiceover, line by line, in order, told to a seller about their own products. `caption` is what the
// subtitles show; `spoken` is what ElevenLabs reads, with the numbers spelled out. Both have the same number of words,
// so subtitles can follow the read word by word. A line never runs across two scenes, so a scene can wait for its line.
export const voiceover = {
  bestSeller: {
    caption: "Say this water bottle is your best-seller.",
    spoken: "Say this water bottle is your best-seller."
  },
  sells: {
    caption: "You sell 61 a day across your website and Amazon.",
    spoken: "You sell sixty-one a day across your website and Amazon."
  },
  gone: {
    caption: "At that rate, the stock you have left will be gone in 18 days.",
    spoken: "At that rate, the stock you have left will be gone in eighteen days."
  },
  restock: {
    caption:
      "But getting more takes 60 days: 25 for your supplier to make them, and 35 for your freight forwarder to ship them.",
    spoken:
      "But getting more takes sixty days: twenty-five for your supplier to make them, and thirty-five for your freight forwarder to ship them."
  },
  late: {
    caption: "To stay in stock, you needed to reorder six weeks ago.",
    spoken: "To stay in stock, you needed to reorder six weeks ago."
  },
  hundreds: {
    caption: "And that’s just one product. If you sell hundreds, each one runs out on its own date.",
    spoken: "And that’s just one product. If you sell hundreds, each one runs out on its own date."
  },
  told: {
    caption: "Copacker keeps track of all of them, and tells you what to reorder while there’s still time.",
    spoken: "Copacker keeps track of all of them, and tells you what to reorder while there’s still time."
  },
  connect: {
    caption: "Connect your Amazon, Shopify and eBay stores, and it tracks what you sell and what you have left.",
    spoken: "Connect your Amazon, Shopify and eBay stores, and it tracks what you sell and what you have left."
  },
  forecast: {
    caption: "For every product, it works out when you’ll run out, when to reorder, and how many to buy.",
    spoken: "For every product, it works out when you’ll run out, when to reorder, and how many to buy."
  },
  lost: {
    caption: "It also shows what you’d lose in sales by ordering late,",
    spoken: "It also shows what you’d lose in sales by ordering late,"
  },
  holidays: {
    caption: "so you don’t sell out right before the holidays.",
    spoken: "so you don’t sell out right before the holidays."
  },
  order: {
    caption:
      "When it’s time, Copacker puts everything you need from a supplier on one purchase order, and you send it in one click.",
    spoken:
      "When it’s time, Copacker puts everything you need from a supplier on one purchase order, and you send it in one click."
  },
  amazon: {
    caption: "If it’s going to Amazon, Copacker sets up the shipment.",
    spoken: "If it’s going to Amazon, Copacker sets up the shipment."
  },
  checks: {
    caption: "Then it checks that your products can be packed the way FBA, AWD and GWD require.",
    spoken: "Then it checks that your products can be packed the way FBA, AWD and GWD require."
  },
  awd: {
    caption: "AWD won’t take two SKUs in one carton.",
    spoken: "AWD won’t take two SKUs in one carton."
  },
  gwd: {
    caption: "GWD won’t take oversize items yet.",
    spoken: "GWD won’t take oversize items yet."
  },
  limits: {
    caption: "And all three limit a carton’s size, weight and number of units.",
    spoken: "And all three limit a carton’s size, weight and number of units."
  },
  packing: {
    caption: "As your supplier packs, they fill in the packing list.",
    spoken: "As your supplier packs, they fill in the packing list."
  },
  checked: {
    caption: "Then Copacker double-checks every carton.",
    spoken: "Then Copacker double-checks every carton."
  },
  labels: {
    caption: "Once they pass, it makes the labels.",
    spoken: "Once they pass, it makes the labels."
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
  sold: {
    caption: "And when it all sells,",
    spoken: "And when it all sells,"
  },
  profit: {
    caption: "you see what you made after product costs, Amazon fees, ads and freight.",
    spoken: "you see what you made after product costs, Amazon fees, ads and freight."
  },
  agents: {
    caption: "You can also leave all of this to an AI agent, like Claude or ChatGPT.",
    spoken: "You can also leave all of this to an AI agent, like Claude or ChatGPT."
  },
  asked: {
    caption: "Ask it to reorder anything that’s about to run out.",
    spoken: "Ask it to reorder anything that’s about to run out."
  },
  does: {
    caption: "It plans the orders, sends them to your suppliers, and sets up the shipments.",
    spoken: "It plans the orders, sends them to your suppliers, and sets up the shipments."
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
