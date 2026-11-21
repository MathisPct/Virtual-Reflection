using System.Collections;
using Assets.Scripts;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

/// <summary>
/// Final cinematic (GameEnded scene). The player materializes in a closed cube
/// and can look around. Then the camera takes over: it faces the back wall and
/// slowly pulls back through the wall behind, revealing the SimulationLattice:
/// thousands of identical cells, each one running the same simulation.
/// The fog thins out and lights come up while pulling back, captions appear,
/// then a click returns to the main menu.
/// No roll, no rotation during the travelling, only eased moves (motion sickness).
/// </summary>
public class EndingSequence : MonoBehaviour
{
    [SerializeField] private SimulationLattice lattice;

    [Header("Timeline (seconds)")]
    [Tooltip("Rematerialization effect when the scene starts")]
    [SerializeField] private float arrivalDuration = 1.6f;
    [Tooltip("Time left to the player to look around the cube")]
    [SerializeField] private float freeLookDuration = 10f;
    [Tooltip("Time to turn the view back to the wall in front")]
    [SerializeField] private float recenterDuration = 3f;
    [SerializeField] private float travellingDuration = 24f;
    [SerializeField] private float captionDelay = 1.5f;
    [SerializeField] private float promptDelay = 4f;

    [Header("Travelling")]
    [Tooltip("Final distance relative to the farthest point where the view still fits inside the grid (keep <= 1: the grid edges stay off screen)")]
    [Range(0.3f, 1f)] [SerializeField] private float framingMargin = 0.95f;
    [Tooltip("> 0: very slow exit from the cube, then the distance grows faster")]
    [SerializeField] private float travellingCurve = 2f;

    [Header("Atmosphere")]
    [Tooltip("Fog density = factor / (distance + factor / start density): thins out while pulling back")]
    [SerializeField] private float fogDistanceFactor = 0.6f;
    [SerializeField] private float minFogDensity = 0.008f;
    [Tooltip("Directional lights that come up outside the cell while pulling back")]
    [SerializeField] private float keyLightIntensity = 0.9f;
    [SerializeField] private float fillLightIntensity = 0.35f;
    [SerializeField] private Color revealLightColor = new Color(0.85f, 0.95f, 1f);

    [Header("Music")]
    [SerializeField] private AudioClip music;
    [Range(0f, 1f)] [SerializeField] private float musicVolume = 0.6f;
    [SerializeField] private float musicFadeIn = 4f;

    [Header("Captions")]
    [SerializeField] private Font titleFont;
    [SerializeField] private Font bodyFont;
    [SerializeField] private string title = "SIMULATION COMPLETE";
    [Tooltip("{0} = subject number, {1} = number of other subjects")]
    [SerializeField] private string subtitle = "You were subject #{0}. {1} others went through the same simulation.";
    [SerializeField] private string prompt = "Click to return to the menu";
    [SerializeField] private Color captionColor = new Color(0.85f, 1f, 0.97f);
    [SerializeField] private string menuScene = "Menu";

    private Player rig;
    private Camera cam;
    private CameraLook cameraLook;
    private FlatInteractor interactor;
    private TeleportTransitEffect transitEffect;
    private Transition fader;

    private Light keyLight;
    private Light fillLight;
    private float startFogDensity;

    private AudioSource musicSource;

    private CanvasGroup captionGroup;
    private CanvasGroup promptGroup;

    private void Awake()
    {
        if (lattice == null)
        {
            lattice = GetComponent<SimulationLattice>();
        }
    }

    private IEnumerator Start()
    {
        rig = FindObjectOfType<Player>();
        cam = Camera.main;
        cameraLook = cam != null ? cam.GetComponent<CameraLook>() : null;
        interactor = FindObjectOfType<FlatInteractor>();
        transitEffect = FindObjectOfType<TeleportTransitEffect>();
        fader = FindObjectOfType<Transition>();

        startFogDensity = RenderSettings.fog ? RenderSettings.fogDensity : 0f;
        if (cam != null)
        {
            // The gaps between cells melt into the fog instead of showing a sky
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = RenderSettings.fog ? RenderSettings.fogColor : Color.black;
        }

        StartMusic();

        // Let the Player put the rig on the spawn first
        yield return null;

        if (rig == null || cam == null || lattice == null || lattice.Cell == null)
        {
            Debug.LogWarning("[EndingSequence] Missing player rig, camera or lattice.");
            yield break;
        }

        yield return Arrival();
        yield return Wait(freeLookDuration);
        yield return Recenter();
        yield return Travelling();
        yield return Wait(captionDelay);
        yield return Captions();
    }

