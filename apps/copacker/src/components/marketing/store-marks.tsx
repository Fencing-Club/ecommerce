import { useTranslations } from "use-intl"
import { cn } from "@/lib/utils"

// The stores people sell on, drawn small: full names in one ink for the row under the hero, and each in its own colors
// where a number belongs to it.

export type SalesChannel = "amazon" | "shopify" | "ebay"
export const channelNames: Record<SalesChannel, string> = { amazon: "Amazon", shopify: "Shopify", ebay: "eBay" }

const smile =
  "M1.686-1.334q17.177 8.834 35.064 8.834 17.913 0 36.608-8.856 .27-.127 .568-.142 .298-.015 .579 .085 .28 .101 .502 .301 .221 .2 .349 .47 .127 .27 .142 .568 .015 .298-.085 .579-.101 .28-.301 .502-.2 .221-.47 .349-19.305 9.144-37.892 9.144-18.613 0-36.436-9.166-.265-.137-.458-.364-.193-.228-.284-.512-.091-.284-.067-.581 .025-.298 .161-.563 .137-.265 .364-.458 .228-.193 .512-.284 .284-.091 .581-.067 .298 .025 .563 .161zM69-1.5h6q.298 0 .574 .114 .276 .114 .487 .325 .211 .211 .325 .487 .114 .276 .114 .574 0 .037-.002 .074-.002 .037-.005 .074-.004 .037-.009 .073-.006 .037-.013 .073l-1 5q-.059 .293-.225 .541-.166 .248-.414 .413-.248 .166-.541 .223-.293 .058-.585 0-.293-.059-.541-.225-.248-.166-.413-.414-.166-.248-.223-.541-.058-.293 0-.585l1-5 1.471 .294v1.5h-6q-.298 0-.574-.114-.276-.114-.487-.325-.211-.211-.325-.487-.114-.276-.114-.574 0-.298 .114-.574 .114-.276 .325-.487 .211-.211 .487-.325 .276-.114 .574-.114z"
const bag =
  "M30.738 8.279c0 0 0-.186-.092-.279-.092-.093-.184-.093-.184-.093l-3.139-.186-1.938-1.954c-.093-.093-.185-.093-.277-.093l-1.662 33.582 11.631-2.512zM23.815 5.488l-.83 .279c-.554-1.488-1.2-2.604-2.123-3.255-.647-.465-1.385-.652-2.124-.559l-.553-.558c-.831-.651-1.939-.837-3.323-.279-3.97 1.396-5.631 6.605-6.277 9.117l-3.508 1.023c0 0-.831 .186-1.015 .465-.185 .279-.277 .93-.277 .93l-2.954 22.605 21.784 4.093 1.662-33.768c-.185-.186-.369-.093-.462-.093M18.554 7.07l-3.785 1.209c.462-1.953 1.477-4 3.323-4.744 .37 .93 .462 2.325 .462 3.535M15.323 2.233q1.246-.419 1.939 0c-2.493 1.116-3.6 4-4.062 6.418l-3.046 .93c.646-2.325 2.123-6.232 5.169-7.348M17.446 18.884c-.184-.093-.369-.186-.646-.279-.277-.093-.462-.186-.738-.279-.277-.093-.554-.093-.924-.186h-1.015c-.277 0-.554 .093-.831 .186-.277 .093-.461 .186-.646 .372-.184 .186-.277 .372-.369 .558-.092 .186-.185 .465-.185 .651 0 .186 0 .372 .093 .558l.277 .558 .553 .558c.185 .186 .462 .372 .739 .559 .461 .279 .831 .558 1.292 .93 .462 .372 .831 .744 1.108 1.209 .369 .465 .646 .93 .831 1.581q.277 .838 .277 1.954c-.093 1.116-.277 2.139-.739 2.977-.369 .837-1.015 1.488-1.661 1.953-.647 .465-1.477 .744-2.308 .837-.831 .093-1.754 .093-2.585-.186-.461-.093-.831-.279-1.2-.372l-1.107-.558c-.277-.186-.647-.372-.831-.558-.277-.186-.462-.372-.646-.651l1.015-3.349c.185 .186 .369 .279 .646 .465 .277 .186 .554 .372 .831 .465 .277 .186 .646 .279 .923 .465 .369 .093 .646 .186 1.015 .279h.739c.184-.093 .461-.186 .554-.279 .184-.093 .277-.279 .369-.465 .092-.186 .092-.372 .185-.651 0-.186 0-.465-.093-.651-.092-.186-.184-.372-.277-.651-.092-.186-.277-.372-.554-.651-.184-.186-.461-.466-.83-.652-.37-.279-.739-.558-1.108-.93-.277-.372-.646-.651-.831-1.116-.184-.372-.369-.837-.554-1.302-.092-.466-.184-.931-.184-1.489 0-.93 .184-1.674 .554-2.418 .277-.745 .738-1.396 1.292-2.047 .554-.558 1.2-1.116 2.031-1.488 .83-.372 1.661-.651 2.677-.838 .461-.093 .923-.093 1.292-.093 .461 0 .831 0 1.2 .093 .369 .094 .738 .094 1.015 .187l.831 .279zM19.846 6.698v-.465c0-1.21-.184-2.233-.461-2.977q.415 0 .83 .279c.739 .465 1.2 1.488 1.57 2.605z"
