using UnityEngine;

namespace Assets.Scripts.XRExtension
{
    /// <summary>
    /// Allow player to teleport in transform destination.
    /// 3D "flat" port of the old BaseTeleportationInteractable: instead of being
    /// activated by a VR ray interactor, the destination is pointed and clicked
    /// with the mouse (see FlatInteractor, which drives hover + click).
    /// </summary>
    public class TeleportAwareness : MonoBehaviour
    {
        [SerializeField] private TeleportationManager teleportationManager;

        /// <summary>
        /// Transform of destination game object where the script is attached
        /// </summary>
        [SerializeField] private Transform transformOfDestination;

        /// <summary>
        /// True while the cursor points at this anchor (driven by FlatInteractor).
        /// </summary>
        public bool IsHovered { get; private set; }

        private void Awake()
        {
            if (teleportationManager == null)
            {
                teleportationManager = FindObjectOfType<TeleportationManager>();
            }
        }

        public Transform TransformOfDestination { get => transformOfDestination; set => transformOfDestination = value; }

        /// <summary>
        /// See <see cref="MonoBehaviour"/>.
        /// </summary>
        protected void OnValidate()
        {
            if (transformOfDestination == null)
                transformOfDestination = transform;
        }

        /// <summary>
        /// Called when gizmos are drawn.
        /// </summary>
        protected void OnDrawGizmos()
        {
            if (transformOfDestination == null)
                return;

            Gizmos.color = Color.blue;
            Gizmos.DrawWireCube(transformOfDestination.position, Vector3.one);
            Gizmos.matrix = Matrix4x4.TRS(transformOfDestination.position, transformOfDestination.rotation, Vector3.one);
            Gizmos.color = Color.red;
            Gizmos.DrawLine(Vector3.zero, Vector3.right);
            Gizmos.color = Color.green;
            Gizmos.DrawLine(Vector3.zero, Vector3.up);
            Gizmos.color = Color.blue;
            Gizmos.DrawLine(Vector3.zero, Vector3.forward);
            Gizmos.matrix = Matrix4x4.identity;
        }

        /// <summary>
        /// Hover state from the FlatInteractor (reticle is handled there).
        /// </summary>
        public void SetHover(bool hovered)
        {
            IsHovered = hovered;
        }

        /// <summary>
        /// Teleport the player to this anchor's destination
        /// (was GenerateTeleportRequest with VR ray interactor).
        /// </summary>
        public void RequestTeleport()
        {
            if (teleportationManager == null)
            {
                teleportationManager = FindObjectOfType<TeleportationManager>();
            }

            if (teleportationManager == null || transformOfDestination == null)
                return;

            teleportationManager.AddToHistory(this);
            teleportationManager.TeleportToGameObject(transformOfDestination);
        }
    }
}