    private void StartMusic()
    {
        if (music == null) return;

        musicSource = gameObject.AddComponent<AudioSource>();
        musicSource.clip = music;
        musicSource.loop = true;
        musicSource.playOnAwake = false;
        musicSource.spatialBlend = 0f;
        musicSource.volume = 0f;
        musicSource.Play();
        StartCoroutine(FadeMusic(musicVolume, musicFadeIn));
    }

    private IEnumerator FadeMusic(float target, float duration)
    {
        if (musicSource == null) yield break;

        float from = musicSource.volume;
        float elapsed = 0f;
        while (elapsed < duration)
        {
            yield return null;
            elapsed += Time.unscaledDeltaTime;
            musicSource.volume = Mathf.Lerp(from, target, Mathf.SmoothStep(0f, 1f, elapsed / duration));
        }
        musicSource.volume = target;
    }

    private IEnumerator Arrival()
    {
        if (transitEffect == null || arrivalDuration <= 0f) yield break;

        // Start in the middle of a transit: the cube assembles around the player
        transitEffect.Begin(cam.transform.position, arrivalDuration);
        float elapsed = 0f;
        while (elapsed < arrivalDuration)
        {
            yield return null;
            float dt = Time.deltaTime;
            elapsed += dt;
            transitEffect.Evaluate(Mathf.Lerp(0.2f, 1f, Mathf.Clamp01(elapsed / arrivalDuration)), dt);
        }
        transitEffect.End();

        if (cameraLook != null)
        {
            cameraLook.ResetLook(true);
        }
    }

    private IEnumerator Recenter()
    {
        if (interactor != null) interactor.enabled = false;
        if (cameraLook != null) cameraLook.enabled = false;

        Transform camTransform = cam.transform;
        Quaternion fromRotation = camTransform.rotation;
        Quaternion toRotation = Quaternion.LookRotation(lattice.Cell.forward, Vector3.up);
        Vector3 fromPosition = camTransform.localPosition;
        Vector3 toPosition = cameraLook != null ? cameraLook.BaseLocalPosition : fromPosition;

        float elapsed = 0f;
        while (elapsed < recenterDuration)
        {
            yield return null;
            elapsed += Time.deltaTime;
            float s = Smootherstep(elapsed / recenterDuration);
            camTransform.rotation = Quaternion.Slerp(fromRotation, toRotation, s);
            camTransform.localPosition = Vector3.Lerp(fromPosition, toPosition, s);
        }
        camTransform.rotation = toRotation;
        camTransform.localPosition = toPosition;
    }

