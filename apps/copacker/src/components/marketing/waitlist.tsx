import { useEffect, useRef, useState } from "react"
import { useTranslations } from "use-intl"
import { cn } from "@/lib/utils"
import { type WaitlistRole, waitlistRoles } from "@/lib/waitlist"
import { cta, field, focusLine, heading } from "./site-styles"
import { WaitlistScene } from "./waitlist-scene"

const box =
  "mt-[clamp(28px,2.8vw,40px)] rounded-[22px] bg-white p-6 text-(--ink) [--focus:var(--ink)] max-[861px]:mt-[26px] max-[861px]:p-[18px]"

// Takes the form's place once it's sent, and its focus with it, so the confirmation is read out rather than lost.
function Joined({ email }: { email: string }) {
  const t = useTranslations("marketing.waitlist")
  const ref = useRef<HTMLOutputElement>(null)
  useEffect(() => ref.current?.focus({ preventScroll: true }), [])
  return (
    <output
      ref={ref}
      tabIndex={-1}
      className={cn(box, "grid min-h-[284px] content-center outline-none max-[861px]:min-h-0 max-[861px]:py-8")}
    >
      <span className="text-[36px] leading-[1.1] font-medium tracking-[-0.045em] max-[861px]:text-[32px]">
        {t("joined")}
      </span>
      <span className="mt-3 text-[18px] text-balance text-(--soft) [overflow-wrap:anywhere]">
        {t("joinedText", { email })}
      </span>
    </output>
  )
}

// The page's close, and the one thing to do on it: join the waitlist. Beside the form, a pallet waits for its last
// carton, addressed to whoever is typing; joining puts it in its place (./waitlist-scene).
export function Waitlist({ suggested }: { suggested: WaitlistRole }) {
  const t = useTranslations("marketing.waitlist")
  const [role, setRole] = useState(suggested)
  const [email, setEmail] = useState("")
  const [state, setState] = useState<"idle" | "sending" | "joined">("idle")
  const [problem, setProblem] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const address = email.trim()
    if (!address || !input.current?.validity.valid) {
      setProblem(t("enterEmail"))
      input.current?.focus()
      return
    }
    const website = new FormData(event.currentTarget).get("website")
    setProblem(null)
    setState("sending")
    const response = await fetch("/api/mailing-list", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: address, role, website })
    }).catch(() => null)
    if (response?.ok) {
      setState("joined")
      return
    }
    const body: unknown = await response?.json().catch(() => null)
    setProblem(
      typeof body === "object" && body && "error" in body && typeof body.error === "string" ? body.error : t("failed")
    )
    setState("idle")
  }
  return (
    <section
      id="join"
      aria-labelledby="join-title"
      className="relative isolate mx-(--gap) mb-(--gap) grid min-h-[clamp(660px,calc(100svh-96px),800px)] scroll-mt-18 items-center overflow-hidden rounded-(--r) bg-(--orange) px-(--inset) py-[clamp(44px,5vw,80px)] text-white [--focus:white] max-[861px]:min-h-0 max-[861px]:scroll-mt-16 max-[861px]:px-3.5 max-[861px]:pt-12 max-[861px]:pb-[430px]"
    >
      <WaitlistScene email={email.trim()} role={role} joined={state === "joined"} />
      <div data-signup="" className="w-[min(100%,600px)] min-[861px]:max-[1181px]:w-1/2 max-[861px]:w-full">
        <h2
          id="join-title"
          className={cn(
            heading,
            "text-[clamp(60px,7.5vw,112px)] leading-[0.94] tracking-[-0.06em] max-[1181px]:text-[7.6vw] max-[861px]:text-[min(17.5vw,88px)]"
          )}
        >
          {t("title")}
        </h2>
        <p className="mt-6 max-w-[21em] text-[24px] leading-[1.35] tracking-[-0.02em] text-pretty max-[861px]:mt-[18px]">
          {t("text")}
        </p>
        {state === "joined" ? (
          <Joined email={email.trim()} />
        ) : (
          <form
            onSubmit={submit}
            noValidate
            className={cn(
              box,
              "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2.5 gap-y-5 max-[1181px]:grid-cols-[minmax(0,1fr)] max-[861px]:grid-cols-[minmax(0,1fr)_auto] max-[601px]:grid-cols-[minmax(0,1fr)] max-[601px]:gap-y-[18px]"
            )}
          >
            <fieldset className="col-span-full min-w-0">
              <legend className="mb-2 text-base font-medium">{t("role")}</legend>
              <div className="grid grid-cols-2 rounded-[13px] bg-[#d6dcdf] p-[3px]">
                {waitlistRoles.map((value) => (
                  <label
                    key={value}
                    className="grid min-h-11 cursor-pointer place-items-center rounded-[10px] text-[17px] font-medium has-checked:bg-white has-checked:shadow-[0_1px_2px_rgb(23_24_26/0.16)] has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--orange) has-focus-visible:outline-solid"
                  >
                    <input
                      type="radio"
                      name="role"
                      value={value}
                      checked={role === value}
                      onChange={() => setRole(value)}
                      className="sr-only"
                    />
                    {t(`roles.${value}`)}
                  </label>
                ))}
              </div>
            </fieldset>
            <div>
              <label htmlFor="waitlist-email" className="mb-2 block text-base font-medium">
                {t("email")}
              </label>
              <input
                ref={input}
                id="waitlist-email"
                name="email"
                type="email"
                required
                autoComplete="email"
                placeholder={t("placeholder")}
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value)
                  if (event.target.validity.valid) {
                    setProblem(null)
                  }
                }}
                aria-invalid={problem ? true : undefined}
                aria-describedby={problem ? "waitlist-problem" : undefined}
                className={cn(field, "min-h-14 text-[18px]")}
              />
              <p
                id="waitlist-problem"
                role="alert"
                className={cn("text-base font-medium text-[#b3200a]", problem && "mt-1.5")}
              >
                {problem}
              </p>
            </div>
            {/* A field people never see, for telling bots apart. */}
            <input
              name="website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden
              className="absolute -left-[9999px] size-px opacity-0"
            />
            <button
              type="submit"
              disabled={state === "sending"}
              className={cn(
                cta,
                focusLine,
                // In line with the field, whose label is above it.
                "mt-8 min-h-14 px-6 text-[18px] max-[1181px]:mt-0 max-[861px]:mt-8 max-[601px]:mt-0 max-[601px]:w-full"
              )}
            >
              {state === "sending" ? t("joining") : t("join")}
            </button>
            <p className="col-span-full -mt-1.5 text-(--soft) max-[601px]:-mt-1">{t("noCard")}</p>
          </form>
        )}
      </div>
    </section>
  )
}
