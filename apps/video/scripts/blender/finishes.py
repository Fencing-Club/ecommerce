# What everything's made of, by the name of its material, and the light and air of each set.
import math
import os

import bpy
from mathutils import Matrix, Vector

DATA = os.path.join(bpy.utils.resource_path("LOCAL"), "datafiles", "studiolights", "world")


class Nodes:
    """A small helper for building node trees."""

    def __init__(s, t):
        s.t = t

    def add(s, kind, **kw):
        x = s.t.nodes.new(kind)
        for k, v in kw.items():
            setattr(x, k, v)
        return x

    def link(s, a, b):
        s.t.links.new(a, b)
        return b

    def put(s, sock, v):
        if isinstance(v, bpy.types.NodeSocket):
            s.t.links.new(v, sock)
        elif v is not None:
            sock.default_value = v

    def math(s, op, a, b=None, c=None, clamp=False):
        x = s.add("ShaderNodeMath", operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b, c)):
            s.put(x.inputs[i], v)
        return x.outputs[0]

    def vec(s, op, a, b=None, c=None):
        x = s.add("ShaderNodeVectorMath", operation=op)
        for i, v in enumerate((a, b, c)):
            s.put(x.inputs[i], v)
        return x.outputs["Value"] if op in ("DOT_PRODUCT", "LENGTH", "DISTANCE") else x.outputs[0]

    def noise(s, co, scale, detail=4, rough=0.55, stretch=None, distort=0):
        if stretch:
            co = s.vec("MULTIPLY", co, stretch)
        x = s.add("ShaderNodeTexNoise")
        s.put(x.inputs["Vector"], co)
        x.inputs["Scale"].default_value = scale
        x.inputs["Detail"].default_value = detail
        x.inputs["Roughness"].default_value = rough
        x.inputs["Distortion"].default_value = distort
        return x.outputs[0]

    def fit(s, v, a, b, c, d, smooth=False):
        x = s.add("ShaderNodeMapRange", clamp=True, interpolation_type="SMOOTHSTEP" if smooth else "LINEAR")
        s.put(x.inputs[0], v)
        for i, k in enumerate((a, b, c, d)):
            s.put(x.inputs[i + 1], k)
        return x.outputs[0]

    def mix(s, f, a, b, kind="MIX"):
        x = s.add("ShaderNodeMix", data_type="RGBA", blend_type=kind)
        s.put(x.inputs[0], f)
        s.put(x.inputs[6], a if not isinstance(a, tuple) or len(a) == 4 else (*a, 1))
        s.put(x.inputs[7], b if not isinstance(b, tuple) or len(b) == 4 else (*b, 1))
        return x.outputs[2]

    def scaled(s, c, f):
        x = s.add("ShaderNodeVectorMath", operation="SCALE")
        s.put(x.inputs[0], c)
        s.put(x.inputs["Scale"], f)
        return x.outputs[0]

    def bump(s, h, strength, dist=0.01, normal=None):
        x = s.add("ShaderNodeBump")
        s.put(x.inputs["Height"], h)
        s.put(x.inputs["Strength"], strength)
        x.inputs["Distance"].default_value = dist
        if normal is not None:
            s.link(normal, x.inputs["Normal"])
        return x.outputs[0]


def group(name, inputs, outputs, build):
    t = bpy.data.node_groups.new(name, "ShaderNodeTree")
    for k, kind in inputs:
        t.interface.new_socket(k, in_out="INPUT", socket_type=kind)
    for k, kind in outputs:
        t.interface.new_socket(k, in_out="OUTPUT", socket_type=kind)
    g = Nodes(t)
    build(g, g.add("NodeGroupInput"), g.add("NodeGroupOutput"))
    return t


AIR = None


def air():
    """The backdrop seen past everything, as a colour by direction, and how far into the haze a thing is."""
    global AIR
    if AIR:
        return AIR

    def build(g, i, o):
        d = i.outputs["Direction"]
        sep = g.add("ShaderNodeSeparateXYZ")
        g.link(d, sep.inputs[0])

        def col(n):
            x = g.add("ShaderNodeRGB")
            x.name = n
            return x.outputs[0]

        def val(n):
            x = g.add("ShaderNodeValue")
            x.name = n
            return x.outputs[0]

        up = g.fit(sep.outputs[2], -0.02, 0.75, 0, 1, True)
        sky = g.mix(up, col("backdrop"), col("above"))
        near = g.math("SUBTRACT", 1, g.vec("DOT_PRODUCT", d, i.outputs["Halo"]))
        glow = g.math("EXPONENT", g.math("MULTIPLY", near, g.math("MULTIPLY", val("haloTight"), -1)))
        out = g.vec("ADD", sky, g.scaled(col("halo"), g.math("MULTIPLY", glow, val("haloPower"))))
        g.link(out, o.inputs["Color"])
        lp = g.add("ShaderNodeLightPath")
        f = g.fit(lp.outputs["Ray Length"], val("hazeNear"), val("hazeFar"), 0, 1, True)
        g.link(g.math("MULTIPLY", f, lp.outputs["Is Camera Ray"]), o.inputs["Haze"])

    AIR = group(
        "Air",
        [("Direction", "NodeSocketVector"), ("Halo", "NodeSocketVector")],
        [("Color", "NodeSocketColor"), ("Haze", "NodeSocketFloat")],
        build,
    )
    return AIR


