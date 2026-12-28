import { useClipboard } from "@mantine/hooks"
import { useState } from "react"
import { useTranslations } from "use-intl"
import { cn } from "@/lib/utils"
import { CopyButton } from "./copy-button"
import { type Setup, setups } from "./setups"
import { focusLine, select, subTitle } from "./site-styles"
import { usePageIdle } from "./use-page-idle"

// How agents and scripts reach Copacker: pick an MCP client and its own setup shows, ready to copy (./setups); and the
// CLI's commands.

const box =
  "flex min-w-0 flex-col rounded-[20px] bg-[#26282b] p-7 max-[861px]:px-4 max-[861px]:pt-[22px] max-[861px]:pb-4"
const terminal =
  "mt-auto h-[216px] flex-none overflow-hidden rounded-2xl bg-(--ink) text-base tracking-[-0.02em] px-[18px] pt-4 pb-[18px] max-[861px]:p-3.5"
const bar = "mb-3.5 flex items-center gap-3 leading-[1.3] font-medium max-[861px]:gap-2"
const code = "font-mono font-medium"

function Words({ topic, title, text }: { topic: string; title: string; text: string }) {
  return (
    <>
      <p className="mb-3 text-base font-medium text-[#b6bac0]">{topic}</p>
      <h3 className={subTitle}>{title}</h3>
      <p className="mt-2 mb-6 max-w-[34em] leading-[1.48] text-pretty text-[#d3d6da]">{text}</p>
    </>
  )
}

function McpSetup() {
  const t = useTranslations("marketing.connect")
  const [chosen, setChosen] = useState(setups[0]?.name ?? "")
  const clipboard = useClipboard({ timeout: 1600 })
  const setup = setups.find(({ name }) => name === chosen)
  const title = ({ name, any }: Setup) => (any ? t("anyClient") : name)
  if (!setup) {
    return null
  }
  return (
    <article className={box}>
      <Words topic="Model Context Protocol" title={t("title")} text={t("text")} />
      <div className={terminal}>
        <div className={bar}>
          <label htmlFor="mcp-client" className="max-[351px]:sr-only">
            {t("preview")}
          </label>
          <select
            id="mcp-client"
            value={chosen}
            onChange={(event) => {
              setChosen(event.target.value)
              clipboard.reset()
            }}
            className={cn(
              select,
              focusLine,
              "min-h-11 min-w-0 rounded-xl bg-white py-1.5 ps-3.5 text-[17px] text-(--ink) max-[861px]:flex-1"
            )}
          >
            {setups.map((entry) => (
              <option key={entry.name} value={entry.name}>
                {title(entry)}
              </option>
            ))}
          </select>
          <CopyButton
            label={t("copySetup")}
            copied={clipboard.copied}
            onCopy={() => clipboard.copy(setup.code)}
            className="ms-auto"
          />
        </div>
        <p className="text-[17px] leading-[1.4] text-[#c9cdd2]">
          {typeof setup.where === "string" ? setup.where : t(`where.${setup.where.place}`)}
        </p>
        <pre
          dir="ltr"
          aria-label={t("setupFor", { client: title(setup) })}
          // The longer setups scroll, so it takes focus for the keyboard to scroll it.
          // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
          tabIndex={0}
          className={cn(
            code,
            focusLine,
            "mt-2 h-[94px] overflow-auto text-[15px] leading-normal [overflow-wrap:anywhere] whitespace-pre-wrap"
          )}
        >
          {setup.code}
        </pre>
      </div>
    </article>
  )
}

function CliCommands({ title, text, commands }: { title: string; text: string; commands: string[] }) {
  const t = useTranslations("marketing.connect")
  const clipboard = useClipboard({ timeout: 1600 })
  return (
    <article className={box}>
      <Words topic={t("cli")} title={title} text={text} />
      <div className={cn(terminal, "max-[861px]:h-auto max-[861px]:min-h-[170px]")}>
        <div className={bar}>
          <span>{t("shell")}</span>
          <CopyButton
            label={t("copyCommands")}
            copied={clipboard.copied}
            onCopy={() => clipboard.copy(commands.join("\n"))}
            className="ms-auto"
          />
        </div>
        {commands.map((command) => (
          <p
            key={command}
            dir="ltr"
            className={cn(code, "leading-[1.8] [overflow-wrap:anywhere] max-[861px]:text-[15px]")}
          >
            <span aria-hidden className="me-[0.4em] text-[#ff8460] select-none">
              ${" "}
            </span>
            {command}
          </p>
        ))}
      </div>
    </article>
  )
}

export function AgentTools({ cli }: { cli: React.ComponentProps<typeof CliCommands> }) {
  // The code is set in Geist Mono, which is fetched only once the page is idle, through a preload: this is far down the
  // page, and the font would otherwise load with the page's first paint. Until then the code uses the computer's own
  // monospace. The code is all ASCII.
  const idle = usePageIdle({ family: "Geist Mono", text: "a" })
  return (
    <div
      className={cn(
        "mt-[clamp(40px,4.6vw,64px)] grid grid-cols-2 gap-4 max-[1081px]:grid-cols-[minmax(0,1fr)]",
        !idle && "[--font-geist-mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace]"
      )}
    >
      <McpSetup />
      <CliCommands {...cli} />
    </div>
  )
}
