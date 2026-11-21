using System.Collections.Generic;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.UI;
using UnityEngine.Rendering.Universal;
using UnityEngine.SceneManagement;
using Assets.Scripts;
using Assets.Scripts.XRExtension;

/// <summary>
/// One-shot batch tool that ports the VR project to the flat 3D version:
///  1. Fixes the PauseMenu prefab (strips its EventSystem + leftover XR raycaster,
///     rebinds it to the FlatControls input asset).
///  2. Builds the FlatRig prefab (camera + FlatInteractor + CameraLook + EventSystem + Fader).
///  3. For each game scene: destroys the VR Handling instance (keeping the Pause
///     menu instances), removes leftover XR components, then places a FlatRig
///     where the old camera was.
///  4. Deletes the obsolete VR Handling prefab.
///  5. Validates everything.
///
/// Run in batch mode:
/// Unity.exe -batchmode -quit -projectPath &lt;path&gt; -executeMethod Port3DTool.RunAll -logFile port3d.log
/// </summary>
public static class Port3DTool
{
    private const string FlatControlsPath = "Assets/Input/FlatControls.inputactions";
    private const string FlatRigPrefabPath = "Assets/Prefabs/Actors/FlatRig.prefab";
    private const string VRHandlingPrefabPath = "Assets/Prefabs/Actors/VR Handling.prefab";
    private const string FaderPrefabPath = "Assets/Prefabs/UI/Fader.prefab";
    private const string PauseMenuPrefabPath = "Assets/Prefabs/UI/PauseMenu.prefab";
    private const string MenuUIPrefabPath = "Assets/Prefabs/UI/Menu.prefab";
    private const string ReticlePrefabPath = "Assets/Prefabs/Interactables Prefab/Reticles/teleportReticle.prefab";

    private static readonly string[] GameScenes =
    {
        "Menu",
        "Level_1",
        "Level_2_d",
        "level_3_d",
        "GameEnded"
    };

    // ---------------------------- entry points ----------------------------

    public static void RunAll()
    {
        Log("===== Port3D RunAll start =====");

        InputActionAsset controls = AssetDatabase.LoadAssetAtPath<InputActionAsset>(FlatControlsPath);
        if (controls == null)
        {
            Error("FlatControls input asset not found at " + FlatControlsPath);
            return;
        }

        GameObject reticlePrefab = AssetDatabase.LoadAssetAtPath<GameObject>(ReticlePrefabPath);
        GameObject faderPrefab = AssetDatabase.LoadAssetAtPath<GameObject>(FaderPrefabPath);

        FixCabineZoneCollider();
        FixPauseMenuPrefab(controls);
        CleanMenuUIPrefab();
        BuildFlatRigPrefab(controls, reticlePrefab, faderPrefab);

        foreach (string sceneName in GameScenes)
        {
            ProcessScene(sceneName, faderPrefab);
        }

        DeleteVRHandlingPrefab();

        AssetDatabase.SaveAssets();
        Log("===== Port3D RunAll done =====");
    }

