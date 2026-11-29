using Assets.Scripts;
using Assets.Scripts.SelectionManager;
using Assets.Scripts.TeleportationManager;
using System;
using System.Collections.Generic;
using UnityEngine;

/// <summary>
/// Object the player can take control of (mirrors, robot tower...).
/// 3D "flat" port of the old XRBaseInteractable version: selection is now
/// driven by the FlatInteractor (mouse point & click) instead of VR controllers.
/// All serialized field names are preserved so existing prefabs keep their data.
/// </summary>
public class ControlableInteractable : MonoBehaviour, IAwareness, IControlable
{
    private float speedMovement = 0.5f;
    private float speedRotation = 25f;

    private float initialHeigth;

    [SerializeField] private bool isMovable = true;
    [SerializeField] private bool isRotable = true;

    [SerializeField] private GameObject rotatingPart;

    [SerializeField] private List<GameObject> selectionWitnesses;

    private RandomSelectionSound randomSounds;

    [SerializeField] private AudioSource audioSource;

    private Vector3 vectorMovement;
    private Vector3 vectorRotation;
    public Vector3 VectorMovement { get => vectorMovement; set => vectorMovement = value; }
    public Vector3 VectorRotation { get => vectorRotation; set => vectorRotation = value; }

    /// <summary>
    /// True while the player points at this object with the cursor.
    /// </summary>
    public bool IsHovered { get; private set; }

    /// <summary>
    /// True while the player has selected this object and can move/rotate it.
    /// </summary>
    public bool IsSelected { get; private set; }

    /// <summary>
    /// Robot can move when player move
    /// </summary>
    private bool canMoveWhenPlayerMove = false;
    /// <summary>
    /// Robot can rotate when player rotate
    /// </summary>
    private bool canRotateWhenPlayerRotate = false;

    public event ControlHandler OnControl;
    public event DiscontrolHandler OnDiscontrol;

    private void Awake()
    {
        initialHeigth = this.gameObject.transform.position.y;
        randomSounds = FindObjectOfType<RandomSelectionSound>();
        if (audioSource == null)
        {
            audioSource = GetComponentInChildren<AudioSource>();
        }
    }

    private void Start()
    {
        SetSelectionWitnessVisibility(false);
    }

    void Update()
    {
        if (canMoveWhenPlayerMove && isMovable)
        {
            Move();
        }

        if (canRotateWhenPlayerRotate && isRotable)
        {
            Rotate();
        }
    }

    #region Selection API (driven by FlatInteractor)

    /// <summary>
    /// Take control of this object (was OnSelectEntered with VR controllers).
    /// </summary>
    public void Select()
    {
        if (IsSelected)
        {
            return;
        }

        IsSelected = true;
        BehaviourWhenPlayerEnter();
    }

    /// <summary>
    /// Release control of this object (was OnSelectExited).
    /// </summary>
    public void Deselect()
    {
        if (!IsSelected)
        {
            return;
        }

        BehaviourWhenPlayerExit();
        IsSelected = false;
    }

    /// <summary>
    /// Hover feedback from the FlatInteractor.
    /// </summary>
    public void SetHover(bool hovered)
    {
        IsHovered = hovered;
    }

    #endregion

    public void Move()
    {
        //Camera logic (relative to the main camera, like the VR version)
        float x = VectorMovement.x * speedMovement * Time.deltaTime;
        float z = VectorMovement.z * speedMovement * Time.deltaTime;

        if (Math.Abs(z) >= Math.Abs(x))
        {
            this.transform.Translate(Camera.main.transform.forward * 100 * z * Time.deltaTime, Space.World);
            this.transform.Translate(0, (initialHeigth - this.transform.position.y), 0);
        }
        else
        {
            this.transform.Translate(Camera.main.transform.right * 100 * x * Time.deltaTime, Space.World);
            this.transform.Translate(0, (initialHeigth - this.transform.position.y), 0);
        }
    }

    private void Rotate()
    {
        //Stuff to rotate
        float y = VectorRotation.x * speedRotation * Time.deltaTime;
        rotatingPart.transform.Rotate(0, -y, 0, Space.World);
    }

    public void BehaviourWhenPlayerEnter()
    {
        Debug.Log("Player can move controlable");
        canMoveWhenPlayerMove = true;
        canRotateWhenPlayerRotate = true;
        SetSelectionWitnessVisibility(true);
        PlaySelectionSound(randomSounds != null ? randomSounds.RandomObjectSelectionAudioClip() : null);
        OnControl?.Invoke();
    }

    public void BehaviourWhenPlayerExit()
    {
        Debug.Log("Player can't move controlable");
        OnDiscontrol?.Invoke();
        vectorMovement = Vector3.zero;
        vectorRotation = Vector3.zero;
        canMoveWhenPlayerMove = false;
        canRotateWhenPlayerRotate = false;
        SetSelectionWitnessVisibility(false);
        PlaySelectionSound(randomSounds != null ? randomSounds.RandomObjectUnselectionAudioClip() : null);
    }

    private void PlaySelectionSound(AudioClip clip)
    {
        if (audioSource != null && clip != null)
        {
            audioSource.PlayOneShot(clip);
        }
    }

    private void SetSelectionWitnessVisibility(bool isVisible)
    {
        if (selectionWitnesses != null)
        {
            foreach (GameObject witness in selectionWitnesses)
            {
                witness.SetActive(isVisible);
            }
        }
    }
}