    private IEnumerator Travelling()
    {
        Transform rigTransform = rig.transform;
        Vector3 rigToCamera = cam.transform.position - rigTransform.position;
        Vector3 back = -lattice.Cell.forward;
        Vector3 right = lattice.Cell.right;
        Vector3 gridCenter = lattice.GridCenterWorld;

        // End: in front of the grid center, as far as possible while the view
        // stays entirely inside the grid (its edges never show up)
        float tanHalfFov = Mathf.Tan(cam.fieldOfView * 0.5f * Mathf.Deg2Rad);
        float aspect = Mathf.Max(cam.aspect, 0.1f);
        Vector2 gridHalf = lattice.GridSizeWorld * 0.5f;
        float endPlaneDistance = Mathf.Min(gridHalf.y / tanHalfFov, gridHalf.x / (tanHalfFov * aspect)) * framingMargin;

        Vector3 cameraStart = cam.transform.position;
        float startPlaneDistance = Vector3.Dot(cameraStart - gridCenter, back);
        float travellingDistance = Mathf.Max(endPlaneDistance - startPlaneDistance, 0f);
        float startRight = Vector3.Dot(cameraStart - gridCenter, right);
        float startUp = cameraStart.y - gridCenter.y;

        // Distance from the camera to the wall behind, minus a margin for the near plane
        Vector3 toCamera = cam.transform.position - lattice.CellCenterWorld;
        float wallDistance = lattice.HalfSizeWorld + Vector3.Dot(toCamera, lattice.Cell.forward) - 0.1f;
        bool wallHidden = false;

        CreateRevealLights();
        lattice.LatticeVisible = true;

        float curve = Mathf.Max(travellingCurve, 0.001f);
        float curveNorm = Mathf.Exp(curve) - 1f;

        float elapsed = 0f;
        while (elapsed < travellingDuration)
        {
            yield return null;
            elapsed += Time.deltaTime;
            float t = Mathf.Clamp01(elapsed / travellingDuration);
            float s = Smootherstep(t);
            float distance = travellingDistance * (Mathf.Exp(curve * s) - 1f) / curveNorm;

            // Gentle drift to the grid center once out of the cube...
            float centering = 1f - Smootherstep(Mathf.InverseLerp(0.3f, 1f, t));
            float planeDistance = startPlaneDistance + distance;
            // ...and never let the view go past the edges of the grid
            float viewHalfHeight = Mathf.Max(planeDistance, 0f) * tanHalfFov;
            float maxRight = Mathf.Max(gridHalf.x - viewHalfHeight * aspect, 0f);
            float maxUp = Mathf.Max(gridHalf.y - viewHalfHeight, 0f);
            float offsetRight = Mathf.Clamp(startRight * centering, -maxRight, maxRight);
            float offsetUp = Mathf.Clamp(startUp * centering, -maxUp, maxUp);

            Vector3 cameraPosition = gridCenter + back * planeDistance + right * offsetRight + Vector3.up * offsetUp;
            rigTransform.position = cameraPosition - rigToCamera;

            // The wall behind disappears just before the camera goes through it
            if (!wallHidden && distance >= wallDistance)
            {
                lattice.SetFrontWallVisible(false);
                wallHidden = true;
            }

            if (startFogDensity > 0f)
            {
                float density = fogDistanceFactor / (distance + fogDistanceFactor / startFogDensity);
                RenderSettings.fogDensity = Mathf.Clamp(density, minFogDensity, startFogDensity);
            }

            float lights = Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(0.08f, 0.5f, t));
            keyLight.intensity = keyLightIntensity * lights;
            fillLight.intensity = fillLightIntensity * lights;
        }