    public static void ValidateAll()
    {
        Log("===== Port3D ValidateAll start =====");
        int errors = 0;

        foreach (string sceneName in GameScenes)
        {
            string path = ScenePath(sceneName);
            Scene scene = EditorSceneManager.OpenScene(path, OpenSceneMode.Single);
            Log("--- Validating scene: " + sceneName);

            errors += CheckMissingScripts(scene);

            Camera mainCam = Camera.main;
            if (mainCam == null) { Error("No MainCamera-tagged camera."); errors++; }
            else Log("  Main camera: " + PathOf(mainCam.gameObject));

            var players = Object.FindObjectsOfType<Player>(true);
            if (players.Length != 1) { Error("Expected 1 Player, found " + players.Length); errors++; }

            var interactors = Object.FindObjectsOfType<FlatInteractor>(true);
            if (interactors.Length != 1) { Error("Expected 1 FlatInteractor, found " + interactors.Length); errors++; }

            var looks = Object.FindObjectsOfType<CameraLook>(true);
            if (looks.Length != 1) { Error("Expected 1 CameraLook, found " + looks.Length); errors++; }

            var eventSystems = Object.FindObjectsOfType<EventSystem>(true);
            if (eventSystems.Length != 1)
            {
                Error("Expected 1 EventSystem, found " + eventSystems.Length);
                errors++;
            }
            else
            {
                if (eventSystems[0].GetComponent<InputSystemUIInputModule>() == null)
                {
                    Error("EventSystem has no InputSystemUIInputModule."); errors++;
                }
            }

            var managers = Object.FindObjectsOfType<TeleportationManager>(true);
            if (managers.Length == 0 && sceneName != "Menu")
            {
                // The Menu scene never had a TeleportationManager (VR version neither)
                Error("No TeleportationManager found.");
                errors++;
            }

            var transitions = Object.FindObjectsOfType<Transition>(true);
            if (transitions.Length == 0) { Error("No Transition (fader) found."); errors++; }

            var audioListeners = Object.FindObjectsOfType<AudioListener>(true);
            if (audioListeners.Length != 1)
            {
                Error("Expected 1 AudioListener, found " + audioListeners.Length + " (" +
                      string.Join(", ", audioListeners.Select(a => PathOf(a.gameObject))) + ")");
                errors++;
            }

            var anchors = Object.FindObjectsOfType<TeleportAwareness>(true);
            var controlables = Object.FindObjectsOfType<ControlableInteractable>(true);
            var pauseMenus = Object.FindObjectsOfType<PauseMenu>(true);
            Log(string.Format("  Anchors={0}, Controlables={1}, PauseMenus={2}, Faders={3}",
                anchors.Length, controlables.Length, pauseMenus.Length, transitions.Length));

            // Anchors must have a collider in their hierarchy to be clickable
            foreach (TeleportAwareness anchor in anchors)
            {
                if (anchor.GetComponentInChildren<Collider>(true) == null)
                {
                    Error("Anchor without collider: " + PathOf(anchor.gameObject));
                    errors++;
                }
            }
        }

        // Input asset sanity
        InputActionAsset controls = AssetDatabase.LoadAssetAtPath<InputActionAsset>(FlatControlsPath);
        if (controls == null) { Error("FlatControls asset missing."); errors++; }
        else
        {
            if (controls.FindAction("Gameplay/Movement") == null) { Error("Missing action Gameplay/Movement."); errors++; }
            if (controls.FindAction("Gameplay/Rotation") == null) { Error("Missing action Gameplay/Rotation."); errors++; }
            if (controls.FindAction("UI/OpenMenu") == null) { Error("Missing action UI/OpenMenu."); errors++; }
        }

        if (AssetDatabase.LoadAssetAtPath<GameObject>(VRHandlingPrefabPath) != null)
        {
            Error("VR Handling prefab still exists!");
            errors++;
        }
        if (AssetDatabase.LoadAssetAtPath<GameObject>(FlatRigPrefabPath) == null)
        {
            Error("FlatRig prefab missing!");
            errors++;
        }

        if (errors == 0) Log("===== Port3D ValidateAll OK =====");
        else Error("===== Port3D ValidateAll finished with " + errors + " problem(s) =====");
    }

    // ---------------------------- prefab fixes ----------------------------

    /// <summary>
    /// Targeted fixes only (no scene reprocessing). Entry point for batch mode.
    /// </summary>
    public static void RunFixes()
    {
        Log("===== Port3D RunFixes start =====");
        FixCabineZoneCollider();
        AssetDatabase.SaveAssets();
        Log("===== Port3D RunFixes done =====");
    }

