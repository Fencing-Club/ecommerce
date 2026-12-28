import { Bot } from "lucide-react"
import { useState } from "react"
import { useTranslations } from "use-intl"
import { cn } from "@/lib/utils"
import { AgentTools } from "./connect"
import { orderNumber } from "./demo"
import { useMotion } from "./motion"
import { Chip, HoldButton, PackedMark, Say, Tick } from "./parts"
import { Rings } from "./stock-sync"
import { type Message, type OrderStatus, playTalk, settled } from "./talk-motion"
import { useDir } from "./use-dir"

export type Partner = { role: string; name: string; says: string }

const box = "relative z-2 rounded-[20px] bg-[#26282b] p-4"

// An agent's name, with its icon lit while a message is on its way to or from it.
function Who({
  name,
  role,
  busy,
  children
}: {
  name: string
  role?: string
  busy: boolean
  children?: React.ReactNode
}) {
  return (
    <p className="flex items-center gap-3 leading-[1.3]">
      <span
        className={cn(
          "grid size-[42px] flex-none place-items-center rounded-[13px] transition-colors duration-350",
          busy ? "bg-(--orange)" : "bg-[#3d4045]"
        )}
      >
        <Bot aria-hidden className="size-[22px]" strokeWidth={1.75} />
      </span>
      <span>
        <span className="block text-[17px] font-medium tracking-[-0.015em]">{name}</span>
        {role && <span className="block text-[15px] text-[#b6bac0]">{role}</span>}
      </span>
      {children}
    </p>
  )
}

