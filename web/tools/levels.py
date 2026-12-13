"""Extract the Unity menu and three rooms to small, browser-ready instance lists.
Run at the repo root with Python, PyYAML, NumPy and SciPy.
"""

from pathlib import Path
import copy, json, re
from functools import lru_cache
import numpy as np
from scipy.spatial.transform import Rotation
import yaml

assets = Path("Assets")
paths = {
    re.search("guid: (\\w+)", p.read_text())[1]: p.with_suffix("")
    for p in assets.rglob("*.meta")
    if "guid: " in p.read_text()
}
roles = {
    "Miror_floor_triangle": "mirror",
    "MovingTower": "tower",
    "Spawn": "spawn",
    "Player_cabine": "cabin",
    "Exit": "exit",
    "Interruptor": "receiver",
    "SecurityCamRig": "camera",
}
skip = {
    "SceneControler",
    "Level_button",
    "PauseMenu",
    "Ambience",
    "FlatRig",
    "RandomSounds",
    "TeportationManager",
}
meshes = {
    10202: "box",
    10206: "cylinder",
    10207: "sphere",
    10208: "capsule",
    10209: "plane",
    -4521233821620658040: "Wall_Tech_opened",
    -4828790080061949691: "pipes",
    -5390393363357737869: "Ceil_Corner",
    -5641670161452961795: "Ceil_tech",
    -6343086628222001670: "Floor_Tile",
    2619086233303812490: "Door",
    7153037065885832079: "Floor_Corner",
    9018295561316880979: "Wall_Tech",
    3969030680396988493: "Pilier_Corner",
    2617753387108116167: "tige_miroir",
    8940084664324175646: "Socle_miroir",
}
FBX_ROOT = -8679921383154817045
flip = np.diag([1, 1, -1, 1])


def transform(obj):
    m = np.eye(4)
    m[:3, 3] = list(obj["m_LocalPosition"].values())
    m[:3, :3] = Rotation.from_quat(
        list(obj["m_LocalRotation"].values())
    ).as_matrix() @ np.diag(list(obj["m_LocalScale"].values()))
    return m


def pack(matrix):
    # Three.Matrix4.set() in row order, omit affine last row
    vals = (flip @ matrix @ flip)[:3].flatten().round(6)
    return [int(x) if x.is_integer() else float(x) for x in vals]


@lru_cache(None)
def read(path):
    docs = {}
    groups = re.split(
        r"^--- !u!(\d+) &(-?\d+)(?: stripped)?\n", path.read_text(), flags=re.M
    )
    for i in range(1, len(groups), 3):
        tag, key, source = groups[i : i + 3]
        if tag in ("1", "4", "23", "33", "104", "108", "114", "224", "1001"):
            data = next(iter(yaml.load(source, Loader=yaml.CSafeLoader).values()))
            data["type"] = int(tag)
            docs[int(key)] = data
    return docs


def changes(instance):
    return {
        (mod["target"]["fileID"], mod["propertyPath"]): mod["value"]
        for mod in instance["m_Modification"]["m_Modifications"]
    }


def apply(docs, mods):
    for (key, prop), value in mods.items():
        if key not in docs:
            continue
        if prop.startswith(("m_LocalScale.", "m_LocalPosition.", "m_LocalRotation.")):
            name, axis = prop.split(".")
            if name in docs[key]:
                docs[key][name][axis] = float(value)
        elif prop in ("m_IsActive", "m_Enabled", "m_Name", "isMovable", "isRotable"):
            docs[key][prop] = value


def instance_transform(root, mods):
    obj = {
        "m_LocalPosition": dict.fromkeys("xyz", 0),
        "m_LocalScale": dict.fromkeys("xyz", 1),
        "m_LocalRotation": dict(x=0, y=0, z=0, w=1),
    }
    apply({root: obj}, mods)
    return transform(obj)