    /// <summary>
    /// In the original VR build, the cabine's TeleportZoneCollider was a SIBLING of the
    /// anchor (XR Interaction Toolkit only looks for colliders in the anchor's CHILDREN,
    /// so the cabine could not be selected by ray). Rearranges the prefab hierarchy so
    /// the zone collider becomes a child of the Anchor: the cabine becomes clickable
    /// in the flat version. The collider keeps the same world position (worldPositionStays).
    /// Scenes don't override that transform, so fixing the prefab fixes all instances.
    /// </summary>
    private static void FixCabineZoneCollider()
    {
        const string cabinePrefabPath = "Assets/Prefabs/Interactables Prefab/Player/Player_cabine.prefab";
        if (AssetDatabase.LoadAssetAtPath<GameObject>(cabinePrefabPath) == null)
        {
            Error("Player_cabine prefab not found at " + cabinePrefabPath);
            return;
        }

        Log("Fixing cabine zone collider placement...");
        GameObject contents = PrefabUtility.LoadPrefabContents(cabinePrefabPath);
        try
        {
            TeleportAwareness anchor = contents.GetComponentInChildren<TeleportAwareness>(true);
            if (anchor == null)
            {
                Error("  No TeleportAwareness found in Player_cabine prefab.");
                return;
            }

            Transform zone = null;
            foreach (Transform t in contents.GetComponentsInChildren<Transform>(true))
            {
                if (t.name == "TeleportZoneCollider") { zone = t; break; }
            }

            if (zone == null)
            {
                Log("  No TeleportZoneCollider in cabine prefab (nothing to fix).");
                return;
            }

            if (zone.parent == anchor.transform)
            {
                Log("  TeleportZoneCollider already under the Anchor.");
                return;
            }

            zone.SetParent(anchor.transform, true);
            PrefabUtility.SaveAsPrefabAsset(contents, cabinePrefabPath);
            Log("  TeleportZoneCollider reparented under the Anchor " + anchor.name);
        }
        finally
        {
            PrefabUtility.UnloadPrefabContents(contents);
        }
    }

    private static void FixPauseMenuPrefab(InputActionAsset controls)
    {
        Log("Fixing PauseMenu prefab...");
        GameObject contents = PrefabUtility.LoadPrefabContents(PauseMenuPrefabPath);
        try
        {
            // 1. The flat rig brings its own EventSystem: strip the prefab's one.
            EventSystem[] eventSystems = contents.GetComponentsInChildren<EventSystem>(true);
            foreach (EventSystem es in eventSystems)
            {
                Log("  Removing EventSystem '" + es.gameObject.name + "' from PauseMenu prefab");
                Object.DestroyImmediate(es.gameObject);
            }

            // 2. Remove leftover XR components (e.g. TrackedDeviceGraphicRaycaster now missing)
            RemoveMissingScriptsDeep(contents.transform);

            // 3. Rebind the input asset (was XRI Default Input Actions)
            PauseMenu pauseMenu = contents.GetComponentInChildren<PauseMenu>(true);
            if (pauseMenu != null)
            {
                SerializedObject so = new SerializedObject(pauseMenu);
                SerializedProperty menuControl = so.FindProperty("menuControl");
                menuControl.objectReferenceValue = controls;
                so.ApplyModifiedPropertiesWithoutUndo();
                Log("  menuControl rebound to FlatControls");
            }

            PrefabUtility.SaveAsPrefabAsset(contents, PauseMenuPrefabPath);
            Log("PauseMenu prefab saved.");
        }
        finally
        {
            PrefabUtility.UnloadPrefabContents(contents);
        }
    }

    private static void CleanMenuUIPrefab()
    {
        if (AssetDatabase.LoadAssetAtPath<GameObject>(MenuUIPrefabPath) == null)
        {
            return;
        }

        Log("Cleaning Menu UI prefab (unused leftover, removing XR components)...");
        GameObject contents = PrefabUtility.LoadPrefabContents(MenuUIPrefabPath);
        try
        {
            int removed = RemoveMissingScriptsDeep(contents.transform);
            if (removed > 0)
            {
                PrefabUtility.SaveAsPrefabAsset(contents, MenuUIPrefabPath);
            }
            Log("Menu UI prefab cleaned (" + removed + " missing script(s) removed).");
        }
        finally
        {
            PrefabUtility.UnloadPrefabContents(contents);
        }
    }