def sky(w):
    w.use_nodes = True
    t = w.node_tree
    t.nodes.clear()
    g = Nodes(t)
    geo = g.add("ShaderNodeNewGeometry")
    inward = g.scaled(geo.outputs["Incoming"], -1)
    a = g.add("ShaderNodeGroup")
    a.node_tree = air()
    g.link(inward, a.inputs[0])
    hd = g.add("ShaderNodeCombineXYZ")
    hd.name = "haloDir"
    g.link(hd.outputs[0], a.inputs[1])
    seen = g.add("ShaderNodeBackground")
    g.link(a.outputs["Color"], seen.inputs[0])
    env = g.add("ShaderNodeTexEnvironment")
    env.name = "env"
    env.image = bpy.data.images.load(os.path.join(DATA, "interior.exr"))
    mp = g.add("ShaderNodeMapping")
    mp.name = "turn"
    tc = g.add("ShaderNodeTexCoord")
    g.link(tc.outputs["Generated"], mp.inputs[0])
    g.link(mp.outputs[0], env.inputs[0])
    tint = g.add("ShaderNodeRGB")
    tint.name = "sky"
    pw = g.add("ShaderNodeValue")
    pw.name = "skyPower"
    room = g.mix(0.35, env.outputs[0], g.scaled(a.outputs["Color"], 1.0))
    lit = g.add("ShaderNodeBackground")
    g.link(g.vec("MULTIPLY", room, tint.outputs[0]), lit.inputs[0])
    g.link(pw.outputs[0], lit.inputs[1])
    lp = g.add("ShaderNodeLightPath")
    mx = g.add("ShaderNodeMixShader")
    g.link(lp.outputs["Is Camera Ray"], mx.inputs[0])
    g.link(lit.outputs[0], mx.inputs[1])
    g.link(seen.outputs[0], mx.inputs[2])
    out = g.add("ShaderNodeOutputWorld")
    g.link(mx.outputs[0], out.inputs[0])


# ------------------------------------------------------------------------------------------------------------ Finishes
# Each takes the tools, the body to finish, its colour and where on the thing it is (in its own space, y up).
def card(g, body, color, at, chance, spec):
    color = g.scaled(color, g.fit(chance, 0, 1, 0.86, 1.08))
    big = g.noise(at, 1.3, 5, 0.6)
    fine = g.noise(at, 38, 3, 0.7, (1, 0.25, 1))
    speck = g.noise(at, 160, 2, 0.6)
    color = g.scaled(
        color, g.math("ADD", g.fit(big, 0.3, 0.7, 0.9, 1.05), g.math("MULTIPLY", g.math("SUBTRACT", fine, 0.5), 0.16))
    )
    color = g.mix(g.fit(speck, 0.66, 0.8, 0, 0.35), color, (0.16, 0.09, 0.045))
    g.put(body.inputs["Base Color"], color)
    g.put(body.inputs["Roughness"], g.fit(big, 0.3, 0.7, 0.72, 0.92))
    body.inputs["Specular IOR Level"].default_value = 0.3
    sep = g.add("ShaderNodeSeparateXYZ")
    g.link(at, sep.inputs[0])
    flute = g.math("SINE", g.math("MULTIPLY", g.math("ADD", sep.outputs[0], sep.outputs[2]), 210))
    dent = g.bump(big, 0.35, 0.05)
    n = g.bump(flute, 0.06, 0.004, dent)
    g.link(g.bump(fine, 0.18, 0.006, n), body.inputs["Normal"])


def floor(g, body, color, at, chance, spec):
    geo = g.add("ShaderNodeNewGeometry").outputs["Position"]
    big = g.noise(geo, 0.22, 6, 0.62, distort=0.6)
    mid = g.noise(geo, 1.7, 6, 0.65)
    grit = g.noise(geo, 42, 3, 0.7)
    x = g.add("ShaderNodeRGB")
    x.name = "floor"
    color = x.outputs[0]
    color = g.scaled(color, g.math("MULTIPLY", g.fit(big, 0.3, 0.72, 0.74, 1.12), g.fit(mid, 0.28, 0.72, 0.86, 1.08)))
    color = g.scaled(color, g.fit(grit, 0.3, 0.7, 0.94, 1.05))
    sep = g.add("ShaderNodeSeparateXYZ")
    g.link(geo, sep.inputs[0])

    def joint(v, every, off):
        return g.math("ABSOLUTE", g.math("SUBTRACT", g.math("PINGPONG", g.math("ADD", v, off), every / 2), 0))

    j = g.math("MINIMUM", joint(sep.outputs[0], 7.6, 3.8), joint(sep.outputs[1], 7.6, 2.6))
    line = g.fit(j, 0.012, 0.03, 0, 1, True)
    color = g.scaled(color, g.fit(line, 0, 1, 0.45, 1))
    g.put(body.inputs["Base Color"], color)
    gl = g.add("ShaderNodeValue")
    gl.name = "gloss"
    rough = g.math("SUBTRACT", g.fit(mid, 0.3, 0.7, 0.5, 0.78), g.math("MULTIPLY", gl.outputs[0], 0.42))
    rough = g.math("ADD", rough, g.fit(big, 0.35, 0.65, 0.1, -0.08))
    g.put(body.inputs["Roughness"], g.math("MAXIMUM", rough, 0.12))
    n = g.bump(mid, 0.08, 0.03)
    g.link(g.bump(line, 0.6, 0.01, n), body.inputs["Normal"])