        if (!wallHidden)
        {
            lattice.SetFrontWallVisible(false);
        }
    }

    private void CreateRevealLights()
    {
        float yaw = lattice.Cell.eulerAngles.y;
        // Shine into the open side of the cells: key from above, fill from below for the ceilings
        keyLight = CreateDirectional("Ending Key Light", Quaternion.Euler(28f, yaw + 18f, 0f));
        fillLight = CreateDirectional("Ending Fill Light", Quaternion.Euler(-22f, yaw - 25f, 0f));
    }

    private Light CreateDirectional(string lightName, Quaternion rotation)
    {
        var go = new GameObject(lightName);
        go.transform.SetParent(transform, false);
        go.transform.rotation = rotation;
        var directional = go.AddComponent<Light>();
        directional.type = LightType.Directional;
        directional.color = revealLightColor;
        directional.intensity = 0f;
        directional.shadows = LightShadows.None;
        return directional;
    }

    private IEnumerator Captions()
    {
        int others = Mathf.Max(1, lattice.CellCount - 1);
        int subject = Random.Range(1, others + 2);
        BuildCaptions(string.Format(subtitle, subject.ToString("0000"), others.ToString("N0")));

        yield return Fade(captionGroup, 2.5f);
        yield return Wait(promptDelay);
        yield return Fade(promptGroup, 1.5f);

        while (!ReturnPressed())
        {
            yield return null;
        }

        if (fader != null)
        {
            fader.FadeIn();
            yield return new WaitForSecondsRealtime(Mathf.Max(fader.DurationFadeIn, 0.1f));
        }
        SceneManager.LoadScene(menuScene);
    }

    private static bool ReturnPressed()
    {
        // Ignore the clicks made in the pause menu
        if (Time.timeScale == 0f) return false;

        var mouse = Mouse.current;
        var keyboard = Keyboard.current;
        return (mouse != null && mouse.leftButton.wasPressedThisFrame)
            || (keyboard != null && (keyboard.spaceKey.wasPressedThisFrame || keyboard.enterKey.wasPressedThisFrame));
    }

    private void BuildCaptions(string subtitleText)
    {
        var canvasObject = new GameObject("Ending Captions");
        canvasObject.transform.SetParent(transform, false);
        var canvas = canvasObject.AddComponent<Canvas>();
        canvas.renderMode = RenderMode.ScreenSpaceOverlay;
        canvas.sortingOrder = 10;
        var scaler = canvasObject.AddComponent<CanvasScaler>();
        scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
        scaler.referenceResolution = new Vector2(1920f, 1080f);
        scaler.matchWidthOrHeight = 0.5f;
        // No GraphicRaycaster: the captions never block clicks

        captionGroup = CreateGroup(canvasObject.transform, "Captions");
        CreateText(captionGroup.transform, titleFont, title, 64, -0.22f);
        CreateText(captionGroup.transform, bodyFont, subtitleText, 30, -0.31f);

        promptGroup = CreateGroup(canvasObject.transform, "Prompt");
        Text promptText = CreateText(promptGroup.transform, bodyFont, prompt, 22, -0.42f);
        promptText.color = new Color(captionColor.r, captionColor.g, captionColor.b, 0.6f);
    }

    private static CanvasGroup CreateGroup(Transform parent, string groupName)
    {
        var go = new GameObject(groupName, typeof(RectTransform));
        go.transform.SetParent(parent, false);
        var rect = (RectTransform)go.transform;
        rect.anchorMin = Vector2.zero;
        rect.anchorMax = Vector2.one;
        rect.offsetMin = Vector2.zero;
        rect.offsetMax = Vector2.zero;
        var group = go.AddComponent<CanvasGroup>();
        group.alpha = 0f;
        group.interactable = false;
        group.blocksRaycasts = false;
        return group;
    }

    /// <param name="verticalPosition">Offset from the screen center, in screen heights</param>
    private Text CreateText(Transform parent, Font font, string content, int size, float verticalPosition)
    {
        var go = new GameObject("Text", typeof(RectTransform));
        go.transform.SetParent(parent, false);
        var rect = (RectTransform)go.transform;
        rect.anchorMin = new Vector2(0.1f, 0.5f + verticalPosition);
        rect.anchorMax = new Vector2(0.9f, 0.5f + verticalPosition);
        rect.sizeDelta = new Vector2(0f, size * 2f);

        var text = go.AddComponent<Text>();
        text.font = font != null ? font : Resources.GetBuiltinResource<Font>("Arial.ttf");
        text.text = content;
        text.fontSize = size;
        text.alignment = TextAnchor.MiddleCenter;
        text.horizontalOverflow = HorizontalWrapMode.Overflow;
        text.color = captionColor;
        text.raycastTarget = false;

        var shadow = go.AddComponent<Shadow>();
        shadow.effectColor = new Color(0f, 0.05f, 0.06f, 0.8f);
        shadow.effectDistance = new Vector2(2f, -2f);
        return text;
    }

    private static IEnumerator Fade(CanvasGroup group, float duration)
    {
        float elapsed = 0f;
        while (elapsed < duration)
        {
            yield return null;
            elapsed += Time.deltaTime;
            group.alpha = Mathf.SmoothStep(0f, 1f, elapsed / duration);
        }
        group.alpha = 1f;
    }

    /// <summary>
    /// Waits in game time: the sequence freezes while the pause menu is open.
    /// </summary>
    private static IEnumerator Wait(float duration)
    {
        float elapsed = 0f;
        while (elapsed < duration)
        {
            yield return null;
            elapsed += Time.deltaTime;
        }
    }

    private static float Smootherstep(float t)
    {
        t = Mathf.Clamp01(t);
        return t * t * t * (t * (t * 6f - 15f) + 10f);
    }
}