    private static void BuildFlatRigPrefab(InputActionAsset controls, GameObject reticlePrefab, GameObject faderPrefab)
    {
        Log("Building FlatRig prefab...");

        GameObject root = new GameObject("FlatRig");

        // --- Player on the rig root (moves with teleports)
        Player player = root.AddComponent<Player>();

        // --- Main Camera
        GameObject camGO = new GameObject("Main Camera");
        camGO.transform.SetParent(root.transform, false);
        camGO.transform.localPosition = new Vector3(0f, 1.9f, 0f); // human eye height (VR used the real HMD height above the floor)
        camGO.tag = "MainCamera";

        Camera cam = camGO.AddComponent<Camera>();
        cam.fieldOfView = 60f;
        cam.nearClipPlane = 0.05f;
        cam.farClipPlane = 1000f;

        camGO.AddComponent<AudioListener>();

        FlatInteractor interactor = camGO.AddComponent<FlatInteractor>();
        CameraLook cameraLook = camGO.AddComponent<CameraLook>();

        // URP: enable post-processing on the new camera (the old one had it)
        UniversalAdditionalCameraData camData = camGO.GetComponent<UniversalAdditionalCameraData>();
        if (camData == null) camData = camGO.AddComponent<UniversalAdditionalCameraData>();
        camData.renderPostProcessing = true;

        // --- Fader (teleport / scene fade overlay) under the camera
        if (faderPrefab != null)
        {
            GameObject fader = (GameObject)PrefabUtility.InstantiatePrefab(faderPrefab, camGO.transform);
            fader.transform.localPosition = Vector3.zero;
            fader.transform.localRotation = Quaternion.identity;
            fader.transform.localScale = Vector3.one;
        }
        else
        {
            Error("Fader prefab not found at " + FaderPrefabPath + " (no fade transitions will play).");
        }

        // --- EventSystem with mouse-driven UI input module (default UI actions)
        GameObject esGO = new GameObject("EventSystem");
        esGO.transform.SetParent(root.transform, false);
        EventSystem eventSystem = esGO.AddComponent<EventSystem>();
        InputSystemUIInputModule module = esGO.AddComponent<InputSystemUIInputModule>();
        SerializedObject moduleSO = new SerializedObject(module);
        // The XR enable flag only exists on newer/XRI-derived modules; the vanilla
        // InputSystemUIInputModule enables mouse by default. Set flags only when present.
        SerializedProperty xrProp = moduleSO.FindProperty("m_EnableXRInput");
        if (xrProp != null)
        {
            xrProp.boolValue = false;
            Log("  UI module: XR input disabled");
        }
        else
        {
            Log("  UI module: vanilla InputSystemUIInputModule (mouse enabled by default)");
        }
        SerializedProperty mouseProp = moduleSO.FindProperty("m_EnableMouseInput");
        if (mouseProp != null) mouseProp.boolValue = true;
        SerializedProperty touchProp = moduleSO.FindProperty("m_EnableTouchInput");
        if (touchProp != null) touchProp.boolValue = true;
        moduleSO.ApplyModifiedPropertiesWithoutUndo();
        EditorUtility.SetDirty(module);

        // --- Wire serialized references
        SerializedObject playerSO = new SerializedObject(player);
        playerSO.FindProperty("controls").objectReferenceValue = controls;
        playerSO.ApplyModifiedPropertiesWithoutUndo();
        EditorUtility.SetDirty(player);

        SerializedObject interactorSO = new SerializedObject(interactor);
        interactorSO.FindProperty("player").objectReferenceValue = player;
        interactorSO.FindProperty("reticlePrefab").objectReferenceValue = reticlePrefab;
        interactorSO.ApplyModifiedPropertiesWithoutUndo();
        EditorUtility.SetDirty(interactor);

        SerializedObject lookSO = new SerializedObject(cameraLook);
        lookSO.FindProperty("player").objectReferenceValue = player;
        lookSO.ApplyModifiedPropertiesWithoutUndo();
        EditorUtility.SetDirty(cameraLook);

        // --- Save as prefab
        PrefabUtility.SaveAsPrefabAsset(root, FlatRigPrefabPath);
        Object.DestroyImmediate(root);
        Log("FlatRig prefab saved at " + FlatRigPrefabPath);
    }

    // ---------------------------- scene surgery ----------------------------