def brushed(g, body, color, at, chance, spec):
    lines = g.noise(at, 1, 3, 0.8, (5, 340, 5))
    wide = g.noise(at, 1, 2, 0.6, (3, 60, 3))
    smear = g.noise(at, 4, 4, 0.6)
    g.put(body.inputs["Base Color"], g.scaled(color, g.fit(lines, 0.3, 0.7, 0.9, 1.04)))
    g.put(
        body.inputs["Roughness"],
        g.math("ADD", g.fit(smear, 0.3, 0.7, 0.17, 0.27), g.math("MULTIPLY", g.math("SUBTRACT", lines, 0.5), 0.12)),
    )
    body.inputs["Anisotropic"].default_value = 0.55
    g.link(g.bump(lines, 0.05, 0.002, g.bump(wide, 0.03, 0.004)), body.inputs["Normal"])


def coated(g, body, color, at, chance, spec):
    peel = g.noise(at, 95, 2, 0.5)
    wear = g.noise(at, 2.2, 5, 0.6)
    g.put(body.inputs["Base Color"], g.scaled(color, g.fit(wear, 0.3, 0.7, 0.93, 1.04)))
    g.put(body.inputs["Roughness"], g.fit(wear, 0.3, 0.7, spec["roughness"] * 0.75, spec["roughness"] * 1.15))
    body.inputs["Coat Weight"].default_value = 0.35
    body.inputs["Coat Roughness"].default_value = 0.22
    g.link(g.bump(peel, 0.09, 0.004), body.inputs["Normal"])


def tape(g, body, color, at, chance, spec):
    r = g.noise(at, 9, 4, 0.6, (1, 1, 4))
    g.put(body.inputs["Base Color"], g.scaled(color, g.fit(r, 0.3, 0.7, 0.8, 1.0)))
    g.put(body.inputs["Roughness"], g.fit(r, 0.3, 0.7, 0.14, 0.32))
    body.inputs["Coat Weight"].default_value = 0.6
    body.inputs["Coat Roughness"].default_value = 0.08
    g.link(g.bump(r, 0.25, 0.01), body.inputs["Normal"])


def rack(g, body, color, at, chance, spec):
    coated(g, body, color, at, chance, spec)
    sep = g.add("ShaderNodeSeparateXYZ")
    g.link(at, sep.inputs[0])
    y = g.math("SUBTRACT", g.math("FRACT", g.math("DIVIDE", sep.outputs[1], 0.24)), 0.5)
    y = g.math("MULTIPLY", y, 0.24)
    x = g.math("SUBTRACT", g.math("ABSOLUTE", sep.outputs[0]), 0.045)
    d = g.math("SQRT", g.math("ADD", g.math("MULTIPLY", x, x), g.math("MULTIPLY", g.math("MULTIPLY", y, y), 0.35)))
    hole = g.fit(d, 0.02, 0.026, 1, 0, True)
    src = body.inputs["Base Color"].links[0].from_socket
    g.link(g.mix(hole, src, (0.004, 0.006, 0.008)), body.inputs["Base Color"])


def container(g, body, color, at, chance, spec):
    geo = at
    streak = g.noise(geo, 1, 5, 0.7, (3.2, 0.35, 3.2))
    patch = g.noise(geo, 1.1, 6, 0.65, distort=0.8)
    fine = g.noise(geo, 14, 5, 0.7)
    color = g.scaled(color, g.math("MULTIPLY", g.fit(chance, 0, 1, 0.88, 1.06), g.fit(streak, 0.32, 0.7, 0.72, 1.06)))
    rust = g.math("MULTIPLY", g.fit(patch, 0.62, 0.72, 0, 1), g.fit(fine, 0.42, 0.6, 0, 1))
    color = g.mix(g.math("MULTIPLY", rust, 0.8), color, (0.17, 0.06, 0.022))
    g.put(body.inputs["Base Color"], color)
    g.put(body.inputs["Roughness"], g.fit(streak, 0.3, 0.7, 0.62, 0.34))
    g.link(g.bump(patch, 0.12, 0.03, g.bump(fine, 0.08, 0.008)), body.inputs["Normal"])
    body.inputs["Coat Weight"].default_value = 0.12


def grained(shine, dark, scale=1.0):
    def run(g, body, color, at, chance, spec):
        off = g.vec("ADD", at, g.scaled(g.add("ShaderNodeCombineXYZ").outputs[0], 1))
        w = g.noise(off, 3.2 * scale, 6, 0.65, (0.35, 5, 5), 1.2)
        fine = g.noise(off, 26 * scale, 4, 0.7, (0.12, 3, 3))
        color = g.scaled(color, g.fit(chance, 0, 1, 0.82, 1.1))
        color = g.mix(g.fit(w, 0.42, 0.66, 0, dark), color, (0.09, 0.042, 0.018))
        color = g.scaled(color, g.fit(fine, 0.3, 0.7, 0.86, 1.06))
        g.put(body.inputs["Base Color"], color)
        g.put(body.inputs["Roughness"], g.fit(w, 0.3, 0.7, shine, shine + 0.2))
        g.link(g.bump(fine, 0.14, 0.006, g.bump(w, 0.1, 0.01)), body.inputs["Normal"])

    return run


