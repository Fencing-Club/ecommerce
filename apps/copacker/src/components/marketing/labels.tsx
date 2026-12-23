import { cn } from "@/lib/utils"
import { Barcode } from "./barcode"
import { orderNumber, people, productName } from "./demo"

// The labels a carton and its bottles wear, as Copacker prints them. Labels are in English everywhere: that's what
// Amazon scans and what the warnings must say. They're a picture; the list beside them names each one.

const label = "rounded-[3px] bg-white p-3 text-[10.5px] tracking-normal max-[861px]:p-2 max-[861px]:text-[7.5px]"
const code = "block text-center font-mono text-[9.5px] tracking-[-0.01em] max-[861px]:text-[6.5px]"
const bars = "my-2 mb-[5px] h-10 w-full"

function Warning({ title, text, className }: { title: string; text: string; className: string }) {
  return (
    <div
      className={cn(
        label,
        "px-2 pt-[7px] pb-2 text-[8.5px] leading-[1.3] max-[861px]:px-1.5 max-[861px]:pt-[5px] max-[861px]:pb-1.5 max-[861px]:text-[6.5px]",
        className
      )}
    >
      <p className="flex items-center gap-1.5 text-[10.5px] leading-[1.1] font-bold tracking-[-0.02em] max-[861px]:gap-1 max-[861px]:text-[7.5px]">
        <svg viewBox="0 0 26 23" className="w-[17px] flex-none max-[861px]:w-3">
          <path fill="currentColor" fillRule="evenodd" d="M13 0 26 23H0zM11.8 8v7.6h2.4V8zM11.8 17.4v2.4h2.4v-2.4z" />
        </svg>
        {title}
      </p>
      <p className="mt-[5px]">{text}</p>
    </div>
  )
}

function ShippingLabel({
  piece,
  from,
  id,
  seed,
  large
}: {
  piece: string
  from: [string, string]
  id: string
  seed: number
  large?: boolean
}) {
  return (
    <div
      className={cn(
        label,
        large
          ? "w-[38%] p-4 text-[12px] leading-[1.35] max-[861px]:p-2.5 max-[861px]:text-[8.5px]"
          : "w-[32%] leading-[1.35]"
      )}
    >
      <p className="flex justify-between gap-2">
        <span
          className={cn(
            "text-[26px] leading-none font-bold tracking-[-0.05em] max-[861px]:text-[18px]",
            large && "text-[36px] leading-none max-[861px]:text-[24px]"
          )}
        >
          FBA
        </span>
        <span className="text-end">
          {orderNumber}
          <br />
          {piece}
        </span>
      </p>
      <p className="mt-2">
        {from[0]}
        <br />
        {from[1]}
      </p>
      <Barcode width={large ? 190 : 170} seed={seed} className={cn(bars, large && "h-[78px] max-[861px]:h-14")} />
      <span className={code}>{id}</span>
    </div>
  )
}

export function PrintedLabels() {
  return (
    <div
      aria-hidden
      dir="ltr"
      lang="en"
      className="flex min-h-[282px] items-end justify-center gap-3.5 pt-1.5 pb-6 max-[1081px]:mx-auto max-[1081px]:max-w-[560px] max-[861px]:min-h-0 max-[861px]:gap-2 max-[351px]:[zoom:0.82]"
    >
      <div className="grid w-[27%] gap-2">
        <Warning
          title="Choking hazard"
          text="Small parts. Not for children under 3 years."
          className="shadow-[inset_0_0_0_2px_var(--ink)]"
        />
        <Warning
          title="Suffocation warning"
          text="Keep this bag away from babies and children."
          className="bg-amber-300"
        />
        <div className={cn(label, "p-[9px] leading-[1.35] max-[861px]:p-[7px]")}>
          <Barcode width={120} seed={91} className={cn(bars, "mt-0 h-7")} />
          <span className={code}>X0045TQ7LP</span>
          <span className="block font-medium">{productName}</span>
          <span className="block font-medium">New</span>
        </div>
      </div>
      <ShippingLabel
        piece="Carton 1 of 75"
        from={[people.supplier, "Shenzhen, China"]}
        id="FBA18ABCD123U000001"
        seed={77}
      />
      <ShippingLabel
        piece="Pallet 1 of 3"
        from={[people.seller, "c/o Amazon FBA"]}
        id="FBA18ABCD123P000001"
        seed={53}
        large
      />
    </div>
  )
}
