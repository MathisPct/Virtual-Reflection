using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

/// <summary>
/// Visual effect played while the player travels between two anchors
/// (driven by TeleportationManager): the world "decompiles" into its digital
/// form. A digital overlay material is temporarily added on top of every mesh
/// (grid + falling glyphs + fresnel, revealed by a wave from the departure
/// point), the field of view widens and the image bends.
/// Lives on the FlatRig.
/// </summary>
public class TeleportTransitEffect : MonoBehaviour
{
    [Header("World overlay")]
    [Tooltip("Material drawn on top of every mesh during the travel (DigitalTransit shader, uses _Intensity/_Origin/_Radius)")]
    [SerializeField] private Material overlayMaterial;
    [Tooltip("Speed (m/s) of the reveal wave expanding from the departure point")]
    [SerializeField] private float revealSpeed = 30f;
    [Tooltip("Share of the travel used to dematerialize / rematerialize the world")]
    [Range(0.05f, 0.5f)] [SerializeField] private float fadeInPortion = 0.2f;
    [Range(0.05f, 0.5f)] [SerializeField] private float fadeOutPortion = 0.3f;

    [Header("Camera")]
    [Tooltip("Field of view added at the middle of the travel (speed feeling)")]
    [SerializeField] private float fovKick = 10f;

    [Header("Post-processing")]
    [SerializeField] private bool enablePostProcessing = true;
    [Range(-1f, 0f)] [SerializeField] private float lensDistortion = -0.35f;
    [Range(0f, 1f)] [SerializeField] private float chromaticAberration = 1f;
    [SerializeField] private Color tint = new Color(1f, 0.78f, 0.68f);

    private static readonly int IntensityId = Shader.PropertyToID("_Intensity");
    private static readonly int OriginId = Shader.PropertyToID("_Origin");
    private static readonly int RadiusId = Shader.PropertyToID("_Radius");

    private Material runtimeMaterial;
    private readonly Dictionary<Renderer, Material[]> originalMaterials = new Dictionary<Renderer, Material[]>();

    private Camera targetCamera;
    private float baseFov;
    private bool active;
    private float elapsed;
    private Vector3 origin;

    private Volume volume;
    private VolumeProfile profile;
    private LensDistortion lens;
    private ChromaticAberration chromatic;
    private ColorAdjustments colorAdjustments;

    public bool IsActive => active;

    private void Awake()
    {
        if (overlayMaterial != null)
        {
            // Instance so the asset is never modified at runtime
            runtimeMaterial = new Material(overlayMaterial);
            runtimeMaterial.name = overlayMaterial.name + " (Runtime)";
        }

        if (enablePostProcessing)
        {
            SetupPostProcessing();
        }
    }

    private void OnDisable()
    {
        End();
    }

    private void OnDestroy()
    {
        RestoreMaterials();
        if (runtimeMaterial != null) Destroy(runtimeMaterial);
        if (profile != null) Destroy(profile);
    }

    /// <summary>
    /// Starts the effect from the given departure point (camera position).
    /// Calling it again while active restarts the timing (chained teleports).
    /// </summary>
    public void Begin(Vector3 departure, float duration)
    {
        targetCamera = Camera.main;
        if (!active && targetCamera != null)
        {
            baseFov = targetCamera.fieldOfView;
        }

        origin = departure;
        elapsed = 0f;

        if (!active)
        {
            ApplyOverlay();
        }
        active = true;

        if (runtimeMaterial != null)
        {
            runtimeMaterial.SetVector(OriginId, origin);
            runtimeMaterial.SetFloat(RadiusId, 0f);
            runtimeMaterial.SetFloat(IntensityId, 0f);
        }
    }

    /// <summary>
    /// Updates the effect. t = normalized travel progress (0..1).
    /// </summary>
    public void Evaluate(float t, float deltaTime)
    {
        if (!active) return;

        elapsed += deltaTime;

        float fadeIn = Mathf.SmoothStep(0f, 1f, t / fadeInPortion);
        float fadeOut = 1f - Mathf.SmoothStep(0f, 1f, (t - (1f - fadeOutPortion)) / fadeOutPortion);
        float intensity = Mathf.Clamp01(fadeIn * fadeOut);
        float bell = Mathf.Sin(Mathf.Clamp01(t) * Mathf.PI);

        if (runtimeMaterial != null)
        {
            runtimeMaterial.SetFloat(IntensityId, intensity);
            runtimeMaterial.SetFloat(RadiusId, elapsed * revealSpeed);
        }

        if (targetCamera != null)
        {
            targetCamera.fieldOfView = baseFov + fovKick * bell;
        }

        if (volume != null)
        {
            volume.weight = Mathf.Pow(bell, 0.7f);
        }
    }

    /// <summary>
    /// Stops the effect and restores the world.
    /// </summary>
    public void End()
    {
        if (!active) return;
        active = false;

        RestoreMaterials();

        if (targetCamera != null)
        {
            targetCamera.fieldOfView = baseFov;
        }
        if (volume != null)
        {
            volume.weight = 0f;
        }
    }

    #region Overlay

    private void ApplyOverlay()
    {
        if (runtimeMaterial == null) return;

        originalMaterials.Clear();
        foreach (Renderer sceneRenderer in FindObjectsOfType<Renderer>())
        {
            if (!(sceneRenderer is MeshRenderer) && !(sceneRenderer is SkinnedMeshRenderer)) continue;
            if (!sceneRenderer.enabled || !sceneRenderer.gameObject.activeInHierarchy) continue;
            if (sceneRenderer.gameObject.layer == 5) continue; // UI
            if (sceneRenderer.transform.IsChildOf(transform)) continue; // the player rig itself

            Material[] materials = sceneRenderer.sharedMaterials;
            if (materials == null || materials.Length == 0) continue;

            originalMaterials[sceneRenderer] = materials;

            // An extra material re-draws the mesh (last submesh) with the overlay on top
            var withOverlay = new Material[materials.Length + 1];
            materials.CopyTo(withOverlay, 0);
            withOverlay[materials.Length] = runtimeMaterial;
            sceneRenderer.sharedMaterials = withOverlay;
        }
    }

    private void RestoreMaterials()
    {
        foreach (KeyValuePair<Renderer, Material[]> entry in originalMaterials)
        {
            if (entry.Key != null)
            {
                entry.Key.sharedMaterials = entry.Value;
            }
        }
        originalMaterials.Clear();
    }

    #endregion

    #region Post-processing

    private void SetupPostProcessing()
    {
        var volumeObject = new GameObject("Teleport Transit Volume");
        volumeObject.transform.SetParent(transform, false);

        volume = volumeObject.AddComponent<Volume>();
        volume.isGlobal = true;
        volume.priority = 60f;
        volume.weight = 0f;

        profile = ScriptableObject.CreateInstance<VolumeProfile>();
        profile.name = "Teleport Transit Runtime Profile";

        lens = profile.Add<LensDistortion>(false);
        lens.intensity.Override(lensDistortion);

        chromatic = profile.Add<ChromaticAberration>(false);
        chromatic.intensity.Override(chromaticAberration);

        colorAdjustments = profile.Add<ColorAdjustments>(false);
        colorAdjustments.saturation.Override(-40f);
        colorAdjustments.colorFilter.Override(tint);

        volume.sharedProfile = profile;
    }

    #endregion
}