def oak(g, body, color, at, chance, spec):
    fine = g.noise(at, 22, 5, 0.7, (0.08, 3, 3))
    g.put(body.inputs["Base Color"], g.scaled(color, g.fit(fine, 0.3, 0.7, 0.8, 1.04)))
    g.put(body.inputs["Roughness"], g.fit(fine, 0.3, 0.7, 0.3, 0.5))
    g.link(g.bump(fine, 0.12, 0.004), body.inputs["Normal"])
    body.inputs["Coat Weight"].default_value = 0.25
    body.inputs["Coat Roughness"].default_value = 0.3


def plaster(g, body, color, at, chance, spec):
    a = g.noise(at, 0.9, 6, 0.6)
    b = g.noise(at, 34, 4, 0.7)
    g.put(body.inputs["Base Color"], g.scaled(color, g.fit(a, 0.3, 0.7, 0.9, 1.06)))
    g.put(body.inputs["Roughness"], 0.88)
    g.link(g.bump(b, 0.12, 0.008, g.bump(a, 0.06, 0.04)), body.inputs["Normal"])


def concrete(g, body, color, at, chance, spec):
    geo = g.add("ShaderNodeNewGeometry").outputs["Position"]
    a = g.noise(geo, 0.5, 7, 0.65, distort=0.5)
    b = g.noise(geo, 22, 5, 0.7)
    wet = g.noise(geo, 0.16, 4, 0.5)
    g.put(
        body.inputs["Base Color"],
        g.scaled(color, g.math("MULTIPLY", g.fit(a, 0.3, 0.7, 0.74, 1.08), g.fit(b, 0.3, 0.7, 0.88, 1.06))),
    )
    g.put(body.inputs["Roughness"], g.math("SUBTRACT", g.fit(a, 0.3, 0.7, 0.62, 0.9), g.fit(wet, 0.52, 0.64, 0, 0.42)))
    g.link(g.bump(b, 0.2, 0.01), body.inputs["Normal"])


def gold(g, body, color, at, chance, spec):
    s = g.noise(at, 30, 4, 0.7)
    g.put(body.inputs["Base Color"], g.scaled(color, g.fit(chance, 0, 1, 0.9, 1.06)))
    g.put(body.inputs["Roughness"], g.fit(s, 0.3, 0.7, 0.16, 0.34))
    g.link(g.bump(s, 0.1, 0.003), body.inputs["Normal"])


def plastic(g, body, color, at, chance, spec):
    s = g.noise(at, 60, 2, 0.5)
    w = g.noise(at, 3, 4, 0.6)
    g.put(body.inputs["Base Color"], color)
    g.put(body.inputs["Roughness"], g.fit(w, 0.3, 0.7, spec["roughness"] * 0.85, min(1, spec["roughness"] * 1.1)))
    g.link(g.bump(s, 0.04, 0.003), body.inputs["Normal"])


def leaf(g, body, color, at, chance, spec):
    plastic(g, body, g.scaled(color, g.fit(g.noise(at, 5, 3, 0.6), 0.3, 0.7, 0.75, 1.2)), at, chance, spec)
    body.inputs["Subsurface Weight"].default_value = 0.25
    body.inputs["Subsurface Radius"].default_value = (0.05, 0.12, 0.03)


def water(g, body, color, at, chance, spec):
    g.put(body.inputs["Base Color"], color)
    body.inputs["Roughness"].default_value = 0.04
    g.link(g.bump(g.noise(at, 7, 5, 0.6), 0.35, 0.03), body.inputs["Normal"])


def smoke(g, body, color, at, chance, spec):
    g.put(body.inputs["Base Color"], color)
    body.inputs["Roughness"].default_value = 1
    body.inputs["Subsurface Weight"].default_value = 0.6


def paper(g, body, color, at, chance, spec):
    g.put(body.inputs["Base Color"], color)
    body.inputs["Roughness"].default_value = 0.5


def screen(g, body, color, at, chance, spec):
    body.inputs["Base Color"].default_value = (0.004, 0.004, 0.005, 1)
    body.inputs["Roughness"].default_value = 0.12
    body.inputs["Specular IOR Level"].default_value = 0.4


def cloth(g, body, color, at, chance, spec):
    weave = g.noise(at, 70, 3, 0.7, (1, 1, 1))
    soft = g.noise(at, 5, 5, 0.6)
    g.put(
        body.inputs["Base Color"],
        g.scaled(color, g.math("MULTIPLY", g.fit(weave, 0.3, 0.7, 0.78, 1.1), g.fit(soft, 0.3, 0.7, 0.85, 1.06))),
    )
    g.put(body.inputs["Roughness"], 0.95)
    body.inputs["Sheen Weight"].default_value = 0.5
    body.inputs["Sheen Roughness"].default_value = 0.4
    body.inputs["Specular IOR Level"].default_value = 0.15
    g.link(g.bump(weave, 0.35, 0.008, g.bump(soft, 0.3, 0.03)), body.inputs["Normal"])


def canvas(g, body, color, at, chance, spec):
    crease = g.noise(at, 3.4, 6, 0.62, (1, 0.5, 1), 0.9)
    fine = g.noise(at, 120, 2, 0.5)
    g.put(body.inputs["Base Color"], g.scaled(color, g.fit(crease, 0.3, 0.7, 0.86, 1.06)))
    g.put(body.inputs["Roughness"], g.fit(crease, 0.3, 0.7, 0.42, 0.62))
    g.link(g.bump(fine, 0.08, 0.003, g.bump(crease, 0.4, 0.05)), body.inputs["Normal"])


