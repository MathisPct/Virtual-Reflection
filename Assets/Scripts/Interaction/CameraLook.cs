using Assets.Scripts;
using Assets.Scripts.XRExtension;
using UnityEngine;
using UnityEngine.InputSystem;

/// <summary>
/// Free-look for the flat version: reproduces the VR head movement.
/// Hold the middle mouse button (or the right button when no object is
/// selected) and drag to look around from the current teleport anchor.
/// The look orientation resets to the anchor's forward on each teleport.
/// </summary>
public class CameraLook : MonoBehaviour
{
    [Tooltip("Look sensitivity (degrees per pixel of mouse movement)")]
    [SerializeField] private float sensitivity = 0.12f;

    [SerializeField] private float maxPitch = 85f;

    [SerializeField] private Player player;

    private TeleportationManager teleportationManager;

    private float yaw;
    private float pitch;

    private void Awake()
    {
        if (player == null)
        {
            player = FindObjectOfType<Player>();
        }
        yaw = 0f;
        pitch = 0f;
    }

    private void Update()
    {
        if (Time.timeScale == 0f)
        {
            return;
        }

        if (teleportationManager == null)
        {
            teleportationManager = FindObjectOfType<TeleportationManager>();
        }
        if (teleportationManager != null && teleportationManager.IsTeleporting)
        {
            return;
        }

        var mouse = Mouse.current;
        if (mouse == null)
        {
            return;
        }

        bool look =
            mouse.middleButton.isPressed
            || (mouse.rightButton.isPressed && (player == null || player.Controlable == null));

        if (!look)
        {
            return;
        }

        Vector2 delta = mouse.delta.ReadValue();
        yaw += delta.x * sensitivity;
        pitch = Mathf.Clamp(pitch - delta.y * sensitivity, -maxPitch, maxPitch);

        transform.localRotation = Quaternion.Euler(pitch, yaw, 0f);
    }

    /// <summary>
    /// Reset look orientation to the rig's forward (called on each teleport).
    /// </summary>
    public void ResetLook()
    {
        yaw = 0f;
        pitch = 0f;
        transform.localRotation = Quaternion.identity;
    }
}
