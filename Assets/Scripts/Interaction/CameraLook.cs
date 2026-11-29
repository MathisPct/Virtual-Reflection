using Assets.Scripts;
using Assets.Scripts.XRExtension;
using UnityEngine;
using UnityEngine.InputSystem;

/// <summary>
/// Free-look for the flat version: reproduces the VR head movement.
/// Hold the middle mouse button (or the right button when no object is
/// selected) and drag to look around from the current teleport anchor.
/// The look orientation resets to the anchor's forward on each teleport.
/// Rotation is direct (1:1 with the mouse, no inertia) to avoid motion sickness.
/// Only when the player stays still, a subtle breathing and head drift fade in
/// (slightly faster with the Backrooms tension). A soft dip follows each teleport.
/// </summary>
public class CameraLook : MonoBehaviour
{
    [Header("Look")]
    [Tooltip("Look sensitivity (degrees per pixel of mouse movement)")]
    [SerializeField] private float sensitivity = 0.12f;

    [SerializeField] private float maxPitch = 85f;

    [SerializeField] private Player player;

    [Header("Idle effects (only when not rotating)")]
    [Tooltip("Delay (s) after the last rotation before the idle effects come back")]
    [SerializeField] private float idleDelay = 0.4f;
    [Tooltip("Time (s) for the idle effects to fade back in")]
    [SerializeField] private float idleFadeInTime = 1.5f;
    [Tooltip("Time (s) for the idle effects to fade out when the player starts rotating")]
    [SerializeField] private float idleFadeOutTime = 0.15f;

    [Header("Breathing")]
    [SerializeField] private float breathsPerMinuteCalm = 12f;
    [SerializeField] private float breathsPerMinuteTense = 20f;
    [Tooltip("Vertical chest movement (meters)")]
    [SerializeField] private float breathHeight = 0.005f;
    [Tooltip("Head nod while breathing (degrees)")]
    [SerializeField] private float breathPitch = 0.1f;
    [Tooltip("Breathing amplitude multiplier at max tension (out of breath)")]
    [SerializeField] private float tenseBreathMultiplier = 1.4f;

    [Header("Body sway")]
    [Tooltip("Slow involuntary drift of the head (degrees)")]
    [SerializeField] private float swayAmount = 0.08f;
    [SerializeField] private float swaySpeed = 0.08f;

    [Header("Teleport landing")]
    [Tooltip("Downward speed (m/s) given to the head on arrival: the body sinks then straightens up")]
    [SerializeField] private float landingImpulse = 0.35f;
    [SerializeField] private float landingStiffness = 55f;
    [Tooltip("2 * sqrt(stiffness) = no bounce")]
    [SerializeField] private float landingDamping = 15f;

    private TeleportationManager teleportationManager;

    private Vector3 basePosition;

    private float yaw;
    private float pitch;

    private float idleWeight = 1f;
    private float timeSinceLastLook = 999f;

    private float breathPhase;
    private float breathAmplitude = 1f;
    private float swaySeed;

    private float landingOffset;
    private float landingVelocity;

    private void Awake()
    {
        if (player == null)
        {
            player = FindObjectOfType<Player>();
        }
        basePosition = transform.localPosition;
        swaySeed = Random.value * 100f;
    }

    private void Update()
    {
        // Unscaled: you keep breathing while the game is paused
        float dt = Mathf.Min(Time.unscaledDeltaTime, 0.1f);

        bool rotating = ReadLookInput();

        timeSinceLastLook = rotating ? 0f : timeSinceLastLook + dt;
        if (timeSinceLastLook > idleDelay)
        {
            idleWeight = Mathf.MoveTowards(idleWeight, 1f, dt / Mathf.Max(idleFadeInTime, 0.01f));
        }
        else
        {
            idleWeight = Mathf.MoveTowards(idleWeight, 0f, dt / Mathf.Max(idleFadeOutTime, 0.01f));
        }
        // Smooth start/stop of the fade
        float idle = Mathf.SmoothStep(0f, 1f, idleWeight);

        float tension = BackroomsAmbience.Tension;

        // Breathing: phase accumulation keeps it continuous when the rate changes
        float bpm = Mathf.Lerp(breathsPerMinuteCalm, breathsPerMinuteTense, tension);
        breathPhase += dt * bpm / 60f;
        if (breathPhase > 1000f) breathPhase -= 1000f;
        float targetAmplitude = Mathf.Lerp(1f, tenseBreathMultiplier, tension);
        breathAmplitude = Mathf.Lerp(breathAmplitude, targetAmplitude, 1f - Mathf.Exp(-1.5f * dt));

        float angle = breathPhase * 2f * Mathf.PI;
        // Slightly asymmetric: slow inhale, quicker exhale
        float breath = (Mathf.Sin(angle) + 0.25f * Mathf.Sin(2f * angle)) * breathAmplitude * idle;

        float time = Time.unscaledTime * swaySpeed;
        float swayPitch = (Mathf.PerlinNoise(swaySeed, time) - 0.5f) * 2f * swayAmount * idle;
        float swayYaw = (Mathf.PerlinNoise(swaySeed + 31.7f, time) - 0.5f) * 2f * swayAmount * idle;

        // Damped spring for the teleport landing
        float springForce = -landingStiffness * landingOffset - landingDamping * landingVelocity;
        landingVelocity += springForce * dt;
        landingOffset += landingVelocity * dt;

        transform.localPosition = basePosition + new Vector3(0f, breath * breathHeight + landingOffset, 0f);
        transform.localRotation = Quaternion.Euler(
            pitch - breath * breathPitch + swayPitch,
            yaw + swayYaw,
            0f);
    }

    /// <summary>
    /// Applies the mouse look directly. Returns true while the player is rotating the view.
    /// </summary>
    private bool ReadLookInput()
    {
        if (Time.timeScale == 0f)
        {
            return false;
        }

        if (teleportationManager == null)
        {
            teleportationManager = FindObjectOfType<TeleportationManager>();
        }
        if (teleportationManager != null && teleportationManager.IsTeleporting)
        {
            return false;
        }

        var mouse = Mouse.current;
        if (mouse == null)
        {
            return false;
        }

        bool look =
            mouse.middleButton.isPressed
            || (mouse.rightButton.isPressed && (player == null || player.Controlable == null));

        if (!look)
        {
            return false;
        }

        Vector2 delta = mouse.delta.ReadValue();
        yaw += delta.x * sensitivity;
        pitch = Mathf.Clamp(pitch - delta.y * sensitivity, -maxPitch, maxPitch);
        return true;
    }

    /// <summary>
    /// Camera position relative to the rig, without breathing / landing offsets.
    /// </summary>
    public Vector3 BaseLocalPosition => basePosition;

    /// <summary>
    /// Reset look orientation to the rig's forward (called on each teleport).
    /// </summary>
    /// <param name="landing">Play the soft "settling" dip of the body on arrival</param>
    public void ResetLook(bool landing = true)
    {
        yaw = 0f;
        pitch = 0f;

        // Applied immediately: the caller may re-orient the rig in the same frame
        transform.localRotation = Quaternion.identity;
        transform.localPosition = basePosition;

        landingOffset = 0f;
        landingVelocity = landing ? -landingImpulse : 0f;
    }
}