    private static void ProcessScene(string sceneName, GameObject faderPrefab)
    {
        string path = ScenePath(sceneName);
        Log("===== Processing scene " + sceneName + " =====");
        Scene scene = EditorSceneManager.OpenScene(path, OpenSceneMode.Single);

        GameObject vrPrefab = AssetDatabase.LoadAssetAtPath<GameObject>(VRHandlingPrefabPath);
        GameObject flatRigPrefab = AssetDatabase.LoadAssetAtPath<GameObject>(FlatRigPrefabPath);

        List<GameObject> roots = scene.GetRootGameObjects().ToList();

        // 1. Remove all scene-level EventSystems (the FlatRig brings its own)
        foreach (GameObject root in roots.ToList())
        {
            foreach (EventSystem es in root.GetComponentsInChildren<EventSystem>(true))
            {
                Log("  Destroying scene EventSystem: " + PathOf(es.gameObject));
                Object.DestroyImmediate(es.gameObject);
            }
        }

        // 2. Destroy root-level Fader instances (the FlatRig camera has its own)
        if (faderPrefab != null)
        {
            foreach (GameObject root in roots.ToList())
            {
                if (PrefabUtility.GetCorrespondingObjectFromSource(root) == faderPrefab)
                {
                    Log("  Destroying root-level Fader instance: " + root.name);
                    Object.DestroyImmediate(root);
                }
            }
        }

        roots = scene.GetRootGameObjects().ToList();

        // 3. Collect PauseMenus and detach them to the scene root BEFORE killing
        //    the VR rigs (in levels the pause menu is nested inside the rig!)
        List<PauseMenu> pauseMenus = new List<PauseMenu>();
        foreach (GameObject root in roots)
        {
            pauseMenus.AddRange(root.GetComponentsInChildren<PauseMenu>(true));
        }

        List<GameObject> pauseMenuRoots = new List<GameObject>();
        foreach (PauseMenu pauseMenu in pauseMenus)
        {
            GameObject instanceRoot = PrefabUtility.GetNearestPrefabInstanceRoot(pauseMenu.gameObject);
            GameObject menuGO = instanceRoot != null ? instanceRoot : pauseMenu.gameObject;
            if (menuGO.transform.parent != null)
            {
                menuGO.transform.SetParent(null, true);
                Log("  Detached PauseMenu instance from its parent");
            }
            if (!pauseMenuRoots.Contains(menuGO)) pauseMenuRoots.Add(menuGO);
        }

        // 4. Replace each VR Handling instance with the FlatRig,
        //    placed so the camera matches the old HMD camera pose.
        foreach (GameObject root in roots)
        {
            GameObject source = (GameObject)PrefabUtility.GetCorrespondingObjectFromSource(root);
            bool isVRRig = (vrPrefab != null && source == vrPrefab) || root.name == "VR Handling";
            if (!isVRRig)
            {
                continue;
            }

            Camera oldCam = root.GetComponentInChildren<Camera>(true);
            Vector3 camPos = oldCam != null ? oldCam.transform.position : root.transform.position;
            Quaternion camRot = oldCam != null ? oldCam.transform.rotation : root.transform.rotation;

            Log("  Destroying VR Handling instance " + PathOf(root));
            Object.DestroyImmediate(root);

            GameObject rig = (GameObject)PrefabUtility.InstantiatePrefab(flatRigPrefab);
            // camera is at local (0, 1, 0) from the rig root
            rig.transform.rotation = camRot;
            rig.transform.position = camPos - camRot * new Vector3(0f, 1f, 0f);
            Log("  FlatRig instance placed (cam pos " + camPos + ")");
        }

        // 5. Convert every surviving PauseMenu to a fullscreen overlay at scene root.
        //    Keep exactly one per scene (some scenes had both their own instance
        //    AND one nested in the VR rig).
        bool firstPauseMenuKept = false;
        foreach (GameObject menuGO in pauseMenuRoots)
        {
            if (menuGO == null) continue; // destroyed with something unexpected

            if (menuGO.transform.parent != null)
            {
                menuGO.transform.SetParent(null, true);
            }

            Canvas canvas = menuGO.GetComponentInChildren<Canvas>(true);
            if (canvas != null)
            {
                canvas.renderMode = RenderMode.ScreenSpaceOverlay;
                canvas.sortingOrder = 300;
            }

            if (!firstPauseMenuKept)
            {
                firstPauseMenuKept = true;
                Log("  PauseMenu '" + menuGO.name + "' kept as fullscreen overlay");
            }
            else
            {
                Log("  Destroying duplicate PauseMenu '" + menuGO.name + "'");
                Object.DestroyImmediate(menuGO);
            }
        }

        // 5b. Safety net: if no PauseMenu survived the rig destruction
        //     (or the scene never had one), instantiate a fresh one.
        if (Object.FindObjectsOfType<PauseMenu>(true).Length == 0)
        {
            GameObject pauseMenuPrefab = AssetDatabase.LoadAssetAtPath<GameObject>(PauseMenuPrefabPath);
            if (pauseMenuPrefab != null)
            {
                GameObject menuGO = (GameObject)PrefabUtility.InstantiatePrefab(pauseMenuPrefab);
                Canvas canvas = menuGO.GetComponentInChildren<Canvas>(true);
                if (canvas != null)
                {
                    canvas.renderMode = RenderMode.ScreenSpaceOverlay;
                    canvas.sortingOrder = 300;
                }
                Log("  Instantiated a fresh PauseMenu (scene had none after rig cleanup)");
            }
        }

        // 6. Remove leftover XR components (TrackedDeviceGraphicRaycaster...)
        int missing = RemoveMissingScriptsDeep(null, scene);
        Log("  Removed " + missing + " missing script component(s) in scene");

        EditorSceneManager.SaveScene(scene);
        Log("===== Scene " + sceneName + " saved =====");
    }

