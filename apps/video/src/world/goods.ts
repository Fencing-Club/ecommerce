import * as THREE from "three"
import { bottleShapes, engraving, joined, type Materials, paint, printed, slab } from "./kit"

// Everything Ridgeline sells, for the shelves that hold hundreds of products: each kind of thing, in as many colors as
// it comes in. A thing is made of parts, and each part is one shape in one finish, so a whole wall of them is a crowd
// for each part. One unit is one bottle's height, as everywhere else.

type Corner = readonly [out: number, up: number, round?: number]

// An outline turned round its middle, from the foot up, with each corner as round as it says.
export const turned = (corners: readonly Corner[], round = 64) => {
  const points = corners.flatMap(([x, y, r = 0], i) => {
    const here = new THREE.Vector2(x, y)
    const [before, after] = [corners[i - 1], corners[i + 1]]
    if (!r || !before || !after) {
      return [here]
    }
    const toward = ([ox, oy]: Corner) => {
      const way = new THREE.Vector2(ox, oy).sub(here)
      return here.clone().add(way.setLength(Math.min(r, way.length() / 2)))
    }
    const curve = new THREE.QuadraticBezierCurve(toward(before), here, toward(after))
    return curve.getPoints(6)
  })
  return new THREE.LatheGeometry(points, round)
}

const bent = (points: readonly (readonly [number, number, number])[], thick: number, steps = 32) =>
  new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z))),
    steps,
    thick,
    14
  )
// Half a ring standing up, as a carrying handle.
const bail = (wide: number, thick: number, y: number, tall = 1) =>
  new THREE.TorusGeometry(wide, thick, 14, 40, Math.PI).scale(1, tall, 1).translate(0, y, 0)

// The brand's mark, printed on the front of something round.
const badge = (radius: number, y: number, tall: number) => {
  const turn = Math.min(2.2, (tall * 1.9) / radius)
  return new THREE.CylinderGeometry(radius + 0.003, radius + 0.003, tall, 24, 1, true, -turn / 2, turn).translate(
    0,
    y,
    0
  )
}
const mark = (color: string) =>
  printed(760, 400, (context) => {
    context.strokeStyle = context.fillStyle = color
    context.lineWidth = 24
    context.lineJoin = context.lineCap = "round"
    context.beginPath()
    context.moveTo(230, 210)
    context.lineTo(330, 70)
    context.lineTo(388, 146)
    context.lineTo(440, 88)
    context.lineTo(530, 210)
    context.stroke()
    context.textAlign = "center"
    context.font = "700 104px Geist"
    context.letterSpacing = "8px"
    context.fillText("RIDGELINE", 384, 350)
  }).texture

// The face of a boxed product: a band of color, a drawing of what's inside and its name.
const packaging = (name: string, detail: string, draw: (context: CanvasRenderingContext2D) => void) =>
  printed(620, 780, (context) => {
    context.fillStyle = "#f3ece0"
    context.fillRect(0, 0, 620, 780)
    context.fillStyle = "#e34603"
    context.fillRect(0, 0, 620, 150)
    context.fillStyle = "#ffffff"
    context.font = "700 58px Geist"
    context.letterSpacing = "5px"
    context.fillText("RIDGELINE", 44, 96)
    context.letterSpacing = "-1px"
    context.save()
    context.translate(310, 390)
    context.strokeStyle = context.fillStyle = "#26323a"
    context.lineWidth = 16
    context.lineJoin = context.lineCap = "round"
    draw(context)
    context.restore()
    context.fillStyle = "#1f1b18"
    context.font = "700 66px Geist"
    context.fillText(name, 44, 672)
    context.fillStyle = "#6f675f"
    context.font = "500 38px Geist"
    context.fillText(detail, 44, 728)
  }).texture

