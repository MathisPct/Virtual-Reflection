# Virtual Reflection

**[Browser version · Three.js](web/README.md)** — [controls, setup and screenshots](web/README.md#captures). The Unity project remains in the repository root.

![VirtualReflection](https://user-images.githubusercontent.com/57356459/175767568-a9f83914-9f9c-4a56-90e8-2105f2b6a476.jpg)

Puzzle game in a mysterious sci-fi world: direct laser beams using mirrors, remote-control objects from fixed vantage points (workstations, security cameras...), and teleport yourself between those anchors to reach the end of each room.

The game was originally developed in **VR** (OpenXR / XR Interaction Toolkit). It has been **ported to a classic 3D "flat" version** — playable on a standard monitor with mouse + keyboard, no headset required.

## Launch the game

**From the Unity editor:**
1. Open the project with **Unity 2020.3.18f1** (the version it was built with)
2. Open the scene `Assets/Scenes/Menu.unity`
3. Press **Play**

**Standalone build:**
1. Menu `File → Build Settings`
2. The 6 scenes are registered in order (`Menu`, `Level_1`, `Level_2_d`, `level_3_d`, `Level_4`, `GameEnded`)
3. Platform *PC, Mac & Linux Standalone* → `Windows x86_64` → **Build**

Or from the command line:

```
"C:\Program Files\Unity\Hub\Editor\2020.3.18f1\Editor\Unity.exe" ^
  -batchmode -quit -projectPath D:\Projets\Virtual-Reflection ^
  -buildWindows64Player Builds\VirtualReflection.exe
```


## Controls (3D version)

| Action | Input |
|---|---|
| Look around from the current vantage point | Hold **middle mouse button** (or **right button** when nothing is selected) and drag |
| Teleport to an anchor (spawn, cabin, security camera...) | Hover it with the cursor (a reticle appears), **left click** |
| Select / take control of an object (mirror, robot tower...) | **Left click** on the object |
| Move the selected object | **ZQSD / WASD** or **arrow keys** (relative to the view) |
| Rotate the selected object | **A/Q** and **E** keys, or hold **right mouse button** and move the mouse |
| Release the selected object | **Left click** on empty space or on another object |
| Open / close the pause menu | **Escape** or **L** |
| Previous camera / return to spawn | Pause menu buttons |

The keyboard bindings are physical-key based: the **A/Q** rotation and **ZQSD** movement keys line up naturally on both AZERTY and QWERTY keyboards.

## Level 4 · The return gallery

[Play level 4](https://mathispct.github.io/Virtual-Reflection/?niveau=4) or enter it from level 3. The locked exit and the dark receiver beside it are the first things you see. Find the suspended cameras in the environment and follow the red light across the catwalks. Two of the six mirrors slide one notch at a time with the arrow keys. Use **A/Q** and **E** to rotate, and hold **Shift** for fine adjustments.

<details>
<summary>How the circuit works</summary>

Light the red lock. The gate opens and a mirror rises onto its rail. The lock stays on when you redirect the original beam across the bridge.

The first red input at the transformer brings the cyan source and its three mirrors online. Each input has its own indicator. Only both colours together produce a white beam. It travels through the central duct to the entrance, lifting the partition and revealing a shorter route back to the exit.

</details>

Unity and Three.js share [the floor plan, partitions, camera poses and mirror positions](Assets/Resources/Level4.json). Each cell spans six metres. A dot marks a standard bay, a dash a bridge, an H a double-height bay and a space a solid area. The layout and starting angles are fixed. Restarting resets the gate and all six mirrors.

In Unity, **Tools → Virtual Reflection → Check level 4** verifies the optical circuit and camera clearance under low ceilings. In `web/`, `npm test` also follows visible cameras in landscape and portrait and checks the shortcut back to the exit.

## Digital transit (teleportation)

Teleporting no longer fades to black: the player **flies** to the anchor along a slight arc (`TeleportationManager`, duration based on the distance, 0.7–1.6 s). During the flight the world reveals what it really is — a digital construct (`TeleportTransitEffect` on the `FlatRig`):

- every mesh gets the `DigitalTransit` overlay (`Assets/Ressources/Shaders/DigitalTransit.shader`): world-space grid, falling "matrix" glyphs, fresnel rim, real surfaces darkened, revealed by a wave expanding from the departure point;
- wider field of view, lens distortion, chromatic aberration, red-orange tint.

In level 4, the flight arc follows the available clearance under ceilings and the gate lintel. A pause-menu return across a gap in the building switches views instantly.

Passing through walls is part of the fiction: the player is data travelling through the simulation. The legacy black fade is still available (`Use Transit Flight` off on the TeleportationManager).

## Backrooms atmosphere

`BackroomsAmbience` (on the `FlatRig`) makes the facility feel alive and watching you. A **tension** level rises with the share of laser sensors currently lit (maximum once the room is unlocked):

- point/spot lights and emissive tubes flicker like dying fluorescent tubes, more and more often, with occasional full blackouts;
- procedural electrical hum (cut during blackouts), crackles on each flicker, a heartbeat that speeds up;
- runtime post-processing volume: sickly fluorescent tint, desaturation, grain, chromatic glitches and a vignette that pulses with the heartbeat.

All parameters are tweakable in the inspector; `Override Tension` lets you preview any level of tension in play mode.

The camera (`CameraLook`) gives the character some subtle weight while avoiding motion sickness: rotation is direct (1:1 with the mouse, no inertia, no roll). Only when the player stays still, a barely perceptible breathing (slightly faster as the tension rises) and a tiny head drift fade in; they fade out as soon as the player rotates. A soft dip without bounce follows each teleport.

## Ending

The `GameEnded` scene (loaded by the exit of level 4) is a short cinematic:

1. the player materializes inside a closed cube built from the level wall, floor and ceiling prefabs, and can look around for a few seconds;
2. the view turns back to the wall in front, then the camera slowly **pulls back** through the wall behind;
3. the cube turns out to be one cell of a **grid of 6 × 5 identical cells glued together** (the same simulation, run for other subjects: cyan strips = solved, orange = still stuck), while the fog thins out and lights come up;
4. captions appear, **left click** (or Space / Enter) returns to the main menu.

`SimulationLattice` (on the `Ending` object) measures the prefabs, builds the player's cell and copies it (without its front wall) for the other cells, kept hidden until the travelling starts. `EndingSequence` drives the timeline (durations, travelling distance, fog, lights, captions are all in the inspector).

## Controls (VR legacy)

The original VR version was playable with Vive/Index style controllers: point at an anchor and press **trigger** to teleport, **hold trigger** on an object to control it, right trackpad to move it, left trackpad to rotate it.

## Team & Project

- Engine: **Unity 2020.3.18f1** (URP 10.6, Input System, TextMeshPro/uGUI)
- Original VR stack: OpenXR + XR Interaction Toolkit (removed by the 3D port — see git history)

### Scripts

- `Assets/Scripts/Teleportation` — anchors (`TeleportAwareness`), teleport sequencing with fade + history (`TeleportationManager`)
- `Assets/Scripts/Actors` — `Player` rig, `ControlableInteractable` (objects the player can pilot)
- `Assets/Scripts/Interaction` — `FlatInteractor` (mouse point & click) and `CameraLook` (free-look)
- `Assets/Scripts/Interractable` — laser reflection, mirrors, doors, sensors and witnesses
- `Assets/Editor/Port3D` — the one-shot editor tool used during the VR → 3D port
