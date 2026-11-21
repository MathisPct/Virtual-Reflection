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

        [Header("Flat rig (auto-found at runtime if not set)")]

        [SerializeField] private Player playerRig;

        [SerializeField] private CameraLook cameraLook;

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
            StartCoroutine(TeleportSequence(teleportDestination));
        }

        /// <summary>
        /// Disable interaction and fade to black (transition).
        /// Wait, then do the teleport stuff, fade from black to transparent transition, enable interaction
        /// </summary>
        private IEnumerator TeleportSequence(TeleportDestination destination)
        {
            if (IsTeleporting)
            {
                yield break;
            }

            //disable interation and fade to black transition
            if (audioSource != null && randomTeleportationSounds != null)
            {
                audioSource.PlayOneShot(randomTeleportationSounds.RandomTeleportationAudioClip());
            }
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