const spark =
  "M15.96 20.16v7.14q0 .39-.149 .75-.149 .36-.425 .636-.276 .276-.636 .425-.36 .149-.75 .149-.39 0-.75-.149-.36-.149-.636-.425-.276-.276-.425-.636-.149-.36-.149-.75v-7.14q0-.39 .149-.75 .149-.36 .425-.636 .276-.276 .636-.425 .36-.149 .75-.149 .39 0 .75 .149 .36 .149 .636 .425 .276 .276 .425 .636 .149 .36 .149 .75z M20.315 15.383l6.183 3.57q.338 .195 .575 .504 .237 .309 .338 .686 .101 .376 .05 .763-.051 .386-.245 .724-.195 .338-.505 .575-.309 .237-.686 .338-.376 .101-.763 .05-.386-.051-.724-.246l-6.183-3.57q-.338-.195-.575-.504-.238-.309-.338-.686-.101-.376-.051-.763 .051-.386 .246-.724 .195-.338 .505-.575 .309-.237 .685-.338 .377-.101 .764-.05 .386 .051 .724 .246z M18.355 9.223l6.183-3.57q.338-.195 .724-.246 .387-.051 .763 .05 .377 .101 .686 .338 .31 .237 .505 .575 .194 .338 .245 .724 .051 .387-.05 .763-.101 .377-.338 .686-.237 .309-.575 .504l-6.183 3.57q-.338 .195-.724 .246-.387 .051-.764-.05-.376-.101-.685-.338-.31-.237-.505-.575-.195-.338-.246-.724-.05-.387 .051-.763 .1-.377 .338-.686 .237-.309 .575-.504z M12.04 7.84v-7.14q0-.39 .149-.75 .149-.36 .425-.636 .276-.276 .636-.425 .36-.149 .75-.149 .39 0 .75 .149 .36 .149 .636 .425 .276 .276 .425 .636 .149 .36 .149 .75v7.14q0 .39-.149 .75-.149 .36-.425 .636-.276 .276-.636 .425-.36 .149-.75 .149-.39 0-.75-.149-.36-.149-.636-.425-.276-.276-.425-.636-.149-.36-.149-.75z M7.685 12.617l-6.183-3.57q-.338-.195-.575-.504-.237-.309-.338-.686-.101-.376-.05-.763 .051-.386 .245-.724 .195-.338 .505-.575 .309-.237 .686-.338 .376-.101 .763-.05 .386 .051 .724 .246l6.183 3.57q.338 .195 .575 .504 .238 .309 .338 .686 .101 .376 .051 .763-.051 .386-.246 .724-.195 .338-.505 .575-.309 .237-.685 .338-.377 .101-.764 .05-.386-.051-.724-.246z M9.645 18.777l-6.183 3.57q-.338 .195-.724 .246-.387 .051-.763-.05-.377-.101-.686-.338-.31-.237-.505-.575-.194-.338-.245-.724-.051-.387 .05-.763 .101-.377 .338-.686 .237-.309 .575-.504l6.183-3.57q.338-.195 .724-.246 .387-.051 .764 .05 .376 .101 .685 .338 .31 .237 .505 .575 .195 .338 .246 .724 .05 .387-.05 .763-.101 .377-.339 .686-.237 .309-.575 .504z"

function Smile({ className, color = "currentColor" }: { className?: string; color?: string }) {
  return (
    <svg viewBox="0 0 76 10" aria-hidden className={cn("absolute max-w-none", className)}>
      <path fill={color} d={smile} />
    </svg>
  )
}

function Bag({ className, color = "currentColor" }: { className?: string; color?: string }) {
  return (
    <svg viewBox="0 0 36 40" aria-hidden className={cn("flex-none", className)}>
      <path fill={color} d={bag} />
    </svg>
  )
}