const spiral = () =>
  printed(400, 400, (context) => {
    context.fillStyle = "#ffffff"
    context.fillRect(0, 0, 400, 400)
    context.strokeStyle = "#00000070"
    context.lineWidth = 9
    context.beginPath()
    for (let turn = 0; turn < 7 * Math.PI * 2; turn += 0.1) {
      const r = 8 + turn * 4.25
      context.lineTo(200 + Math.cos(turn) * r, 200 + Math.sin(turn) * r)
    }
    context.stroke()
  }).texture

export const colors = {
  sage: "#8d9d80",
  navy: "#2b4059",
  rust: "#b8562c",
  sand: "#d9c6a5",
  black: "#34343a",
  white: "#efeae1",
  teal: "#2f7375",
  mustard: "#d99f33",
  sky: "#94b7c8"
} as const
export type Color = keyof typeof colors

export type Part = {
  shape: THREE.BufferGeometry
  finish: THREE.Material
  // Whether it's in the product's own color.
  dyed?: boolean
}
export type Kind = {
  name: string
  parts: Part[]
  // The colors it comes in. A thing with none is always the same.
  dyes: readonly Color[]
  // Where each one stands on its stretch of shelf: across it, up from it and back from its edge.
  stands: readonly (readonly [x: number, y: number, z: number])[]
  size?: number
}

const every: readonly Color[] = ["sage", "navy", "rust", "sand", "black", "white", "teal", "mustard", "sky"]
const enamel: readonly Color[] = ["white", "navy", "sage", "teal", "rust"]
const grid = (across: number, apart: number, rows: number, back = 0.4) =>
  Array.from(
    { length: across * rows },
    (_, i) => [((i % across) - (across - 1) / 2) * apart, 0, -Math.floor(i / across) * back] as const
  )

