using Assets.Scripts;
using Assets.Scripts.XRExtension;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.InputSystem;

/// <summary>
/// Point & click interactor for the 3D "flat" version.
/// Replaces the two VR ray controllers:
/// - Hover a teleport anchor (cabine, security camera...) with the cursor:
///   a reticle appears, click to teleport there.
/// - Click a controllable object (mirror, robot tower...) to select it,
///   then move it with ZQSD/WASD (or arrows) and rotate it with A/Q-E
///   or right mouse drag (see Player).
/// - Click on empty space to release the selected object.
/// The camera look-around is handled by CameraLook (drag with middle button,
/// or right button when nothing is selected).
/// </summary>
public class FlatInteractor : MonoBehaviour
{
    [SerializeField] private Player player;

    [SerializeField] private TeleportationManager teleportationManager;

    [Tooltip("Reticle prefab shown at the cursor position when hovering a teleport anchor")]
    [SerializeField] private GameObject reticlePrefab;

    [Tooltip("Max distance of the interaction ray (from camera through cursor)")]
    [SerializeField] private float maxInteractionDistance = 60f;

    [SerializeField] private LayerMask interactionMask = ~0;

    private Camera camera3d;
    private GameObject reticleInstance;
    private TeleportAwareness hoveredAnchor;
    private ControlableInteractable hoveredControlable;

    private void Awake()
    {
        camera3d = GetComponent<Camera>();
        if (player == null)
        {
            player = FindObjectOfType<Player>();
        }
        if (teleportationManager == null)
        {
            teleportationManager = FindObjectOfType<TeleportationManager>();
        }
    }

    private void Start()
    {
        if (reticlePrefab != null)
        {
            reticleInstance = Instantiate(reticlePrefab);
            reticleInstance.name = "HoverReticle";
            reticleInstance.SetActive(false);
        }
    }

    private void Update()
    {
        if (Time.timeScale == 0f)
        {
            SetHovered(null, null);
            return;
        }

        if (teleportationManager != null && teleportationManager.IsTeleporting)
        {
            SetHovered(null, null);
            return;
        }

        var mouse = Mouse.current;
        if (mouse == null || camera3d == null)
        {
            return;
        }

        bool pointerOverUI = EventSystem.current != null && EventSystem.current.IsPointerOverGameObject();

        Ray ray = camera3d.ScreenPointToRay(mouse.position.ReadValue());
        RaycastHit hitInfo = default(RaycastHit);
        bool hasHit = !pointerOverUI
            && Physics.Raycast(ray, out hitInfo, maxInteractionDistance, interactionMask, QueryTriggerInteraction.Collide);

        TeleportAwareness anchor = hasHit ? hitInfo.collider.GetComponentInParent<TeleportAwareness>() : null;
        ControlableInteractable controlable = hasHit ? hitInfo.collider.GetComponentInParent<ControlableInteractable>() : null;

        // Anchors have priority over controllable objects (same hit has an anchor somewhere in parents)
        if (anchor != null)
        {
            controlable = null;
        }

        SetHovered(anchor, controlable);
        UpdateReticle(anchor, hasHit ? hitInfo : default(RaycastHit));

        // Click handling
        if (mouse.leftButton.wasPressedThisFrame && !pointerOverUI)
        {
            if (anchor != null)
            {
                if (player != null)
                {
                    player.DeselectCurrent();
                }
                anchor.RequestTeleport();
            }
            else if (controlable != null)
            {
                Select(controlable);
            }
            else if (player != null)
            {
                player.DeselectCurrent();
            }
        }
    }

    private void Select(ControlableInteractable controlable)
    {
        if (player == null)
        {
            return;
        }

        if (player.Controlable == controlable)
        {
            return;
        }

        player.DeselectCurrent();
        player.Controlable = controlable;
        controlable.Select();
    }

    private void SetHovered(TeleportAwareness anchor, ControlableInteractable controlable)
    {
        if (hoveredAnchor != anchor)
        {
            if (hoveredAnchor != null) hoveredAnchor.SetHover(false);
            if (anchor != null) anchor.SetHover(true);
            hoveredAnchor = anchor;
        }

        if (hoveredControlable != controlable)
        {
            if (hoveredControlable != null) hoveredControlable.SetHover(false);
            if (controlable != null) controlable.SetHover(true);
            hoveredControlable = controlable;
        }
    }

    private void UpdateReticle(TeleportAwareness anchor, RaycastHit hitInfo)
    {
        if (reticleInstance == null)
        {
            return;
        }

        if (anchor == null)
        {
            if (reticleInstance.activeSelf) reticleInstance.SetActive(false);
            return;
        }

        reticleInstance.transform.position = hitInfo.point;
        // Same orientation semantics as the XR ray reticle: forward along the surface normal
        reticleInstance.transform.rotation = Quaternion.LookRotation(hitInfo.normal != Vector3.zero ? hitInfo.normal : Vector3.up);
        if (!reticleInstance.activeSelf) reticleInstance.SetActive(true);
    }
}
