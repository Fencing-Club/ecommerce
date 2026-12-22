# Shoots frames the film handed over, in Blender's Cycles. scripts/shoot.ts runs it.
# Usage: blender -b -P shoot.py -- <handed over> <pictures> <samples> <percent of 1920x1080> <frame...>
#
# A frame is quick to shoot when little has changed since the last. A new object, a new picture, or a change to anything
# the materials share has Blender go over the whole scene again, which takes longer than the frame. So everything a crowd
# will need is there from the start and waits out of sight, a print that changes is read again in place, and nothing is
# set that hasn't changed. That only holds within one scene, so shoot one scene at a time: what's left of another still
# changes how this one's metal shines.
import json
import math
import os
import struct
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import finishes  # noqa: E402

source, output, samples, scale, *frames = sys.argv[sys.argv.index("--") + 1 :]
frames = [int(frame) for frame in frames]
os.makedirs(output, exist_ok=True)

# The film's y points up, and Blender's z does.
UP = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
# A shape with more triangles than this, all its copies together, glows without lighting the room.
MOST_LIT = 2500

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def set_up():
    scene.render.engine = "CYCLES"
    preferences = bpy.context.preferences.addons["cycles"].preferences
    preferences.compute_device_type = "OPTIX"
    preferences.get_devices()
    for device in preferences.devices:
        device.use = device.type == "OPTIX"
    cycles = scene.cycles
    cycles.device = "GPU"
    cycles.samples = int(samples)
    cycles.use_adaptive_sampling = True
    cycles.adaptive_threshold = 0.02
    cycles.use_denoising = True
    cycles.denoiser = "OPTIX"
    cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    cycles.max_bounces = 8
    cycles.diffuse_bounces = 3
    cycles.glossy_bounces = 4
    cycles.transmission_bounces = 6
    cycles.transparent_max_bounces = 12
    cycles.sample_clamp_indirect = 6
    cycles.caustics_reflective = False
    cycles.caustics_refractive = False
    cycles.use_light_tree = True
    render = scene.render
    render.use_persistent_data = True
    render.resolution_x = 1920
    render.resolution_y = 1080
    render.resolution_percentage = int(scale)
    render.image_settings.file_format = "JPEG"
    render.image_settings.quality = 95
    scene.view_settings.view_transform = "Khronos PBR Neutral"


def add(name, data):
    thing = bpy.data.objects.new(name, data)
    scene.collection.objects.link(thing)
    return thing


def lamp(name, kind):
    return add(name, bpy.data.lights.new(name, kind))


set_up()
world = bpy.data.worlds.new("sky")
scene.world = world
finishes.sky(world)
camera = add("camera", bpy.data.cameras.new("camera"))
scene.camera = camera
sun, rim = lamp("sun", "SUN"), lamp("rim", "SUN")

shapes, prints, materials, things, lamps = {}, {}, {}, {}, {}
sea = None

# What each thing was last given, so only what's changed is given again.
given = {}


def fresh(key, value):
    if given.get(key) == value:
        return False
    given[key] = value
    return True


def shape(key):
    """A shape as it was handed over: its points, normals, places on its print, and triangles."""
    if key in shapes:
        return shapes[key]
    with open(f"{source}/shape/{key}.shape", "rb") as file:
        raw = file.read()
    count, corners, printed, _ = struct.unpack("<4I", raw[:16])
    at = 16
    points = np.frombuffer(raw, "<f4", count * 3, at)
    at += count * 12
    normals = np.frombuffer(raw, "<f4", count * 3, at)
    at += count * 12
    if printed:
        places = np.frombuffer(raw, "<f4", count * 2, at).reshape(-1, 2)
        at += count * 8
    triangles = np.frombuffer(raw, "<u4", corners, at).reshape(-1, 3)
    # Blender refuses a triangle with no area.
    a, b, c = (points.reshape(-1, 3)[triangles[:, corner]] for corner in range(3))
    triangles = triangles[np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1e-12]
    mesh = bpy.data.meshes.new(key)
    mesh.vertices.add(count)
    mesh.vertices.foreach_set("co", points)
    mesh.loops.add(len(triangles) * 3)
    mesh.loops.foreach_set("vertex_index", triangles.ravel().astype("i4"))
    mesh.polygons.add(len(triangles))
    mesh.polygons.foreach_set("loop_start", np.arange(0, len(triangles) * 3, 3, dtype="i4"))
    if printed:
        mesh.uv_layers.new(name="UVMap").data.foreach_set("uv", places[triangles.ravel()].ravel())
    mesh.update(calc_edges=True)
    mesh.polygons.foreach_set("use_smooth", np.ones(len(triangles), dtype=bool))
    mesh.normals_split_custom_set_from_vertices(normals.reshape(-1, 3))
    shapes[key] = mesh
    return mesh


