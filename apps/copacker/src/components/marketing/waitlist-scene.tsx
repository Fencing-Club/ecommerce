import { useReducedMotion } from "@mantine/hooks"
import { useEffect } from "react"
import { useTranslations } from "use-intl"
import { cn } from "@/lib/utils"
import type { WaitlistRole } from "@/lib/waitlist"
import { useScene } from "./use-scene"

// The pallet beside the waitlist's form (./waitlist-pallet). A browser that can't draw it gets a picture.
export function WaitlistScene({ email, role, joined }: { email: string; role: WaitlistRole; joined: boolean }) {
  const t = useTranslations("marketing.waitlist")
  const still = useReducedMotion()
  const { ref, scene, plain } = useScene(
    async (canvas, signal, fail) => {
      const { createPallet } = await import("./waitlist-pallet")
      return createPallet(
        canvas,
        { title: t("carton.title"), to: t("carton.to"), placeholder: t("placeholder") },
        signal,
        fail
      )
    },
    { margin: "120% 0px" }
  )

  useEffect(() => {
    if (still) {
      scene?.settle()
    }
  }, [scene, still])

  useEffect(() => {
    scene?.address({ name: email, role: t(`carton.${role}`) })
  }, [scene, email, role, t])

  useEffect(() => {
    if (joined) {
      scene?.join()
    }
  }, [scene, joined])

  useEffect(() => {
    const canvas = ref.current
    const section = canvas?.parentElement
    const form = section?.querySelector("[data-signup]")
    if (!scene || !canvas || !section || !form) {
      return
    }
    const over = new AbortController()
    const { signal } = over
    // The pallet stands in the room the form leaves beside it, or under it on a phone.
    const fit = () => {
      const { width, height, left, right, top } = section.getBoundingClientRect()
      const box = form.getBoundingClientRect()
      const before = box.left - left
      const after = right - box.right
      const room = Math.max(before, after)
      scene.resize(
        width,
        height,
        matchMedia("(min-width: 861px)").matches
          ? {
              x: after > before ? width - room / 2 : room / 2,
              floor: height - 104,
              tall: Math.min(height * 0.98, room * 1.22)
            }
          : { x: width / 2, floor: height - 58, tall: Math.min((height - (box.bottom - top)) * 0.97, width * 1.42) }
      )
    }
    const sizes = new ResizeObserver(fit)
    sizes.observe(section)
    sizes.observe(form)
    const seen = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1)
        scene.see(entry?.isIntersecting ?? false)
        if ((entry?.intersectionRatio ?? 0) > 0.35) {
          scene.start()
        }
      },
      { threshold: [0, 0.2, 0.36, 0.6] }
    )
    seen.observe(section)
    section.addEventListener(
      "pointermove",
      ({ pointerType, clientX, clientY }) => {
        if (pointerType === "mouse") {
          const { left, top, width, height } = section.getBoundingClientRect()
          scene.look(((clientX - left) / width) * 2 - 1, ((clientY - top) / height) * 2 - 1)
        }
      },
      { signal }
    )
    section.addEventListener("pointerleave", () => scene.look(0, 0), { signal })
    return () => {
      over.abort()
      sizes.disconnect()
      seen.disconnect()
    }
  }, [scene, ref])

  return (
    <>
      <canvas
        ref={ref}
        aria-hidden
        className={cn("absolute inset-0 -z-1 size-full transition-opacity duration-500", !scene && "opacity-0")}
      />
      {plain ? (
        <img
          src="/marketing/pallet.webp"
          alt=""
          className="absolute end-0 bottom-0 -z-1 h-full w-auto max-w-none max-[861px]:inset-x-0 max-[861px]:mx-auto max-[861px]:h-[390px]"
        />
      ) : null}
    </>
  )
}