    private static void DeleteVRHandlingPrefab()
    {
        if (AssetDatabase.LoadAssetAtPath<GameObject>(VRHandlingPrefabPath) == null)
        {
            Log("VR Handling prefab already deleted.");
            return;
        }

        // Safety: make sure no scene still references it
        foreach (string sceneName in GameScenes)
        {
            GameObject[] roots = EditorSceneManager.OpenScene(ScenePath(sceneName), OpenSceneMode.Single)
                .GetRootGameObjects();
            foreach (GameObject root in roots)
            {
                if (PrefabUtility.GetCorrespondingObjectFromSource(root) != null &&
                    root.name == "VR Handling")
                {
                    Error("Scene " + sceneName + " still contains a VR Handling instance!");
                    return;
                }
            }
        }

        AssetDatabase.DeleteAsset(VRHandlingPrefabPath);
        Log("VR Handling prefab deleted.");
    }

    // ---------------------------- helpers ----------------------------

    private static int CheckMissingScripts(Scene scene)
    {
        int count = 0;
        foreach (GameObject go in scene.GetRootGameObjects())
        {
            foreach (Transform t in go.GetComponentsInChildren<Transform>(true))
            {
                int c = GameObjectUtility.GetMonoBehavioursWithMissingScriptCount(t.gameObject);
                if (c > 0)
                {
                    Error("Missing script on " + PathOf(t.gameObject) + " (" + c + ")");
                    count += c;
                }
            }
        }
        if (count == 0) Log("  No missing script references.");
        return count;
    }

    private static int RemoveMissingScriptsDeep(Transform root, Scene scene = default(Scene))
    {
        int removed = 0;

        IEnumerable<GameObject> gameObjects;
        if (root != null)
        {
            gameObjects = root.GetComponentsInChildren<Transform>(true).Select(t => t.gameObject);
        }
        else
        {
            var list = new List<GameObject>();
            foreach (GameObject go in scene.GetRootGameObjects())
            {
                list.AddRange(go.GetComponentsInChildren<Transform>(true).Select(t => t.gameObject));
                list.Add(go);
            }
            gameObjects = list.Distinct();
        }

        foreach (GameObject go in gameObjects)
        {
            int count = GameObjectUtility.GetMonoBehavioursWithMissingScriptCount(go);
            if (count > 0)
            {
                Log("  Removing " + count + " missing script component(s) on " + PathOf(go));
                GameObjectUtility.RemoveMonoBehavioursWithMissingScript(go);
                removed += count;
                EditorUtility.SetDirty(go);
            }
        }

        return removed;
    }

    private static string ScenePath(string sceneName)
    {
        return "Assets/Scenes/" + sceneName + ".unity";
    }

    private static string PathOf(GameObject go)
    {
        string path = go.name;
        Transform t = go.transform.parent;
        while (t != null)
        {
            path = t.name + "/" + path;
            t = t.parent;
        }
        return path;
    }

    private static void Log(string message)
    {
        Debug.Log("[Port3D] " + message);
    }

    private static void Error(string message)
    {
        Debug.LogError("[Port3D][ERROR] " + message);
    }
}