def part(key, reach):
    """A shape drawn only as far as `reach`, as a line that's still being drawn is."""
    name = f"{key}@{reach}"
    if name not in shapes:
        mesh = shape(key).copy()
        cut = bmesh.new()
        cut.from_mesh(mesh)
        cut.faces.ensure_lookup_table()
        bmesh.ops.delete(cut, geom=cut.faces[reach // 3 :], context="FACES")
        cut.to_mesh(mesh)
        cut.free()
        mesh.name = name
        shapes[name] = mesh
    return shapes[name]


def picture(its):
    """The picture on a print, read again in place when it's changed."""
    if not its:
        return None
    name = its["id"].split("-")[0]
    path = os.path.abspath(f"{source}/print/{its['id']}.png")
    if name not in prints:
        prints[name] = bpy.data.images.load(path)
        given[("print", name)] = path
    elif fresh(("print", name), path):
        prints[name].filepath = path
        prints[name].reload()
    return prints[name]


def material(key, spec):
    if key not in materials:
        materials[key] = finishes.make(spec, picture)
    if fresh(("material", key), json.dumps(spec)):
        finishes.update(materials[key], spec, picture)
    return materials[key]


def matrix(numbers):
    return Matrix(np.asarray(numbers, dtype=float).reshape(4, 4).T.tolist())


finished = {}


def spare(mesh):
    """A place of its own, far under everything, for a second of what may only be there once."""
    spot = len(finished)
    twin = add("twin", mesh)
    twin.matrix_world = Matrix.Translation((spot % 200 * 3 - 300, spot // 200 * 3 + 60, -5000)) @ Matrix.Scale(0.1, 4)
    twin.visible_diffuse = twin.visible_glossy = twin.visible_transmission = False
    twin.visible_volume_scatter = twin.visible_shadow = False


def wearing(mesh, finish):
    """The mesh in its finish, shared by everything that has both, so it's only built once.

    A finish set on the object gives every object a mesh of its own. Cycles also moves the mesh of what there's only one
    of, and builds it again whenever anything moves, so there's always a spare. What's still being drawn changes shape
    anyway.
    """
    key = (mesh.name, finish.name_full)
    if key not in finished:
        finished[key] = dressed = mesh.copy()
        dressed.materials.append(finish)
        if "@" not in mesh.name:
            spare(dressed)
    return finished[key]


def stand(key, mesh, finish, seen, casts):
    mesh = wearing(mesh, finish)
    thing = things.get(key)
    if thing is None:
        thing = things[key] = add(key, mesh)
    if fresh((key, "mesh"), mesh.name):
        thing.data = mesh
    if fresh((key, "seen"), (seen, casts)):
        lights = finish.name != "sky"
        thing.visible_camera = thing.visible_glossy = seen
        thing.visible_diffuse = seen and lights
        thing.visible_shadow = casts and lights
    return thing


waiting = {}


def put_away(key):
    """Out of sight, far under everything, each in a place of its own."""
    spot = waiting.setdefault(key, len(waiting))
    place = Matrix.Translation((spot % 200 * 3 - 300, spot // 200 * 3 - 60, -5000))
    things[key].matrix_world = place @ Matrix.Scale(0.1, 4)
    given.pop((key, "matrix"), None)


def pose_sea(head, numbers):
    """The sea is Blender's own, with foam along the ship when it's there."""
    global sea
    named = {head["finishes"][thing["finish"]]["name"]: thing for thing in head["things"]}
    wet, wake = named.get("sea"), named.get("foam")
    if wet:
        finish = material(wet["finish"], head["finishes"][wet["finish"]])
        sea = sea or finishes.Sea(scene, finish)
        sea.pose(head["at"], float(numbers[(wake or wet)["matrices"] + 12]), 1 if wake else 0)
    if sea and sea.o.hide_render == bool(wet):
        sea.o.hide_render = not wet


def pose_crowd(thing, numbers, mesh, finish, seen, casts):
    """Many of one shape. Any shrunk to nothing isn't there yet."""
    count, at, tints = thing["count"], thing["matrices"], thing["tints"]
    whole = numbers[thing["world"] : thing["world"] + 16]
    places = numbers[at : at + count * 16].reshape(count, 16)
    there = np.abs(places[:, :3]).sum(1) > 1e-3
    if fresh(("crowd", thing["id"]), count):
        for each in np.nonzero(~there)[0]:
            key = f"{thing['id']}.{each}"
            if key not in things:
                stand(key, mesh, finish, seen, casts)
                put_away(key)
    moved = fresh(("crowd's place", thing["id"]), whole.tobytes())
    base = UP @ matrix(whole)
    live = set()
    for each in np.nonzero(there)[0]:
        key = f"{thing['id']}.{each}"
        live.add(key)
        it = stand(key, mesh, finish, seen, casts)
        if fresh((key, "matrix"), places[each].tobytes()) or moved:
            it.matrix_world = base @ matrix(places[each])
        if tints is not None:
            tint = numbers[tints + each * 3 : tints + each * 3 + 3]
            if fresh((key, "tint"), tint.tobytes()):
                it.color = (*map(float, tint), 1)
    return live


def pose(head, numbers):
    """Everything in the frame, where it stands. Answers with what's there."""
    live, triangles = set(), {}
    for thing in head["things"]:
        spec = head["finishes"][thing["finish"]]
        if spec["name"] in ("sea", "foam"):
            continue
        mesh = shape(thing["shape"]) if thing["reach"] is None else part(thing["shape"], thing["reach"])
        finish = material(thing["finish"], spec)
        seen, casts = not thing["hidden"], bool(thing["shadow"] or thing["hidden"])
        triangles[thing["finish"]] = triangles.get(thing["finish"], 0) + len(mesh.polygons) * (thing["count"] or 1)
        if thing["count"] is not None:
            live |= pose_crowd(thing, numbers, mesh, finish, seen, casts)
            continue
        key = str(thing["id"])
        live.add(key)
        it = stand(key, mesh, finish, seen, casts)
        place = numbers[thing["matrices"] : thing["matrices"] + 16]
        if fresh((key, "matrix"), place.tobytes()):
            it.matrix_world = UP @ matrix(place)
    # What's been put away still shines, and would take light samples from what's here. Cycles only notices the change
    # when it's told of it.
    for key in materials:
        way = "AUTO" if 0 < triangles.get(key, 0) < MOST_LIT else "NONE"
        if fresh(("lights", key), way):
            materials[key].cycles.emission_sampling = way
            materials[key].update_tag()
    return live


def aim(shot):
    eye, target = UP @ Vector(shot["eye"]), UP @ Vector(shot["target"])
    turned = (target - eye).to_track_quat("-Z", "Y").to_matrix().to_4x4()
    camera.matrix_world = Matrix.Translation(eye) @ turned @ Matrix.Rotation(-(shot.get("roll") or 0), 4, "Z")
    lens = camera.data
    lens.sensor_fit = "VERTICAL"
    lens.angle = math.radians(shot["fov"])
    lens.clip_end = 1000
    lens.dof.use_dof = shot["aperture"] > 0
    lens.dof.focus_distance = shot["focus"]
    lens.dof.aperture_fstop = max(0.05, lens.lens * 1e-3 / (2 * max(1e-5, shot["aperture"])))


shown = set()
for frame in frames:
    with open(f"{source}/frame/{frame}.frame", "rb") as file:
        raw = file.read()
    (length,) = struct.unpack("<I", raw[:4])
    head, numbers = json.loads(raw[4 : 4 + length]), np.frombuffer(raw, "<f4", offset=4 + length)
    pose_sea(head, numbers)
    live = pose(head, numbers)
    for key in shown - live:
        put_away(key)
    shown = live
    aim(head["shot"])
    finishes.light(head, sun, rim, world, UP, lamps, lamp, materials)
    scene.render.filepath = os.path.abspath(f"{output}/{frame:05d}.jpg")
    scene.frame_set(frame)
    bpy.ops.render.render(write_still=True)