export const kinds = (made: Materials) => {
  const shell = paint("#ffffff", { name: "shell", roughness: 0.42, envMapIntensity: 0.5 })
  const glaze = paint("#ffffff", { name: "enamel", roughness: 0.16, envMapIntensity: 0.8 })
  const cloth = paint("#ffffff", { name: "cloth", roughness: 0.95 })
  const canvas = paint("#ffffff", { name: "canvas", roughness: 0.7 })
  const metal = paint("#dedbd6", { name: "brushed", roughness: 0.26, metalness: 1, map: engraving() })
  const bare = paint("#d9d6d0", { name: "brushed", roughness: 0.28, metalness: 1 })
  const timber = paint("#a8713f", { name: "wood", roughness: 0.6 })
  const [pale, dark] = [mark("#fffaf0"), mark("#26282b")].map((map) =>
    paint("#ffffff", { name: "print", map, transparent: true, roughness: 0.5 })
  )
  const glass = paint("#dfeef2", { name: "glass", transparent: true, opacity: 0.3, roughness: 0.05 })
  const flame = new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffb45c").multiplyScalar(5) })
  const print = (map: THREE.Texture) => paint("#ffffff", { name: "print", map, roughness: 0.55 })
  const white = pale ?? shell
  const black = dark ?? shell

  const bottle = bottleShapes(56)
  bottle.body.rotateY(Math.PI)
  const bottles = grid(4, 0.345, 2, 0.36)

  const mugSide: Corner[] = [
    [0, 0],
    [0.175, 0, 0.02],
    [0.213, 0.43]
  ]
  const mugHandle = new THREE.TorusGeometry(0.115, 0.022, 16, 48, Math.PI * 1.1).rotateZ(-Math.PI * 0.53)
  mugHandle.translate(0.21, 0.22, 0)

  const posts = joined(
    [0, 1, 2, 3].map((i) => {
      const turn = i * 1.571 + 0.785
      return new THREE.CylinderGeometry(0.011, 0.011, 0.32, 8).translate(
        Math.cos(turn) * 0.155,
        0.38,
        Math.sin(turn) * 0.155
      )
    })
  )
  const bowl = (y: number) =>
    turned([
      [0, 0],
      [0.14, 0, 0.03],
      [0.17, 0.03, 0.02],
      [0.3, 0.16, 0.09],
      [0.325, 0.245],
      [0.31, 0.248],
      [0.285, 0.17, 0.08],
      [0.12, 0.03, 0.04],
      [0, 0.028]
    ]).translate(0, y, 0)
  const rim = (y: number) => new THREE.TorusGeometry(0.318, 0.009, 10, 56).rotateX(1.571).translate(0, y + 0.246, 0)
  const folded = (y: number, n: number) =>
    slab(0.66, 0.115, 0.5, 0.055, 4).translate(((n * 7) % 3) * 0.008 - 0.008, y, 0)
  const roll = (x: number, y: number) =>
    turned(
      [
        [0, 0],
        [0.2, 0, 0.03],
        [0.2, 0.74, 0.03],
        [0, 0.74]
      ],
      48
    )
      .rotateX(1.571)
      .translate(x, y + 0.2, -0.37)
  const rolls = [
    [-0.205, 0],
    [0.205, 0],
    [0, 0.355]
  ] as const
  const ends = joined(rolls.map(([x, y]) => new THREE.CircleGeometry(0.186, 40).translate(x, y + 0.2, 0.3735)))
  const boxes = [
    packaging("Camp Stove", "Folds flat", (context) => {
      context.strokeRect(-130, 10, 260, 90)
      context.beginPath()
      context.moveTo(-60, -20)
      context.bezierCurveTo(-90, -90, 10, -90, -10, -160)
      context.bezierCurveTo(90, -110, 80, -50, 50, -20)
      context.stroke()
    }),
    packaging("Headlamp", "400 lumens", (context) => {
      context.beginPath()
      context.ellipse(0, -20, 170, 90, 0, 0, 7)
      context.stroke()
      context.beginPath()
      context.roundRect(-64, 20, 128, 96, 26)
      context.fill()
      context.fillStyle = "#ffb04a"
      context.beginPath()
      context.arc(0, 68, 32, 0, 7)
      context.fill()
    }),
    packaging("Camp Knife", "Stainless steel", (context) => {
      context.rotate(-0.6)
      context.beginPath()
      context.moveTo(-190, 0)
      context.quadraticCurveTo(-90, -56, 40, -42)
      context.lineTo(40, 24)
      context.lineTo(-150, 24)
      context.closePath()
      context.stroke()
      context.fillRect(48, -44, 150, 72)
    }),
    packaging("First Aid Kit", "85 pieces", (context) => {
      context.beginPath()
      context.roundRect(-150, -120, 300, 230, 34)
      context.stroke()
      context.fillStyle = "#c22f1c"
      context.fillRect(-24, -74, 48, 140)
      context.fillRect(-70, -28, 140, 48)
    })
  ]
  const boxed = (face: THREE.Texture, name: string): Kind => ({
    name,
    parts: [
      { shape: slab(0.62, 0.78, 0.34, 0.008, 1), finish: made.cream },
      { shape: new THREE.PlaneGeometry(0.612, 0.772).translate(0, 0.39, 0.1715), finish: print(face) }
    ],
    dyes: [],
    stands: [
      [-0.35, 0, 0],
      [0.35, 0, 0],
      [-0.35, 0, -0.4],
      [0.35, 0, -0.4]
    ]
  })

  const all = {
    steelBottle: {
      name: "Steel Bottle 32 oz",
      parts: [
        { shape: bottle.body, finish: metal },
        { shape: bottle.cap, finish: made.orange },
        { shape: bottle.loop, finish: made.orange }
      ],
      dyes: [],
      stands: bottles
    },
    flask: {
      name: "Trail Flask",
      parts: [
        { shape: bottle.body, finish: shell, dyed: true },
        { shape: bottle.cap, finish: made.ink },
        { shape: bottle.loop, finish: made.ink },
        { shape: badge(0.165, 0.42, 0.15), finish: white }
      ],
      dyes: every,
      stands: bottles
    },
    tumbler: {
      name: "Tumbler 20 oz",
      parts: [
        {
          shape: turned([
            [0, 0],
            [0.135, 0, 0.025],
            [0.192, 0.74]
          ]),
          finish: shell,
          dyed: true
        },
        {
          shape: joined([
            turned([
              [0.194, 0.725],
              [0.203, 0.73, 0.008],
              [0.203, 0.785, 0.02],
              [0.06, 0.8, 0.01],
              [0, 0.8]
            ]),
            turned([
              [0.192, 0.7],
              [0.196, 0.725],
              [0.19, 0.74]
            ])
          ]),
          finish: made.steel
        },
        { shape: bent([[0.04, 0.4, 0.02] as const, [0.05, 0.8, 0.03], [0.07, 1.02, 0.05]], 0.017), finish: made.ink },
        { shape: badge(0.172, 0.42, 0.14), finish: white }
      ],
      dyes: every,
      stands: grid(3, 0.46, 2, 0.42)
    },
    mug: {
      name: "Trail Mug 12 oz",
      parts: [
        { shape: turned(mugSide), finish: bare },
        {
          shape: turned([
            [0.216, 0.42],
            [0.223, 0.425, 0.006],
            [0.223, 0.475, 0.016],
            [0, 0.48]
          ]),
          finish: made.orange
        },
        { shape: mugHandle, finish: made.orange }
      ],
      dyes: [],
      size: 1.25,
      stands: [...grid(2, 0.62, 2, 0.5), [0, 0.6, -0.1] as const]
    },
    kettle: {
      name: "Camp Kettle",
      parts: [
        {
          shape: turned([
            [0, 0],
            [0.34, 0, 0.06],
            [0.37, 0.2, 0.16],
            [0.19, 0.44, 0.08],
            [0.15, 0.47]
          ]),
          finish: glaze,
          dyed: true
        },
        {
          shape: bent(
            [
              [0.28, 0.13, 0],
              [0.42, 0.2, 0],
              [0.5, 0.36, 0],
              [0.59, 0.43, 0]
            ],
            0.045
          ),
          finish: glaze,
          dyed: true
        },
        {
          shape: joined([
            turned([
              [0.16, 0.455],
              [0.165, 0.485, 0.012],
              [0.03, 0.52, 0.02],
              [0.022, 0.55]
            ]),
            new THREE.SphereGeometry(0.042, 24, 16).translate(0, 0.575, 0)
          ]),
          finish: made.ink
        },
        { shape: bail(0.27, 0.016, 0.42, 1.45), finish: made.steel },
        {
          shape: new THREE.CylinderGeometry(0.03, 0.03, 0.24, 20).rotateZ(1.571).translate(0, 0.815, 0),
          finish: timber
        }
      ],
      dyes: enamel,
      size: 1.12,
      stands: [
        [-0.1, 0, 0],
        [0.02, 0, -0.62]
      ]
    },
    lantern: {
      name: "Camp Lantern",
      parts: [
        {
          shape: joined([
            turned([
              [0, 0],
              [0.2, 0, 0.02],
              [0.2, 0.17, 0.03],
              [0.165, 0.2, 0.01],
              [0.165, 0.225],
              [0, 0.226]
            ]),
            turned([
              [0, 0.53],
              [0.175, 0.53, 0.01],
              [0.2, 0.56, 0.02],
              [0.17, 0.64, 0.04],
              [0.07, 0.69, 0.02],
              [0, 0.7]
            ])
          ]),
          finish: shell,
          dyed: true
        },
        { shape: new THREE.CylinderGeometry(0.135, 0.135, 0.31, 40, 1, true).translate(0, 0.378, 0), finish: glass },
        { shape: new THREE.CapsuleGeometry(0.03, 0.12, 8, 16).translate(0, 0.38, 0), finish: flame },
        { shape: posts, finish: made.steel },
        { shape: bail(0.18, 0.012, 0.6, 1.25), finish: made.steel }
      ],
      dyes: ["sage", "black", "mustard", "rust", "sand"],
      stands: grid(3, 0.47, 2, 0.44)
    },
    jar: {
      name: "Food Jar 16 oz",
      parts: [
        {
          shape: turned([
            [0, 0],
            [0.2, 0, 0.03],
            [0.2, 0.42, 0.03],
            [0.175, 0.44]
          ]),
          finish: shell,
          dyed: true
        },
        {
          shape: turned([
            [0.186, 0.43],
            [0.194, 0.435, 0.006],
            [0.194, 0.57, 0.025],
            [0, 0.575]
          ]),
          finish: made.steel
        },
        { shape: badge(0.2, 0.22, 0.13), finish: white }
      ],
      dyes: every,
      size: 1.1,
      stands: grid(3, 0.46, 2, 0.44)
    },
    pot: {
      name: "Cook Pot 2 qt",
      parts: [
        {
          shape: turned([
            [0, 0],
            [0.34, 0, 0.06],
            [0.36, 0.3],
            [0.375, 0.306],
            [0.372, 0.316]
          ]),
          finish: glaze,
          dyed: true
        },
        {
          shape: turned([
            [0.372, 0.31],
            [0.37, 0.33, 0.012],
            [0.24, 0.37, 0.1],
            [0, 0.385]
          ]),
          finish: glaze,
          dyed: true
        },
        {
          shape: joined([
            turned([
              [0.03, 0.375],
              [0.022, 0.4],
              [0.06, 0.42, 0.012],
              [0.055, 0.445, 0.012],
              [0, 0.45]
            ]),
            ...[-1, 1].map((side) =>
              new THREE.TorusGeometry(0.075, 0.017, 12, 28, Math.PI)
                .rotateX(1.571)
                .rotateY(side > 0 ? 1.571 : -1.571)
                .translate(side * 0.355, 0.25, 0)
            )
          ]),
          finish: made.steel
        }
      ],
      dyes: enamel,
      size: 1.05,
      stands: [
        [0, 0, 0],
        [0, 0.47, 0]
      ]
    },
    bowls: {
      name: "Enamel Bowls",
      parts: [
        { shape: joined([0, 0.075, 0.15, 0.225].map(bowl)), finish: glaze, dyed: true },
        { shape: joined([0, 0.075, 0.15, 0.225].map(rim)), finish: made.ink }
      ],
      dyes: enamel,
      stands: grid(2, 0.7, 2, 0.6)
    },
    cooler: {
      name: "Cooler 45 qt",
      parts: [
        { shape: slab(1.06, 0.5, 0.62, 0.08, 6), finish: shell, dyed: true },
        {
          shape: joined([
            slab(1.12, 0.13, 0.68, 0.055, 5).translate(0, 0.5, 0),
            slab(0.16, 0.1, 0.05, 0.02, 3).translate(-0.27, 0.4, 0.315),
            slab(0.16, 0.1, 0.05, 0.02, 3).translate(0.27, 0.4, 0.315)
          ]),
          finish: made.white
        },
        {
          shape: bent(
            [
              [-0.56, 0.44, 0],
              [-0.6, 0.72, 0],
              [-0.42, 0.8, 0],
              [0, 0.8, 0],
              [0.42, 0.8, 0],
              [0.6, 0.72, 0],
              [0.56, 0.44, 0]
            ],
            0.022,
            64
          ),
          finish: made.ink
        },
        { shape: new THREE.PlaneGeometry(0.42, 0.22).translate(0, 0.24, 0.312), finish: white }
      ],
      dyes: ["teal", "navy", "rust", "sage", "black"],
      stands: [[0, 0, 0]]
    },
    blankets: {
      name: "Wool Blanket",
      parts: [
        { shape: joined(rolls.map(([x, y]) => roll(x, y))), finish: cloth, dyed: true },
        { shape: ends, finish: paint("#ffffff", { name: "cloth", map: spiral(), roughness: 0.95 }), dyed: true },
        {
          shape: joined(
            rolls.map(([x, y]) => new THREE.TorusGeometry(0.202, 0.008, 8, 40).translate(x, y + 0.2, 0.18))
          ),
          finish: timber
        }
      ],
      dyes: ["rust", "sage", "navy", "mustard", "sand"],
      size: 1.32,
      stands: [[0, 0, 0]]
    },
    dryBag: {
      name: "Dry Bag 20 L",
      parts: [
        {
          shape: joined([
            turned([
              [0, 0],
              [0.25, 0, 0.06],
              [0.265, 0.34, 0.2],
              [0.245, 0.62, 0.1],
              [0.12, 0.74, 0.06],
              [0, 0.76]
            ]),
            new THREE.CapsuleGeometry(0.05, 0.36, 8, 20).rotateZ(1.571).translate(0, 0.79, 0)
          ]),
          finish: canvas,
          dyed: true
        },
        {
          shape: joined([
            bent(
              [
                [-0.22, 0.79, 0],
                [-0.18, 0.93, 0],
                [0, 0.96, 0],
                [0.18, 0.93, 0],
                [0.22, 0.79, 0]
              ],
              0.018
            ),
            slab(0.12, 0.05, 0.05, 0.015, 2).translate(0, 0.935, 0)
          ]),
          finish: made.ink
        },
        { shape: badge(0.268, 0.34, 0.2), finish: white }
      ],
      dyes: ["mustard", "teal", "rust", "navy", "black", "sky"],
      size: 1.05,
      stands: grid(2, 0.64, 2, 0.55)
    },
    towels: {
      name: "Camp Towel",
      parts: [
        {
          shape: joined([0, 1, 2, 3, 4, 5].map((n) => folded(n * 0.112, n))),
          finish: cloth,
          dyed: true
        }
      ],
      dyes: ["white", "sky", "sage", "sand", "navy", "rust"],
      stands: grid(2, 0.7, 1)
    },
    canister: {
      name: "Coffee Press",
      parts: [
        {
          shape: turned([
            [0, 0],
            [0.17, 0, 0.02],
            [0.17, 0.5, 0.01],
            [0.18, 0.52]
          ]),
          finish: shell,
          dyed: true
        },
        {
          shape: joined([
            turned([
              [0.183, 0.515],
              [0.185, 0.56, 0.02],
              [0.06, 0.58, 0.02],
              [0.012, 0.585],
              [0.012, 0.74]
            ]),
            new THREE.SphereGeometry(0.036, 20, 14).translate(0, 0.76, 0),
            bent(
              [
                [0.17, 0.44, 0],
                [0.28, 0.44, 0],
                [0.3, 0.28, 0],
                [0.27, 0.12, 0],
                [0.17, 0.1, 0]
              ],
              0.018
            )
          ]),
          finish: made.steel
        },
        { shape: badge(0.17, 0.27, 0.12), finish: black }
      ],
      dyes: ["white", "sage", "sand", "mustard", "sky"],
      size: 1.1,
      stands: grid(2, 0.66, 2, 0.46)
    },
    stove: boxed(boxes[0] ?? spiral(), "Camp Stove"),
    headlamp: boxed(boxes[1] ?? spiral(), "Headlamp"),
    knife: boxed(boxes[2] ?? spiral(), "Camp Knife"),
    firstAid: boxed(boxes[3] ?? spiral(), "First Aid Kit")
  } satisfies Record<string, Kind>
  return all
}
export type KindName = keyof ReturnType<typeof kinds>

// One of a thing on its own, for its photograph.
export const single = (kind: Kind, dye?: Color) => {
  const group = new THREE.Group()
  for (const { shape, finish, dyed } of kind.parts) {
    const own =
      dyed && dye && finish instanceof THREE.MeshPhysicalMaterial
        ? Object.assign(finish.clone(), { name: finish.name, color: new THREE.Color(colors[dye]) })
        : finish
    const part = new THREE.Mesh(shape, own)
    part.castShadow = part.receiveShadow = true
    group.add(part)
  }
  return group
}