// Your agent on one side and your partners' on the other, working on the same order through Copacker. The motion is in
// ./talk-motion.
export function Talk({
  ask,
  steps,
  partners,
  messages
}: {
  ask: string
  steps: string[]
  partners: [Partner, Partner]
  messages: Message[]
}) {
  const t = useTranslations("marketing.agents")
  const dir = useDir()
  const [state, setState] = useState(() => settled(messages, steps.length))
  const { ref, held, toggle } = useMotion<HTMLElement>((stage) =>
    playTalk(stage, { messages, opening: t("status.new"), change: setState })
  )
  const tone = ({ settled: done }: OrderStatus) => (done ? "good" : "new")
  return (
    <figure
      ref={ref}
      aria-label={t("label")}
      dir="ltr"
      className={cn(
        "relative mt-[clamp(32px,4vw,56px)] grid grid-cols-[minmax(0,428px)_minmax(56px,1fr)_196px_minmax(56px,1fr)_minmax(0,352px)] items-center max-[1081px]:mx-auto max-[1081px]:max-w-[620px] max-[1081px]:grid-cols-[minmax(0,1fr)] max-[1081px]:gap-12",
        // What travels along the wires, which ./talk-motion makes: words where there's room, and a dot where there isn't.
        "[&_.talk-packet]:pointer-events-none [&_.talk-packet]:absolute [&_.talk-packet]:top-0 [&_.talk-packet]:left-0 [&_.talk-packet]:z-1 [&_.talk-packet]:rounded-[9px] [&_.talk-packet]:bg-[#ff7a52] [&_.talk-packet]:px-[11px] [&_.talk-packet]:py-1.5 [&_.talk-packet]:text-[15px] [&_.talk-packet]:leading-tight [&_.talk-packet]:font-medium [&_.talk-packet]:whitespace-nowrap [&_.talk-packet]:text-[#26120b] [&_.talk-packet]:will-change-transform",
        "[&_.talk-packet[data-returning=true]]:bg-white [&_.talk-packet[data-returning=true]]:text-(--ink)",
        "max-[1081px]:[&_.talk-packet]:size-3.5 max-[1081px]:[&_.talk-packet]:rounded-full max-[1081px]:[&_.talk-packet]:p-0 max-[1081px]:[&_.talk-packet]:text-[0px] max-[1081px]:[&_.talk-packet]:shadow-[0_0_0_5px_rgb(255_122_82/0.3)] max-[1081px]:[&_.talk-packet[data-returning=true]]:shadow-[0_0_0_5px_rgb(255_255_255/0.25)]"
      )}
    >
      <svg aria-hidden className="absolute inset-0 size-full overflow-visible fill-none">
        {(["yours", "first", "second"] as const).map((party) => (
          <path key={party} data-wire={party} className="stroke-[#6b7076] stroke-2" />
        ))}
        {(["yours", "first", "second"] as const).map((party) => (
          <path
            key={party}
            data-light={party}
            pathLength={1}
            strokeLinecap="round"
            className="stroke-[#ff7a52] stroke-3 opacity-0 data-[returning=true]:stroke-white"
          />
        ))}
      </svg>
      <article data-party="yours" dir={dir} className={cn(box, "col-start-1")}>
        <Who name={t("yours")} busy={state.busy === "yours"}>
          <HoldButton
            held={held}
            onToggle={toggle}
            className="-my-1 ms-auto -me-1 text-[#b6bac0] hover:bg-[#3d4045] hover:text-white"
          />
        </Who>
        <p className="ms-auto mt-4 mb-2 w-fit max-w-[22em] rounded-[14px] rounded-ee-[4px] bg-[#3d4045] px-4 py-3 leading-[1.4]">
          {ask}
        </p>
        <ul className="grid gap-3 rounded-[14px] rounded-ss-[4px] bg-white px-5 py-[18px] text-(--ink)">
          {steps.map((step, index) => {
            const done = state.steps[index]
            return (
              <li
                key={step}
                className={cn("flex items-center gap-2.5 transition-colors duration-450", !done && "text-[#6b6e73]")}
              >
                <span
                  className={cn("size-[18px] flex-none rounded-[5px]", !done && "shadow-[inset_0_0_0_2px_#b4babf]")}
                >
                  <Tick className={cn("block transition-transform duration-500 ease-(--out)", !done && "scale-0")} />
                </span>
                {step}
              </li>
            )
          })}
        </ul>
      </article>
      <div className="relative z-2 col-start-3 grid justify-items-center gap-3 max-[1081px]:col-start-1 max-[1081px]:grid-cols-[72px_minmax(0,1fr)] max-[1081px]:items-center">
        <div
          data-hub=""
          className="relative grid aspect-square w-[124px] place-items-center rounded-[26%] bg-(--orange) text-white max-[1081px]:w-18"
        >
          <Rings />
          <PackedMark className="w-[62%]" />
        </div>
        <p
          dir={dir}
          className="grid w-full justify-items-center gap-0.5 rounded-2xl bg-white px-3 pt-3.5 pb-4 leading-[1.35] text-(--ink) max-[1081px]:grid-cols-[1fr_auto] max-[1081px]:justify-items-start max-[1081px]:px-3.5 max-[1081px]:py-3"
        >
          <span className="text-[20px] font-medium tracking-[-0.03em]">{orderNumber}</span>
          <span className="text-[15px] text-(--soft)">{t("bottles", { count: 1200 })}</span>
          <Chip
            // A new status takes the old one's place.
            key={state.status.text}
            tone={tone(state.status)}
            className="mt-2 motion-safe:animate-in motion-safe:duration-500 motion-safe:ease-(--out) motion-safe:fade-in motion-safe:zoom-in-80 max-[1081px]:col-start-2 max-[1081px]:row-span-2 max-[1081px]:row-start-1 max-[1081px]:mt-0 max-[1081px]:self-center max-[861px]:whitespace-normal"
          >
            {state.status.text}
          </Chip>
        </p>
      </div>
      <ul className="col-start-5 grid gap-9 max-[1081px]:col-start-1 max-[1081px]:ms-16 max-[1081px]:gap-3.5">
        {partners.map(({ role, name, says }, index) => {
          const party = index === 0 ? "first" : "second"
          return (
            <li key={name} data-party={party} dir={dir} className={box}>
              <Who name={t("partner", { role })} role={name} busy={state.busy === party} />
              <p
                className={cn(
                  "mt-3.5 rounded-[14px] rounded-ss-[4px] px-4 py-3 leading-[1.4] transition-colors duration-450",
                  state.says[party] ? "bg-white text-(--ink)" : "bg-[#34373b] text-transparent"
                )}
              >
                {says}
              </p>
            </li>
          )
        })}
      </ul>
    </figure>
  )
}

// Agents working on an order together, then how to connect yours.
export function Agents({
  title,
  text,
  talk,
  cli
}: {
  title: string
  text: string
  talk: React.ComponentProps<typeof Talk>
  cli: React.ComponentProps<typeof AgentTools>["cli"]
}) {
  const t = useTranslations("marketing.topics")
  return (
    <section
      id="mcp"
      aria-labelledby="mcp-title"
      className="mx-(--gap) mt-(--space) scroll-mt-18 rounded-(--r) bg-(--ink) px-(--inset) py-[clamp(48px,5.6vw,84px)] text-white [--focus:white] max-[861px]:scroll-mt-16 max-[861px]:px-3.5 max-[861px]:pt-11 max-[861px]:pb-3.5"
    >
      <Say id="mcp" topic={t("mcp")} title={title} text={[text]} tone="dark" />
      <Talk {...talk} />
      <AgentTools cli={cli} />
    </section>
  )
}