def build(path):
    level = {"pieces": [], "lights": [], "actors": []}
    docs = read(path)
    render = next(d for d in docs.values() if d["type"] == 104)
    if render["m_Fog"]:
        level["fog"] = {
            "color": list(render["m_FogColor"].values())[:3],
            "mode": render["m_FogMode"],
            "density": render["m_FogDensity"],
        }
    required = set()
    for inst in docs.values():
        if inst["type"] != 1001:
            continue
        for mod in inst["m_Modification"]["m_Modifications"]:
            if mod["propertyPath"].startswith("activableGameObjects.Array.data["):
                obj = docs.get(mod["objectReference"]["fileID"])
                if obj:
                    required.add(obj["m_PrefabInstance"]["fileID"])

    def visit(path, outer, mods, actor=None, instance=0):
        name = path.stem
        if name in skip:
            return
        if path.suffix == ".fbx":
            mat = outer @ instance_transform(FBX_ROOT, mods)
            actor["pieces"].append([name, pack(mat)])
            return
        local = copy.deepcopy(read(path))
        apply(local, mods)

        @lru_cache(None)
        def nested_changes(key):
            nested = changes(local[key])
            for (ident, prop), value in mods.items():
                ref = local.get(ident)
                if ref is None:
                    # A nested prefab's local file ID is derived by XOR.
                    nested[(ident ^ key) & 0x7FFFFFFFFFFFFFFF, prop] = value
                elif (
                    prop.startswith("m_LocalRotation.")
                    and ref.get("m_PrefabInstance", {}).get("fileID") == key
                    and ref["m_CorrespondingSourceObject"]["fileID"] == FBX_ROOT
                ):
                    # The mirror face is a stripped Transform. Its rotation lives
                    # on the signed FBX root, shared by the prism and indicator.
                    nested[FBX_ROOT, prop] = value
            return nested

        @lru_cache(None)
        def world(t):
            if t == 0:
                return outer
            obj = local[t]
            if "m_GameObject" not in obj:
                key = obj["m_PrefabInstance"]["fileID"]
                inst = local[key]
                parent = world(inst["m_Modification"]["m_TransformParent"]["fileID"])
                if parent is None:
                    return None
                root = obj["m_CorrespondingSourceObject"]["fileID"]
                return parent @ instance_transform(root, nested_changes(key))
            go = local[obj["m_GameObject"]["fileID"]]
            if not go["m_IsActive"]:
                return None
            parent = world(obj["m_Father"]["fileID"])
            if parent is not None:
                return parent @ transform(obj)

        if name in roles:
            t = next(
                i
                for i, v in local.items()
                if v["type"] == 4 and v.get("m_Father", {}).get("fileID") == 0
            )
            root = world(t)
            if root is None:
                return
            actor = {"type": roles[name], "matrix": pack(root), "pieces": []}
            if name == "Miror_floor_triangle":
                actor["required"] = instance in required
            level["actors"].append(actor)
        target = actor or level
        for key, d in local.items():
            if d["type"] == 1001:
                parent = world(d["m_Modification"]["m_TransformParent"]["fileID"])
                if parent is not None:
                    visit(
                        paths[d["m_SourcePrefab"]["guid"]],
                        parent,
                        nested_changes(key),
                        actor,
                        key,
                    )
            if d["type"] != 1 or "m_Component" not in d:
                continue
            objs = [
                local[c["component"]["fileID"]]
                for c in d["m_Component"]
                if c["component"]["fileID"] in local
            ]
            bytype = {o["type"]: o for o in objs}
            if 4 not in bytype:
                continue
            mat = world(d["m_Component"][0]["component"]["fileID"])
            if mat is None:
                continue
            label = d["m_Name"]
            for comp in objs:
                if comp["type"] != 114:
                    continue
                script = paths.get(comp["m_Script"]["guid"], Path("?")).stem
                if script == "ControlableInteractable":
                    actor["movable"] = bool(comp.get("isMovable", True))
                    actor["rotatable"] = bool(comp.get("isRotable", True))
                if script == "Laser":
                    target["laser"] = pack(mat)
                if script == "LaserSensor" and actor["type"] == "receiver":
                    actor["sensor"] = pack(mat)
                if script in ("TeleportAwareness", "ExitTeleportation"):
                    dest = comp["transformOfDestination"]["fileID"]
                    actor["dest"] = pack(world(dest) if dest else mat)
            if 108 in bytype and bytype[108]["m_Enabled"]:
                l = bytype[108]
                level["lights"].append(
                    [
                        pack(mat),
                        list(l["m_Color"].values())[:3],
                        l["m_Intensity"],
                        l["m_Range"],
                        l["m_Type"],
                        *([l["m_SpotAngle"], l["m_InnerSpotAngle"]] if l["m_Type"] == 0 else []),
                    ]
                )
            if 33 not in bytype or 23 not in bytype or not bytype[23]["m_Enabled"]:
                continue
            if re.search("witness|coll?ider|Bounding Box", label, re.I):
                continue
            meshid = bytype[33]["m_Mesh"]["fileID"]
            mesh = meshes.get(meshid, re.sub(" \\(\\d+\\)$", "", label))
            target["pieces"].append(
                [mesh, pack(mat), label]
                if meshid < 20000 and meshid > 0
                else [mesh, pack(mat)]
            )

    visit(path, np.eye(4), {})
    return level


if __name__ == "__main__":
    for i, name in enumerate(["Menu", "Level_1", "Level_2_d", "level_3_d"]):
        level = build(assets / "Scenes" / (name + ".unity"))
        print(i, len(level["pieces"]), len(level["lights"]), len(level["actors"]))
        filename = f"level{i}" if i else "menu"
        Path(f"web/public/{filename}.json").write_text(
            json.dumps(level, separators=(",", ":")) + "\n"
        )