def shell(g, body, color, at, chance, spec):
    grain = g.noise(at, 210, 2, 0.5)
    g.put(body.inputs["Base Color"], color)
    g.put(body.inputs["Roughness"], 0.44)
    g.link(g.bump(grain, 0.12, 0.002), body.inputs["Normal"])


def enamel(g, body, color, at, chance, spec):
    fleck = g.noise(at, 95, 2, 0.6)
    g.put(body.inputs["Base Color"], g.mix(g.fit(fleck, 0.7, 0.74, 0, 0.55), color, (0.85, 0.84, 0.8)))
    g.put(body.inputs["Roughness"], 0.16)
    body.inputs["Coat Weight"].default_value = 0.7
    body.inputs["Coat Roughness"].default_value = 0.05


def glass(g, body, color, at, chance, spec):
    g.put(body.inputs["Base Color"], color)
    body.inputs["Roughness"].default_value = 0.03
    body.inputs["Specular IOR Level"].default_value = 0.8


def rubber(g, body, color, at, chance, spec):
    s = g.noise(at, 18, 5, 0.7)
    g.put(body.inputs["Base Color"], g.scaled(color, g.fit(s, 0.3, 0.7, 0.8, 1.5)))
    g.put(body.inputs["Roughness"], g.fit(s, 0.3, 0.7, 0.6, 0.95))
    g.link(g.bump(s, 0.15, 0.01), body.inputs["Normal"])


def petal(g, body, color, at, chance, spec):
    v = g.noise(at, 9, 3, 0.6)
    g.put(body.inputs["Base Color"], g.scaled(color, g.fit(v, 0.3, 0.7, 0.86, 1.08)))
    body.inputs["Roughness"].default_value = 0.55
    body.inputs["Subsurface Weight"].default_value = 0.3
    body.inputs["Subsurface Radius"].default_value = (0.06, 0.03, 0.02)


RECIPES = dict(
    petal=petal,
    cloth=cloth,
    canvas=canvas,
    shell=shell,
    enamel=enamel,
    glass=glass,
    rubber=rubber,
    floor=floor,
    card=card,
    cardDark=card,
    tape=tape,
    steel=brushed,
    brushed=brushed,
    orange=coated,
    orangeSoft=coated,
    painted=coated,
    hull=container,
    rack=rack,
    container=container,
    wood=grained(0.55, 0.6),
    timber=grained(0.6, 0.25),
    oak=oak,
    plaster=plaster,
    concrete=concrete,
    gold=gold,
    leaf=leaf,
    water=water,
    smoke=smoke,
    print=paper,
    screen=screen,
    mat=plaster,
)

# ------------------------------------------------------------------------------------------------------ The sky and sea
SUN = Vector((-0.86, 0.2, -0.34)).normalized()


def cloudy(g, flat, scale, detail=7):
    return g.noise(flat, scale, detail, 0.58, distort=0.35)


def dusk(g, out):
    """A sky at the end of the day, by the way it's looked at."""
    co = g.vec("NORMALIZE", g.add("ShaderNodeTexCoord").outputs["Object"])
    sep = g.add("ShaderNodeSeparateXYZ")
    g.link(co, sep.inputs[0])
    h = g.math("MAXIMUM", sep.outputs[1], 0)
    near = g.math("MAXIMUM", g.vec("DOT_PRODUCT", co, tuple(SUN)), 0)
    c = g.mix(g.fit(h, 0, 0.16, 0, 1, True), (0.93, 0.47, 0.2), (0.72, 0.42, 0.3))
    c = g.mix(g.fit(h, 0.06, 0.5, 0, 1, True), c, (0.1, 0.19, 0.3))
    c = g.vec(
        "ADD",
        c,
        g.scaled(
            (1, 0.42, 0.12),
            g.math(
                "ADD",
                g.math("MULTIPLY", g.math("POWER", near, 5), 0.45),
                g.math("MULTIPLY", g.math("POWER", near, 50), 1.2),
            ),
        ),
    )
    q = g.math("DIVIDE", 1, g.math("ADD", h, 0.075))
    f = g.add("ShaderNodeCombineXYZ")
    g.link(g.math("MULTIPLY", sep.outputs[0], q), f.inputs[0])
    g.link(g.math("MULTIPLY", g.math("MULTIPLY", sep.outputs[2], q), 2.1), f.inputs[1])
    n = cloudy(g, f.outputs[0], 0.42)
    up = cloudy(g, g.vec("ADD", f.outputs[0], (0.16, 0.1, 0.0)), 0.42)
    thick = g.math(
        "MULTIPLY",
        g.fit(n, 0.5, 0.7, 0, 1, True),
        g.math("MULTIPLY", g.fit(h, 0.012, 0.07, 0, 1, True), g.fit(h, 0.42, 0.75, 1, 0.25, True)),
    )
    edge = g.fit(g.math("SUBTRACT", n, up), -0.05, 0.09, 0, 1, True)
    lit = g.mix(g.math("POWER", near, 1.6), (0.86, 0.46, 0.3), (1.9, 0.95, 0.42))
    body = g.mix(edge, (0.3, 0.2, 0.22), lit)
    c = g.mix(g.math("MULTIPLY", thick, 0.85), c, body)
    disc = g.fit(near, 0.9990, 0.9994, 0, 1, True)
    c = g.vec(
        "ADD",
        c,
        g.scaled(
            (1, 0.8, 0.5),
            g.math("MULTIPLY", g.math("MULTIPLY", disc, g.math("SUBTRACT", 1, g.math("MULTIPLY", thick, 0.7))), 18),
        ),
    )
    e = g.add("ShaderNodeEmission")
    g.link(c, e.inputs[0])
    g.link(e.outputs[0], out.inputs[0])


