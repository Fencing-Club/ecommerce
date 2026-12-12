import { definePreview, defineTemplate, liquidValue } from "@repo/shopify-emails"
import { EmailDocument } from "../components/EmailDocument.tsx"
import { MarketingFooter } from "../components/EmailFooter.tsx"
import { EmailHeader } from "../components/EmailHeader.tsx"
import { MarketingHero } from "../components/MarketingHero.tsx"
import { FeaturedProduct } from "../components/ProductFeature.tsx"
import { SupportBand } from "../components/SupportBand.tsx"

const shot = (photo: string, width: number, height: number) =>
  `https://images.unsplash.com/${photo}?crop=entropy&cs=tinysrgb&fit=crop&fm=jpg&h=${height}&q=80&w=${width}`

export const backInStock = defineTemplate({
  id: "marketing_back_in_stock",
  subject: () => "It’s back: the Elite FIE 1600N Mask",
  render: (vars) => (
    <EmailDocument preview="The Elite FIE 1600N Mask is available again." title="Back in stock">
      <EmailHeader eyebrow="BACK IN STOCK" />
      <MarketingHero
        chip="BACK IN STOCK"
        chipTone="positive"
        headline="It’s back."
        lead="The gear you had your eye on is available again."
      >
        <FeaturedProduct
          action="Buy it now"
          facts={["Size Large"]}
          href="https://fencing.club/products/elite-fie-1600n-mask"
          image={shot("photo-1648500128138-53b62cbb1cf8", 1024, 520)}
          price="$189"
          tag="MASKS / SABRE"
          title="Elite FIE 1600N Mask"
          urgency="Only 8 left."
        />
      </MarketingHero>
      <SupportBand flush>
        Not quite what you were after? Tell us what you fence and we’ll let you know the moment it lands.
      </SupportBand>
      <MarketingFooter
        fine="You’re receiving this because you asked to be told when this item came back."
        flush
        shop={vars.shop}
        unsubscribeUrl={liquidValue(vars.unsubscribe_url)}
      />
    </EmailDocument>
  )
})

export default definePreview(backInStock)
