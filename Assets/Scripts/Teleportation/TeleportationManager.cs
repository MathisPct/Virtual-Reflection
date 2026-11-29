using Assets.Scripts.TeleportationManager;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace Assets.Scripts.XRExtension
{
    /// <summary>
    /// Sequences player teleportations in the 3D "flat" version:
    /// fade to black, move the player rig to the destination anchor,
    /// reset the view, fade back. Keeps the history of visited anchors
    /// (used by the pause menu to go back to the last camera / the spawn).
    /// Ported from the VR version: the XR TeleportationProvider and
    /// XRInteractionManager are replaced by direct transform moves.
    /// </summary>
    public class TeleportationManager : MonoBehaviour
    {
        /// <summary>
        /// Object where the player in teleport
        /// Is modify when player teleport in object
        /// </summary>
        [SerializeField] private TeleportAwareness actualObjectPlayerTeleportIn;

        /// <summary>
        /// Last object which received player
        /// </summary>
        [SerializeField] private TeleportAwareness lastObjectPlayerTeleportIn;

        [SerializeField] private List<GameObject> teleportableObjects;

        [SerializeField] private List<TeleportAwareness> history;

        [SerializeField] private bool teleportSpawn = false;

        [SerializeField] private bool teleportPrevious = false;

        [SerializeField] private Transition screenFade;

        [Header("Transit (flight to the anchor instead of a black fade)")]
        [SerializeField] private bool useTransitFlight = true;
        [Tooltip("Travel speed (m/s), the duration is clamped below")]
        [SerializeField] private float transitSpeed = 14f;
        [SerializeField] private float minTransitDuration = 0.7f;
        [SerializeField] private float maxTransitDuration = 1.6f;
        [Tooltip("Height of the trajectory arc, relative to the travelled distance")]
        [Range(0f, 0.5f)] [SerializeField] private float transitArc = 0.12f;

        [Header("Flat rig (auto-found at runtime if not set)")]

        [SerializeField] private Player playerRig;

        [SerializeField] private CameraLook cameraLook;

        [SerializeField] private TeleportTransitEffect transitEffect;

        private Coroutine teleportRoutine;

        private AudioSource audioSource;
        private RandomSelectionSound randomTeleportationSounds;

        /// <summary>
        /// True while a teleportation sequence is running (fade in progress).
        /// Interactors and object control wait for the sequence to finish.
        /// </summary>
        public bool IsTeleporting { get; private set; }

        void Awake()
        {
            history = new List<TeleportAwareness>();
            screenFade = FindObjectOfType<Transition>();
            playerRig = FindObjectOfType<Player>();
            cameraLook = FindObjectOfType<CameraLook>();
            transitEffect = FindObjectOfType<TeleportTransitEffect>();
            audioSource = GetComponentInChildren<AudioSource>();
            randomTeleportationSounds = FindObjectOfType<RandomSelectionSound>();

            //ADD SPAWN TO HISTORY
            var selection = FindObjectOfType<Spawn>();
            if (selection != null)
            {
                history.Add(selection);
            }
        }

        public TeleportAwareness ActualObjectPlayerTeleportIn
        {
            get
            {
                TeleportAwareness actual = null;
                actual = history[history.Count - 1];
                actualObjectPlayerTeleportIn = actual;
                return actualObjectPlayerTeleportIn;
            }
        }

        public TeleportAwareness LastObjectPlayerTeleportIn
        {
            get
            {
                TeleportAwareness previous = null;
                if (history.Count > 1) previous = history[history.Count - 2];
                lastObjectPlayerTeleportIn = previous;
                return lastObjectPlayerTeleportIn;
            }
        }

        /// <summary>
        /// Gère le comportement d'un objet lorsque le joueur se téléporte dessus
        /// </summary>
        public void TeleportationBehaviour()
        {
            if (LastObjectPlayerTeleportIn?.GetComponent<IAwareness>() != null)
                LastObjectPlayerTeleportIn.GetComponent<IAwareness>().BehaviourWhenPlayerExit();
            if (ActualObjectPlayerTeleportIn?.GetComponent<IAwareness>() != null)
                ActualObjectPlayerTeleportIn.GetComponent<IAwareness>().BehaviourWhenPlayerEnter();
        }

        public void AddToHistory(TeleportAwareness teleportAwareness)
        {
            if (teleportAwareness != null) history.Add(teleportAwareness);
        }

        public void GoToPreviousPoint()
        {
            if (history.Count - 1 > 0)
            {
                IAwareness oldActual = history[history.Count - 1].GetComponent<IAwareness>();

                //delete actual element where player is
                history.RemoveAt(history.Count - 1);

                if (oldActual != null)
                {
                    //behaviour triggered when the player move from the old current teleportable
                    oldActual.BehaviourWhenPlayerExit();
                }

                TeleportToGameObject(ActualObjectPlayerTeleportIn.TransformOfDestination);
            }
        }

        /// <summary>
        /// Allow player to teleport back to the spawn
        /// </summary>
        public void GoToSpawn()
        {
            while (history.Count != 1)
            {
                GoToPreviousPoint();
            }
        }

        private void Update()
        {
            if (teleportSpawn)
            {
                GoToSpawn();
                teleportSpawn = false;
            }

            if (teleportPrevious)
            {
                GoToPreviousPoint();
                teleportPrevious = false;
            }
        }

        /// <summary>
        /// Allow to teleport player into game object
        /// </summary>
        /// <param name="gameObject">Game object where player is teleport</param>
        public void TeleportToGameObject(Transform destination)
        {
            TeleportDestination teleportDestination = new TeleportDestination();
            teleportDestination.Position = destination.position;
            teleportDestination.Rotation = destination.rotation;

            if (useTransitFlight && playerRig != null)
            {
                // A new request during a flight (e.g. GoToSpawn chaining previous points)
                // re-targets the flight from the current position
                if (teleportRoutine != null)
                {
                    StopCoroutine(teleportRoutine);
                }
                teleportRoutine = StartCoroutine(TransitSequence(teleportDestination));
            }
            else
            {
                teleportRoutine = StartCoroutine(TeleportSequence(teleportDestination));
            }
        }

        private void PlayTeleportSound()
        {
            if (audioSource != null && randomTeleportationSounds != null)
            {
                audioSource.PlayOneShot(randomTeleportationSounds.RandomTeleportationAudioClip());
            }
        }

        /// <summary>
        /// Flies the player from the current view to the destination anchor along a
        /// slight arc, while the world reveals its digital nature (TeleportTransitEffect).
        /// The trajectory is computed for the camera so the flight starts exactly
        /// from what the player is currently looking at.
        /// </summary>
        private IEnumerator TransitSequence(TeleportDestination destination)
        {
            IsTeleporting = true;
            PlayTeleportSound();

            playerRig.DeselectCurrent();

            Transform rig = playerRig.transform;
            Camera cam = Camera.main;
            Vector3 cameraOffset = cameraLook != null
                ? cameraLook.BaseLocalPosition
                : (cam != null ? cam.transform.localPosition : Vector3.zero);

            Vector3 startPosition = cam != null ? cam.transform.position : rig.position + rig.rotation * cameraOffset;
            Quaternion startRotation = cam != null ? cam.transform.rotation : rig.rotation;

            // The current look direction becomes the rig orientation (no visual jump)
            if (cameraLook != null)
            {
                cameraLook.ResetLook(false);
            }
            rig.SetPositionAndRotation(startPosition - startRotation * cameraOffset, startRotation);

            Vector3 endPosition = destination.Position + destination.Rotation * cameraOffset;
            Quaternion endRotation = destination.Rotation;

            float distance = Vector3.Distance(startPosition, endPosition);
            float duration = Mathf.Clamp(distance / Mathf.Max(transitSpeed, 0.01f), minTransitDuration, maxTransitDuration);
            Vector3 arcControl = (startPosition + endPosition) * 0.5f + Vector3.up * distance * transitArc;

            if (transitEffect != null)
            {
                transitEffect.Begin(startPosition, duration);
            }

            float elapsed = 0f;
            while (elapsed < duration)
            {
                yield return null;

                float dt = Mathf.Min(Time.unscaledDeltaTime, 0.1f);
                elapsed += dt;
                float t = Mathf.Clamp01(elapsed / duration);
                // Smootherstep: soft departure and arrival
                float eased = t * t * t * (t * (t * 6f - 15f) + 10f);

                Vector3 position = QuadraticBezier(startPosition, arcControl, endPosition, eased);
                Quaternion rotation = Quaternion.Slerp(startRotation, endRotation, eased);
                rig.SetPositionAndRotation(position - rotation * cameraOffset, rotation);

                if (transitEffect != null)
                {
                    transitEffect.Evaluate(t, dt);
                }
            }

            rig.SetPositionAndRotation(destination.Position, destination.Rotation);

            if (transitEffect != null)
            {
                transitEffect.End();
            }
            if (cameraLook != null)
            {
                cameraLook.ResetLook(true);
            }

            teleportRoutine = null;
            IsTeleporting = false;

            // Last: may load another scene (exit anchor)
            this.TeleportationBehaviour();
        }

        private static Vector3 QuadraticBezier(Vector3 a, Vector3 control, Vector3 b, float t)
        {
            float u = 1f - t;
            return u * u * a + 2f * u * t * control + t * t * b;
        }

        /// <summary>
        /// Legacy transition: disable interaction and fade to black.
        /// Wait, then do the teleport stuff, fade from black to transparent transition, enable interaction
        /// </summary>
        private IEnumerator TeleportSequence(TeleportDestination destination)
        {
            if (IsTeleporting)
            {
                yield break;
            }

            //disable interation and fade to black transition
            PlayTeleportSound();
            IsTeleporting = true;
            if (screenFade != null)
            {
                screenFade.FadeIn();
                // Wait, then do the teleport stuff, fade from black to transparent transition, enable interaction
                yield return new WaitForSeconds(screenFade.DurationFadeIn);
            }

            this.TeleportationBehaviour();

            // Move the whole rig (root transform) to the destination anchor
            if (playerRig != null)
            {
                playerRig.transform.SetPositionAndRotation(destination.Position, destination.Rotation);

                // Release any selected object before looking around
                playerRig.DeselectCurrent();
            }

            // Reset the free-look orientation to face the anchor's forward
            if (cameraLook != null)
            {
                cameraLook.ResetLook();
            }

            if (screenFade != null)
            {
                screenFade.FadeOut();
            }
            IsTeleporting = false;
        }

        /// <summary>
        /// Destination of a teleportation (flat replacement of XRI's TeleportRequest).
        /// </summary>
        public struct TeleportDestination
        {
            public Vector3 Position;
            public Quaternion Rotation;
        }
    }
}