def ocean(g, p, air_out):
    """Water, with the foam a ship leaves: along its hull, off its bow and behind it."""
    geo = g.add("ShaderNodeNewGeometry").outputs["Position"]
    clock = g.add("ShaderNodeValue")
    clock.name = "clock"
    ship = g.add("ShaderNodeValue")
    ship.name = "ship"
    on = g.add("ShaderNodeValue")
    on.name = "foaming"

    def rip(scale, speed, detail, stretch):
        x = g.add("ShaderNodeTexNoise", noise_dimensions="4D")
        g.link(g.vec("MULTIPLY", geo, stretch), x.inputs["Vector"])
        g.link(g.math("MULTIPLY", clock.outputs[0], speed), x.inputs["W"])
        x.inputs["Scale"].default_value = scale
        x.inputs["Detail"].default_value = detail
        x.inputs["Roughness"].default_value = 0.62
        return x.outputs[0]

    fine = rip(2.6, 0.55, 6, (1, 1.7, 1))
    mid = rip(0.7, 0.35, 4, (1, 1.6, 1))
    normal = g.bump(fine, 0.32, 0.16, g.bump(mid, 0.5, 0.5))
    g.link(normal, p.inputs["Normal"])
    sep = g.add("ShaderNodeSeparateXYZ")
    g.link(geo, sep.inputs[0])
    x = g.math("SUBTRACT", sep.outputs[0], ship.outputs[0])
    z = g.math("ABSOLUTE", sep.outputs[1])
    M = g.math

    def step(a, b):
        return M("GREATER_THAN", b, a)

    def bell(v):
        return M("EXPONENT", M("MULTIPLY", M("MULTIPLY", v, v), -1))

    u = M("DIVIDE", M("SUBTRACT", x, 8.0), 9.6)
    curve = M("MULTIPLY", 2.95, M("SQRT", M("MAXIMUM", M("SUBTRACT", 1, M("MULTIPLY", u, u)), 0)))
    side = M("ADD", M("MULTIPLY", step(8, x), curve), M("MULTIPLY", step(x, 8), 2.95))
    off = M("SUBTRACT", z, side)
    hull = M(
        "MULTIPLY", M("MULTIPLY", g.fit(off, 0, 0.85, 1, 0, True), M("MULTIPLY", step(-17.4, x), step(x, 17.8))), 0.95
    )
    back = M("SUBTRACT", 17.6, x)
    ahead = step(0, back)
    ray = M("SUBTRACT", z, M("ADD", M("MULTIPLY", back, 0.27), 0.1))
    bow = M(
        "MULTIPLY",
        M(
            "MULTIPLY",
            bell(M("DIVIDE", ray, M("ADD", 0.36, M("MULTIPLY", back, 0.024)))),
            M("EXPONENT", M("DIVIDE", back, -26)),
        ),
        ahead,
    )
    r2 = M("SUBTRACT", M("SUBTRACT", z, M("MULTIPLY", M("SUBTRACT", back, 9), 0.24)), 2.6)
    second = M(
        "MULTIPLY",
        M("MULTIPLY", bell(M("DIVIDE", r2, 0.7)), M("EXPONENT", M("DIVIDE", back, -30))),
        M("MULTIPLY", step(9, back), 0.45),
    )
    behind = M("SUBTRACT", -17, x)
    wide = M("ADD", 2.3, M("MULTIPLY", behind, 0.075))
    k = M("DIVIDE", z, wide)
    wake = M(
        "MULTIPLY",
        M("MULTIPLY", step(0, behind), g.fit(k, 0.7, 1.2, 1, 0, True)),
        M("EXPONENT", M("DIVIDE", behind, -38)),
    )
    wake = M("MULTIPLY", wake, M("ADD", 0.55, M("MULTIPLY", 0.7, g.fit(k, 0.35, 0.95, 0, 1, True))))
    amount = M(
        "MULTIPLY", M("MAXIMUM", M("MAXIMUM", hull, M("ADD", M("MULTIPLY", bow, 1.15), second)), wake), on.outputs[0]
    )
    a = rip(2.2, 0.4, 7, (1, 1.5, 1))
    b = rip(0.8, 0.2, 4, (1, 2, 1))
    cut = M("SUBTRACT", 0.98, M("MULTIPLY", amount, 0.62))
    froth = M(
        "MULTIPLY",
        g.fit(M("ADD", M("MULTIPLY", a, 0.62), M("MULTIPLY", b, 0.5)), cut, M("ADD", cut, 0.2), 0, 1, True),
        g.fit(amount, 0, 0.5, 0, 1),
    )
    crest = g.add("ShaderNodeAttribute", attribute_name="foam")
    caps = M("MULTIPLY", g.fit(crest.outputs["Fac"], 0.05, 0.45, 0, 1, True), g.fit(a, 0.42, 0.62, 0, 0.7, True))
    froth = M("MAXIMUM", froth, caps)
    g.put(p.inputs["Base Color"], g.mix(froth, (0.006, 0.04, 0.05), (0.86, 0.8, 0.74)))
    g.put(p.inputs["Roughness"], g.fit(froth, 0, 1, 0.05, 0.75))
    p.inputs["IOR"].default_value = 1.333
    p.inputs["Subsurface Weight"].default_value = 0