function EbayLetters() {
  return (
    <>
      <span className="text-[#e53238]">e</span>
      <span className="text-[#0064d2]">b</span>
      <span className="text-[#f5af02]">a</span>
      <span className="text-[#86b817]">y</span>
    </>
  )
}

// A store's name in its own colors, on its tile in the inventory picture.
export function ChannelLogo({ channel }: { channel: SalesChannel }) {
  const shared = "h-7 whitespace-nowrap max-[861px]:h-[22px]"
  return (
    <span dir="ltr" className="block">
      <span className="sr-only">{channelNames[channel]}</span>
      <span aria-hidden className="block">
        {channel === "amazon" && (
          <span
            className={cn(
              shared,
              "relative inline-block pb-1.5 text-[24px] leading-none font-bold tracking-[-0.055em] max-[861px]:text-[19px] max-[351px]:text-[16.5px]"
            )}
          >
            amazon
            <Smile color="#ff9900" className="-bottom-[3px] left-[13%] w-[62%]" />
          </span>
        )}
        {channel === "shopify" && (
          <span
            className={cn(
              shared,
              "flex items-center gap-[5px] text-[21px] leading-none font-extrabold tracking-[-0.055em] italic max-[861px]:gap-[3px] max-[861px]:text-[15px] max-[351px]:text-[13px]"
            )}
          >
            <Bag color="#5e8e3e" className="w-[22px] max-[861px]:w-[17px] max-[351px]:w-3.5" />
            shopify
          </span>
        )}
        {channel === "ebay" && (
          <span
            className={cn(
              shared,
              "block text-[29px] leading-[0.8] font-bold tracking-[-0.07em] max-[861px]:text-[24px] max-[861px]:leading-[0.8] max-[351px]:text-[21px]"
            )}
          >
            <EbayLetters />
          </span>
        )}
      </span>
    </span>
  )
}

// A store's mark on a small tile, beside an order or a cost of its own.
export function ChannelMark({ channel, className }: { channel: SalesChannel; className?: string }) {
  return (
    <span
      aria-hidden
      dir="ltr"
      className={cn(
        "relative grid size-[34px] flex-none place-items-center rounded-[10px] bg-(--steel) leading-none",
        channel === "amazon" && "pb-2 text-[20px] leading-[0.7] font-bold",
        channel === "ebay" && "flex justify-center text-[14px] leading-none font-bold tracking-[-0.07em]",
        className
      )}
    >
      {channel === "amazon" && (
        <>
          a
          <Smile color="#ff9900" className="bottom-[7px] left-[22%] w-[56%]" />
        </>
      )}
      {channel === "shopify" && <Bag color="#5e8e3e" className="w-[18px]" />}
      {channel === "ebay" && <EbayLetters />}
    </span>
  )
}

// Where people sell with Copacker, under the hero.
export function Stores() {
  const t = useTranslations("marketing.stores")
  return (
    <div className="flex justify-center px-(--pad) pt-[26px]">
      <p className="sr-only">{t("label")}</p>
      <ul
        aria-hidden
        className="flex min-h-11 items-center gap-[clamp(20px,4vw,64px)] leading-none whitespace-nowrap max-[861px]:flex-wrap max-[861px]:justify-center max-[861px]:gap-x-[26px] max-[861px]:gap-y-3.5"
      >
        <li className="text-[15px] text-(--soft) max-[861px]:w-full max-[861px]:text-center">{t("sellAcross")}</li>
        <li dir="ltr" className="relative pb-1.5 text-[25px] font-bold tracking-[-0.055em]">
          amazon
          <Smile className="-bottom-[3px] left-[13%] w-[62%]" />
        </li>
        <li dir="ltr" className="flex items-center gap-[5px] text-[22px] font-extrabold tracking-[-0.055em] italic">
          <Bag className="w-[23px]" />
          shopify
        </li>
        <li dir="ltr" className="pb-1.5 text-[30px] leading-none font-medium tracking-[-0.07em]">
          ebay
        </li>
        <li className="flex items-center gap-2.5">
          <span dir="ltr" className="flex items-center gap-1 text-[20px] leading-none font-bold tracking-[-0.045em]">
            Walmart
            <svg viewBox="0 0 28 28" className="w-[19px] flex-none">
              <path fill="currentColor" d={spark} />
            </svg>
          </span>
          <span className="text-[15px] text-(--soft)">{t("comingSoon")}</span>
        </li>
      </ul>
    </div>
  )
}
