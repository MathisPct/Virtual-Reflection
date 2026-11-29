using UnityEngine;
using UnityEngine.InputSystem;

namespace Assets.Scripts
{
    /// <summary>
    /// Player rig for the 3D "flat" version of the game.
    /// The rig itself never walks: it is moved by the TeleportationManager
    /// (point & click teleportation, faithful to the VR version).
    /// This component reads the gameplay actions every frame and feeds them
    /// to the object currently under control (mirrors, robot tower...).
    /// </summary>
    public class Player : MonoBehaviour
    {
        [Header("Input")]
        [Tooltip("FlatControls input action asset (Gameplay + UI maps)")]
        [SerializeField] private InputActionAsset controls;

        [Header("Controlled object")]
        [SerializeField] private ControlableInteractable controlable;

        [Header("Mouse settings")]
        [Tooltip("Rotation added to the selected object when dragging with right mouse button")]
        [SerializeField] private float mouseRotationSensitivity = 0.15f;

        private InputAction movementAction;
        private InputAction rotationAction;

        private Assets.Scripts.XRExtension.TeleportationManager teleportationManager;

        public ControlableInteractable Controlable
        {
            get => controlable;
            set => controlable = value;
        }

        private void Awake()
        {
            if (controls != null)
            {
                movementAction = controls.FindActionMap("Gameplay").FindAction("Movement");
                rotationAction = controls.FindActionMap("Gameplay").FindAction("Rotation");
            }
            else
            {
                Debug.LogWarning("[Player] No InputActionAsset assigned, object control will not work.");
            }
        }

        private void Start()
        {
            if (controls != null)
            {
                controls.Enable();
            }

            var spawn = FindObjectOfType<Spawn>();
            if (spawn != null)
            {
                this.transform.position = spawn.gameObject.transform.position;
                this.transform.rotation = spawn.gameObject.transform.rotation;
                Debug.Log("TELEPORTED TO SPAWN");
            }
            else
            {
                Debug.Log("SPAWN NOT FOUND");
            }
        }

        private void Update()
        {
            HandleControlledObject();
        }

        /// <summary>
        /// Poll movement/rotation inputs and forward them to the selected object.
        /// - ZQSD/WASD or arrow keys: move the object (camera relative).
        /// - A/Q or E keys, or right mouse button drag: rotate the object.
        /// </summary>
        private void HandleControlledObject()
        {
            if (Time.timeScale == 0f)
            {
                return;
            }

            if (teleportationManager == null)
            {
                teleportationManager = FindObjectOfType<Assets.Scripts.XRExtension.TeleportationManager>();
            }
            if (teleportationManager != null && teleportationManager.IsTeleporting)
            {
                return;
            }

            if (Controlable == null)
            {
                return;
            }

            Vector2 movement = movementAction != null ? movementAction.ReadValue<Vector2>() : Vector2.zero;
            Controlable.VectorMovement = new Vector3(movement.x, 0f, movement.y);

            float rotation = rotationAction != null ? rotationAction.ReadValue<Vector2>().x : 0f;

            var mouse = Mouse.current;
            if (mouse != null && mouse.rightButton.isPressed)
            {
                rotation += mouse.delta.ReadValue().x * mouseRotationSensitivity;
            }

            Controlable.VectorRotation = new Vector3(rotation, 0f, 0f);
        }

        /// <summary>
        /// Deselect the object currently under control (if any).
        /// </summary>
        public void DeselectCurrent()
        {
            if (Controlable != null)
            {
                Controlable.Deselect();
                Controlable = null;
            }
        }
    }
}