class Sea:
    """Real waves, in tiles that repeat, kept under wherever the ship has got to."""

    tile = 48

    def __init__(s, S, mat):
        me = bpy.data.meshes.new("sea")
        me.from_pydata([(0, 0, 0), (1, 0, 0), (1, 1, 0), (0, 1, 0)], [], [(0, 1, 2, 3)])
        s.o = bpy.data.objects.new("sea", me)
        S.collection.objects.link(s.o)
        me.materials.append(mat)
        m = s.m = s.o.modifiers.new("sea", "OCEAN")
        m.geometry_mode = "GENERATE"
        m.repeat_x = 9
        m.repeat_y = 7
        m.resolution = m.viewport_resolution = 9
        m.spatial_size = 70
        m.size = s.tile / 70
        m.wave_scale = 0.75
        m.wave_scale_min = 0.02
        m.choppiness = 1.15
        m.wind_velocity = 9
        m.wave_alignment = 0.35
        m.wave_direction = 0.5
        m.use_normals = False
        m.use_foam = True
        m.foam_layer_name = "foam"
        m.foam_coverage = 0.12
        m.random_seed = 4
        s.n = mat.node_tree.nodes

    def pose(s, t, ship, foaming):
        s.m.time = t * 1.15
        n = s.n
        n["clock"].outputs[0].default_value = t
        n["ship"].outputs[0].default_value = ship
        n["foaming"].outputs[0].default_value = foaming
        s.o.location = (round(ship / s.tile) * s.tile - s.tile * 4.5 + (0), -s.tile * 3.5, -0.12)


def make(f, image):
    m = bpy.data.materials.new(f["name"] or "plain")
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    g = Nodes(t)
    out = g.add("ShaderNodeOutputMaterial")
    img = g.add(
        "ShaderNodeTexImage",
        name="map",
        extension="REPEAT" if f["name"] in ("concrete", "container", "oak") else "EXTEND",
    )
    clear = g.add("ShaderNodeBsdfTransparent")

    def finish(surface, alpha):
        geo = g.add("ShaderNodeNewGeometry")
        a = g.add("ShaderNodeGroup")
        a.node_tree = air()
        g.link(g.scaled(geo.outputs["Incoming"], -1), a.inputs[0])
        lp = g.add("ShaderNodeLightPath")
        eye = g.vec("ADD", geo.outputs["Position"], g.scaled(geo.outputs["Incoming"], lp.outputs["Ray Length"]))
        ha = g.add("ShaderNodeCombineXYZ")
        ha.name = "haloAt"
        g.link(g.vec("NORMALIZE", g.vec("SUBTRACT", ha.outputs[0], eye)), a.inputs[1])
        e = g.add("ShaderNodeEmission")
        g.link(a.outputs["Color"], e.inputs[0])
        hz = g.add("ShaderNodeMixShader")
        g.link(a.outputs["Haze"], hz.inputs[0])
        g.link(surface, hz.inputs[1])
        g.link(e.outputs[0], hz.inputs[2])
        if alpha is None:
            g.link(hz.outputs[0], out.inputs[0])
            return
        mx = g.add("ShaderNodeMixShader")
        g.put(mx.inputs[0], alpha)
        g.link(clear.outputs[0], mx.inputs[1])
        g.link(hz.outputs[0], mx.inputs[2])
        g.link(mx.outputs[0], out.inputs[0])

    see = f.get("see")
    op = None
    if see:
        op = g.add("ShaderNodeMath", operation="MULTIPLY")
        op.name = "alpha"
        op.inputs[0].default_value = 1
        if f.get("map") or f.get("glowMap"):
            g.link(img.outputs[1], op.inputs[0])
    tint = g.add("ShaderNodeRGB")
    tint.name = "tint"
    c = tint.outputs[0]
    if f.get("map"):
        c = g.vec("MULTIPLY", c, img.outputs[0])
    if f["name"] == "sky":
        t.nodes.clear()
        g = Nodes(t)
        out = g.add("ShaderNodeOutputMaterial")
        dusk(g, out)
        return m
    if f["name"] == "sea":
        p = g.add("ShaderNodeBsdfPrincipled")
        ocean(g, p, None)
        finish(p.outputs[0], None)
        return m
    if f.get("flat") or f.get("custom"):
        e = g.add("ShaderNodeEmission")
        oi = g.add("ShaderNodeObjectInfo")
        g.link(g.vec("MULTIPLY", c, oi.outputs["Color"]), e.inputs[0])
        finish(e.outputs[0], op.outputs[0] if op else None)
        return m
    p = g.add("ShaderNodeBsdfPrincipled")
    p.name = "body"
    oi = g.add("ShaderNodeObjectInfo")
    c = g.vec("MULTIPLY", c, oi.outputs["Color"])
    tc = g.add("ShaderNodeTexCoord")
    off = g.add("ShaderNodeCombineXYZ")
    shift = g.math("MULTIPLY", oi.outputs["Random"], 37.0)
    for i in range(3):
        g.link(shift, off.inputs[i])
    name = f["name"]
    still = name in ("brushed", "rack", "oak", "screen", "print", "steel")
    co = tc.outputs["Object"] if still else g.vec("ADD", tc.outputs["Object"], off.outputs[0])
    p.inputs["Metallic"].default_value = f["metalness"]
    RECIPES.get(name, plastic)(g, p, c, co, oi.outputs["Random"], f)
    if f.get("glowMap"):
        gl = g.add("ShaderNodeTexImage", name="glow", extension="EXTEND")
        g.link(gl.outputs[0], p.inputs["Emission Color"])
    finish(p.outputs[0], op.outputs[0] if op else None)
    return m


