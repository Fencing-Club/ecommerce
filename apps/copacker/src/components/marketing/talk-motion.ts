import { boxIn, createMotion, fitWires, lighting, marked, onWire, tenth as r } from "./motion"

// Messages between your agent, Copacker and your partners' agents. Each one crosses a wire, and the first time around,
// what it carries changes the order.

// Your agent, then the two partners', from the top.
export type Party = "yours" | "first" | "second"
export const parties: Party[] = ["yours", "first", "second"]
export type Message = {
  party: Party
  // Whether the party sends it to Copacker, rather than gets it.
  sends: boolean
  text: string
  // What it settles as it lands: a step your agent ticks off, or the order's status.
  step?: number
  status?: OrderStatus
  // Whether it's what a partner's agent says, which shows as it's sent.
  says?: boolean
}
export type OrderStatus = { text: string; settled: boolean }
export type TalkState = {
  busy: Party | null
  steps: boolean[]
  says: Record<Party, boolean>
  status: OrderStatus
}

// How the talk stands once every message has gone: what people with reduced motion see.
export function settled(messages: Message[], steps: number): TalkState {
  return {
    busy: null,
    steps: Array.from({ length: steps }, () => true),
    says: { yours: true, first: true, second: true },
    status: messages.findLast(({ status }) => status)?.status ?? { text: "", settled: true }
  }
}

export function playTalk(
  stage: HTMLElement,
  {
    messages,
    opening,
    change
  }: { messages: Message[]; opening: string; change: (update: (state: TalkState) => TalkState) => void }
) {
  const [svg] = stage.getElementsByTagName("svg")
  const hub = marked(stage, "hub", HTMLElement).get()
  const agents = marked(stage, "party", HTMLElement)
  const wires = marked(stage, "wire", SVGPathElement)
  const lights = marked(stage, "light", SVGPathElement)

  // Every wire runs outward from Copacker, so a message to it travels the same path backward.
  function draw() {
    if (!svg) {
      return
    }
    fitWires(stage, svg)
    const center = boxIn(stage, hub)
    const beside = boxIn(stage, agents.get("yours")).right < center.left
    for (const party of parties) {
      const box = boxIn(stage, agents.get(party))
      let path: string
      if (beside) {
        const [from, to] = party === "yours" ? [center.left, box.right] : [center.right, box.left]
        const middle = r((from + to) / 2)
        path = `M${r(from)} ${r(center.y)}C${middle} ${r(center.y)} ${middle} ${r(box.y)} ${r(to)} ${r(box.y)}`
      } else if (party === "yours") {
        path = `M${r(center.x)} ${r(center.top)}V${r(box.bottom)}`
      } else {
        // Down from Copacker, and across to the partner.
        path = `M${r(center.x)} ${r(center.bottom)}V${r(box.y - 16)}Q${r(center.x)} ${r(box.y)} ${r(center.x + 16)} ${r(box.y)}H${r(box.left)}`
      }
      wires.get(party).setAttribute("d", path)
      lights.get(party).setAttribute("d", path)
    }
    for (const packet of stage.querySelectorAll<HTMLElement>("[data-parked]")) {
      packet.style.transform = onWire(wires.get(packet.dataset.parked), 0.5)
    }
  }
  // Orange goes out from your agent, and white comes back to it.
  const returning = ({ party, sends }: Message) => (party === "yours") !== sends
  function packetFor(message: Message) {
    const packet = document.createElement("span")
    packet.className = "talk-packet"
    packet.dataset.returning = String(returning(message))
    packet.setAttribute("aria-hidden", "true")
    packet.textContent = message.text
    stage.appendChild(packet)
    return packet
  }
  const beat = () => {
    for (const ring of hub.querySelectorAll<HTMLElement>("[data-ring]")) {
      ring.animate(
        [
          { transform: "none", opacity: 0.9 },
          { transform: "scale(1.62)", opacity: 0 }
        ],
        { duration: 1100, delay: Number(ring.dataset.ring), easing: "ease-out" }
      )
    }
  }
  async function send(message: Message, first: boolean) {
    const { party, sends, step, status, says } = message
    const packet = packetFor(message)
    const light = lights.get(party)
    light.dataset.returning = String(returning(message))
    change((state) => ({
      ...state,
      busy: party,
      says: first && says ? { ...state.says, [party]: true } : state.says
    }))
    const timing = { duration: 950, easing: "cubic-bezier(.5, 0, .3, 1)", fill: "both" } as const
    const wire = wires.get(party)
    const path = Array.from({ length: 25 }, (_, index) => ({
      transform: onWire(wire, sends ? 1 - index / 24 : index / 24)
    }))
    const glow = light.animate(lighting(sends), timing)
    await Promise.all([motion.track(glow), motion.track(packet.animate(path, timing))])
    packet.remove()
    if (sends) {
      beat()
    }
    if (first && (step !== undefined || status)) {
      change((state) => ({
        ...state,
        steps: state.steps.map((done, index) => done || index === step),
        status: status ?? state.status
      }))
    }
    glow.cancel()
    void motion.track(
      light.animate(
        [
          { strokeDasharray: "1 1", opacity: 0.8 },
          { strokeDasharray: "1 1", opacity: 0 }
        ],
        420
      )
    )
    // A moment to read what changed.
    await motion.rest(first && (step !== undefined || says) ? 420 : 180)
  }
  async function play() {
    change((state) => ({
      busy: null,
      steps: state.steps.map(() => false),
      says: { yours: true, first: false, second: false },
      status: { text: opening, settled: true }
    }))
    await motion.rest(500)
    for (let first = true; ; first = false) {
      for (const message of messages) {
        await send(message, first)
      }
      change((state) => ({ ...state, busy: null }))
      await motion.rest(1600)
    }
  }

  const motion = createMotion(stage, play)
  if (motion.still) {
    // One message sits on each wire instead.
    for (const party of parties) {
      const last = messages.findLast((message) => message.party === party && message.sends)
      if (last) {
        packetFor(last).dataset.parked = party
      }
    }
  }
  const watch = new ResizeObserver(draw)
  watch.observe(stage)
  draw()
  motion.signal.addEventListener("abort", () => {
    watch.disconnect()
    for (const left of stage.querySelectorAll(".talk-packet")) {
      left.remove()
    }
  })
  return motion
}
