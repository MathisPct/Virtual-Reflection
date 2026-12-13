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

## Level 4 · The complex

Enter through the exit of level 3 or select **4** in the level menu. The main beam crosses two decks connected by a vertical shaft. Each fixed splitter also sends a beam along a catwalk. Use all mirrors on that side circuit to illuminate its receiver and raise the shutter on the main line. Both circuits must stay powered while you aim the final mirror. Select **Sortir** to finish.

Look around for the security cameras hanging from the ceiling. Click or tap a camera in sight to travel to it. Once a shutter opens, look back towards the splitter and find the next camera through the opening. Look up inside the shaft. The pause menu lets you return to your previous viewpoint or the entrance.

- **Unity PC** — Click a mirror, then rotate with A/Q and E or right drag. Hold Shift to fine-tune. Escape opens the seed field and restart controls. The scene builds at runtime. Set **Initial Seed** on the main camera to replay a particular layout in the editor, or leave 0 for random generation.
- **Web** — The pause menu's **Graine** button opens seed entry and link sharing. A URL ending in `?seed=42` opens that layout directly.
- **Seeds** — Enter the same integer from 1 through 999999 on either platform to reproduce the layout, starting angles and camera placements. Restart keeps the current seed. A new seed changes the route and the number of mirrors (5–7).

The generators in [ComplexPlan.cs](Assets/Scripts/Complex/ComplexPlan.cs) and [complex.js](web/src/complex.js) use identical xorshift32 draws. Keep the draw order synchronized. **Tools → Virtual Reflection → Check level 4** in Unity exercises 10,000 seeds without loading the scene. The web tests use the same reference seed and also check the sight lines between cameras, gate animations and exit.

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