def update(m, f, image):
    n = m.node_tree.nodes
    if f["name"] in ("sky", "sea"):
        return
    if f.get("map") or f.get("glowMap"):
        i = image(f.get("map") or f["glowMap"])
        if n["map"].image != i:
            n["map"].image = i
    if "alpha" in n:
        n["alpha"].inputs[1].default_value = f["opacity"]
    if f.get("custom"):
        n["tint"].outputs[0].default_value = (0.1, 0.3, 0.35, 1)
        return
    n["tint"].outputs[0].default_value = (*f["color"], 1)
    if f.get("flat"):
        return
    p = n["body"]
    g = f["glow"]
    s = max(g)
    if f.get("glowMap"):
        n["glow"].image = image(f["glowMap"])
        p.inputs["Emission Strength"].default_value = s
    elif s > 0:
        p.inputs["Emission Color"].default_value = (*[x / s for x in g], 1)
        p.inputs["Emission Strength"].default_value = s


LAST = {}


def give(sock, v):
    # Set only when it's new: these are shared, and one change has every material made again.
    now = sock.default_value
    now = tuple(now) if hasattr(now, "__len__") else (now,)
    new = tuple(v) if hasattr(v, "__len__") else (v,)
    if any(abs(a - b) > 1e-5 for a, b in zip(now, new)):
        sock.default_value = v


def light(H, sun, rim, W, UP, lamps, lamp, mats):
    key = (str(H["light"]), str(H["shot"]["eye"]), str(H["lamps"]), len(mats))
    if LAST.get("key") == key:
        return
    LAST["key"] = key
    L = H["light"]
    a = air().nodes
    rot = UP.to_3x3()
    for k in ("backdrop", "above", "halo"):
        give(a[k].outputs[0], (*L[k], 1))
    eye = Vector(H["shot"]["eye"])
    d = rot @ (Vector(L["haloAt"]) - eye).normalized()
    at = rot @ Vector(L["haloAt"])
    n = W.node_tree.nodes
    for i in range(3):
        give(n["haloDir"].inputs[i], d[i])
    give(a["haloTight"].outputs[0], 4 / max(0.05, L["haloSize"]) ** 2 * 0.35)
    give(a["haloPower"].outputs[0], L["haloPower"])
    give(a["hazeNear"].outputs[0], L["haze"][0])
    give(a["hazeFar"].outputs[0], L["haze"][1])
    for m in mats.values():
        n = m.node_tree.nodes
        if "haloAt" in n:
            for i in range(3):
                give(n["haloAt"].inputs[i], at[i])
        if "floor" in n:
            c = [x * 0.62 + y * 0.38 for x, y in zip(L["floor"], (0.34, 0.31, 0.28))]
            give(n["floor"].outputs[0], (*c, 1))
            give(n["gloss"].outputs[0], L["gloss"])
    for o, c, p, d, s in (
        (sun, "sun", L["sunPower"], L["sunFrom"], L["sunSize"] * 2),
        (rim, "rim", L["rimPower"] * 0.7, L["rimFrom"], 0.25),
    ):
        o.data.color = L[c]
        o.data.energy = p * 1.5
        o.data.angle = s
        o.matrix_world = (rot @ Vector(d)).to_track_quat("Z", "Y").to_matrix().to_4x4()
    n = W.node_tree.nodes
    give(n["sky"].outputs[0], (*L["sky"], 1))
    give(n["skyPower"].outputs[0], L["skyPower"] * 0.8)
    bpy.context.scene.view_settings.exposure = math.log2(max(0.05, L["exposure"]))
    live = set()
    for lit in H["lamps"]:
        k = lit["id"]
        live.add(k)
        if k not in lamps:
            lamps[k] = lamp(f"lamp{k}", "SPOT" if lit["spot"] else "POINT")
        o = lamps[k]
        d = o.data
        d.color = lit["color"]
        d.energy = lit["power"] * 40
        d.shadow_soft_size = 0.12
        if lit["spot"]:
            d.spot_size = lit["spot"]["angle"] * 2
            d.spot_blend = lit["spot"]["soft"]
            e = UP @ Vector(lit["at"])
            o.matrix_world = Matrix.Translation(e) @ (
                (UP @ Vector(lit["to"]) - e).to_track_quat("-Z", "Y").to_matrix().to_4x4()
            )
        else:
            o.matrix_world = Matrix.Translation(UP @ Vector(lit["at"]))
    for k, o in lamps.items():
        o.hide_render = k not in live
