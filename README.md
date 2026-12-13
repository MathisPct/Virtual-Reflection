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

## Level 4 · The optical workshop

Leave level 3 or choose **4** in the level menu. Look for suspended cameras and select one in sight to travel to it. Look up inside the shaft. Pause lets you retrace your steps, return to the entrance or open the instructions.

Each deck has two wings around a rotating RGB prism. In the rail bay, move the carriage with the left and right arrows. Rotate it to aim at either bank. Rotate the prism to change the colour sent down the rail. Use **A/Q** and **E** or right drag for rotation, and Shift for fine mirror adjustments.

1. Match the first socket to power a lift in the mirror wing. The bars above each socket show its place in the sequence.
2. When **Étalonnage** appears, keep the lift powered and align the mirrors across the hall. Some mirrors slide along a short rail. The receiver remembers the first exposure, even after a timeout.
3. Return to the carriage. Feed the intermediate relay if present. The last socket routes light back over the workshop. Combine the rail colour and the direct beam to latch the lift. Red and green make yellow, green and blue make cyan, red and blue make magenta.
4. Keep the final mix powered and light the side receiver to open the shutter. Both decks must remain powered for the last mirror. Choose **Complexe suivant** to continue with a new seed at the same difficulty or **Sortir** to play the ending.

| Mode | Time between sockets | Calibration |
| --- | --- | --- |
| Libre | Unlimited | None |
| Défi (default) | 30 seconds | Upper deck |
| Expert | 15 seconds | Both decks |

The timer only runs after leaving a correct socket. Pause stops the clock. If the lift drops, power the first socket again. Mirror angles and rail positions are retained.

### Seeds and implementation

Use **Pause → Graine** on the web or the Unity pause menu to launch a seed from 1 to 999999 at a chosen difficulty. A URL ending in `?seed=42&mode=1` starts Défi. Modes 0 and 2 select Libre and Expert. **Recommencer** keeps the current seed and mode. In the Unity editor, **Initial Seed** on the main camera sets the first layout, or 0 selects a random seed.

The [Unity prefabs](Assets/Prefabs/Complex) hold the meshes, colliders and indicator bindings. [WorkshopPart.cs](Assets/Scripts/Complex/WorkshopPart.cs) controls the visible parts. The [Three.js factories](web/src/complex-parts.js) build the same modules with shared geometry and materials. [Workshop.cs](Assets/Scripts/Complex/Workshop.cs) and [workshop.js](web/src/workshop.js) own colour routing, contact order, lift motion, memory and timing. Keep the xorshift32 draw order in [ComplexPlan.cs](Assets/Scripts/Complex/ComplexPlan.cs) and [complex.js](web/src/complex.js) synchronized.

**Tools → Virtual Reflection → Check level 4** exercises 10,000 seeds without loading the scene. In `web/`, run `npm test` for the regular suite or `CHECK_COMPLEX=1 npm test` to navigate 10,000 additional layouts using the projected camera targets.

## Digital transit (teleportation)

Teleporting no longer fades to black: the player **flies** to the anchor along a slight arc (`TeleportationManager`, duration based on the distance, 0.7–1.6 s). During the flight the world reveals what it really is — a digital construct (`TeleportTransitEffect` on the `FlatRig`):

- every mesh gets the `DigitalTransit` overlay (`Assets/Ressources/Shaders/DigitalTransit.shader`): world-space grid, falling "matrix" glyphs, fresnel rim, real surfaces darkened, revealed by a wave expanding from the departure point;
- wider field of view, lens distortion, chromatic aberration, red-orange tint.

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
