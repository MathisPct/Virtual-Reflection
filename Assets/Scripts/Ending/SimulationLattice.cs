using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

/// <summary>
/// Ending scene: builds the cube cell the player wakes up in from the decor
/// prefabs of the levels (walls, floor, ceiling), then draws a small grid of
/// identical cells glued to it (GPU instancing): the simulation the player
/// just went through is running for other subjects too.
/// The prefabs are measured at runtime (renderer bounds), so the cell adapts
/// to their real dimensions.
/// Cell space: origin = floor center, +Z = the wall the player faces,
/// the lattice spreads along X and Y, the front wall (-Z) is the open side.
/// </summary>
public class SimulationLattice : MonoBehaviour
{
    [Header("Decor prefabs")]
    [SerializeField] private GameObject wallPrefab;
    [SerializeField] private GameObject floorPrefab;
    [SerializeField] private GameObject ceilingPrefab;

    [Header("Cell")]
    [Tooltip("Floor center of the player's cell, forward = the wall the player faces. Defaults to the Spawn")]
    [SerializeField] private Transform anchor;
    [Tooltip("Same scale as the Decor root of the levels")]
    [SerializeField] private float cellScale = 0.5f;

    [Header("Lattice")]
    [SerializeField] private int columns = 6;
    [SerializeField] private int rows = 5;
    [Tooltip("Position of the player's cell in the grid (0 = left column)")]
    [SerializeField] private int playerColumn = 2;
    [Tooltip("Position of the player's cell in the grid (0 = bottom row)")]
    [SerializeField] private int playerRow = 2;

    [Header("Emissive strips")]
    [Tooltip("Emissive material of the decor (recolored, the asset is never modified)")]
    [SerializeField] private Material glowingMaterial;
    [SerializeField] private Color solvedColor = new Color(0f, 1f, 0.8044872f);
    [SerializeField] private Color unsolvedColor = new Color(0.7490196f, 0.10744024f, 0f);
    [SerializeField] private float emissionIntensity = 3f;
    [Tooltip("Share of the other cells whose subject is still stuck in the puzzle (orange strips)")]
    [Range(0f, 1f)] [SerializeField] private float unsolvedShare = 0.3f;
    [Tooltip("Number of independent flicker groups among the other cells")]
    [SerializeField] private int flickerGroups = 10;
    [Tooltip("Flicker bursts per second per group")]
    [SerializeField] private float flickerRate = 0.12f;

    private static readonly int EmissionColorId = Shader.PropertyToID("_EmissionColor");
    private const int MaxInstancesPerBatch = 1023;

    private class Part
    {
        public Mesh mesh;
        public int submesh;
        public Material material;
        public Matrix4x4 local;
        public bool glowing;
    }

    private class Batch
    {
        public Mesh mesh;
        public int submesh;
        public Material material;
        public readonly List<Matrix4x4[]> chunks = new List<Matrix4x4[]>();
    }

    private class GlowGroup
    {
        public Material material;
        public Color color;
        public float seed;
        public float burstTimeLeft;
        public float stutterTimer;
        public float stutterValue = 1f;
    }

    private Transform cellRoot;
    private readonly List<Renderer> frontWallRenderers = new List<Renderer>();
    private readonly List<Batch> batches = new List<Batch>();
    private readonly List<GlowGroup> glowGroups = new List<GlowGroup>();
    private readonly List<Material> runtimeMaterials = new List<Material>();
    private Material playerCellGlow;
    private bool instancing;

    private float halfSize = 2f;
    private float height = 4f;
    private float wallThickness;
    private float floorBottom;
    private float ceilingTop = 4f;
    private int cellCount;
    private Vector3 gridCenterLocal;
    private Vector2 gridSizeLocal;

    /// <summary>Root of the player's cell (scaled by cellScale).</summary>
    public Transform Cell => cellRoot;

    /// <summary>Distance (m) from the cell center to the inner face of a wall.</summary>
    public float HalfSizeWorld => halfSize * cellScale;

    /// <summary>Inner height (m) of the cell.</summary>
    public float HeightWorld => height * cellScale;

    /// <summary>Center of the player's cell, in world space.</summary>
    public Vector3 CellCenterWorld => cellRoot.TransformPoint(new Vector3(0f, height * 0.5f, 0f));

    /// <summary>Center of the whole grid (front plane), in world space.</summary>
    public Vector3 GridCenterWorld => cellRoot.TransformPoint(gridCenterLocal);

    /// <summary>Width and height (m) of the whole grid.</summary>
    public Vector2 GridSizeWorld => gridSizeLocal * cellScale;

    /// <summary>Number of cells including the player's.</summary>
    public int CellCount => cellCount;

    /// <summary>Draw the other cells (off while the player is enclosed).</summary>
    public bool LatticeVisible { get; set; }

    private void Awake()
    {
        BuildCell();
        BuildLattice();
    }

    private void OnDestroy()
    {
        foreach (Material material in runtimeMaterials)
        {
            if (material != null) Destroy(material);
        }
    }

    private void Update()
    {
        UpdateGlow(Time.deltaTime);

        if (!LatticeVisible) return;

        foreach (Batch batch in batches)
        {
            foreach (Matrix4x4[] chunk in batch.chunks)
            {
                if (instancing)
                {
                    Graphics.DrawMeshInstanced(batch.mesh, batch.submesh, batch.material, chunk, chunk.Length,
                        null, ShadowCastingMode.Off, false, gameObject.layer);
                }
                else
                {
                    foreach (Matrix4x4 matrix in chunk)
                    {
                        Graphics.DrawMesh(batch.mesh, matrix, batch.material, gameObject.layer, null, batch.submesh,
                            null, ShadowCastingMode.Off, false);
                    }
                }
            }
        }
    }

    /// <summary>
    /// Shows / hides the wall behind the player (its light stays on).
    /// </summary>
    public void SetFrontWallVisible(bool visible)
    {
        foreach (Renderer wallRenderer in frontWallRenderers)
        {
            if (wallRenderer != null) wallRenderer.enabled = visible;
        }
    }

    #region Cell

    private void BuildCell()
    {
        if (anchor == null)
        {
            var spawn = FindObjectOfType<Spawn>();
            anchor = spawn != null ? spawn.transform : transform;
        }

        cellRoot = new GameObject("Player Cell").transform;
        cellRoot.SetParent(transform, true);
        cellRoot.SetPositionAndRotation(anchor.position, Quaternion.Euler(0f, anchor.eulerAngles.y, 0f));
        cellRoot.localScale = Vector3.one;

        if (wallPrefab == null)
        {
            Debug.LogWarning("[SimulationLattice] No wall prefab assigned.");
            return;
        }

        // Measure one wall: the big panels give the cell size, the small parts
        // (trims, light) are on the inner side. Measured in the wall's own space.
        GameObject probe = Instantiate(wallPrefab, cellRoot, false);
        Transform wallSpace = probe.transform;
        Bounds all = default;
        bool hasAll = false;
        var partBounds = new List<Bounds>();
        foreach (MeshFilter filter in probe.GetComponentsInChildren<MeshFilter>())
        {
            if (filter.sharedMesh == null) continue;
            Bounds bounds = LocalBounds(filter, wallSpace);
            partBounds.Add(bounds);
            if (hasAll) all.Encapsulate(bounds); else { all = bounds; hasAll = true; }
        }

        Bounds panel = default;
        bool hasPanel = false;
        Vector3 detailSum = Vector3.zero;
        int detailCount = 0;
        foreach (Bounds bounds in partBounds)
        {
            if (bounds.size.y >= all.size.y * 0.6f && bounds.size.x >= all.size.x * 0.3f)
            {
                if (hasPanel) panel.Encapsulate(bounds); else { panel = bounds; hasPanel = true; }
            }
            else
            {
                detailSum += bounds.center;
                detailCount++;
            }
        }
        if (!hasPanel) panel = all;

        float inwardZ = 0f;
        Light[] wallLights = probe.GetComponentsInChildren<Light>();
        if (wallLights.Length > 0)
        {
            foreach (Light wallLight in wallLights)
            {
                inwardZ += wallSpace.InverseTransformPoint(wallLight.transform.position).z - panel.center.z;
            }
        }
        else if (detailCount > 0)
        {
            inwardZ = detailSum.z / detailCount - panel.center.z;
        }
        float inward = inwardZ < 0f ? -1f : 1f;

        halfSize = panel.size.x * 0.5f;
        height = panel.size.y;
        float thickness = panel.size.z;
        wallThickness = thickness;
        floorBottom = 0f;
        ceilingTop = height;
        var innerFace = new Vector3(panel.center.x, panel.min.y, inward > 0f ? panel.max.z : panel.min.z);

        PlaceWall(probe, Vector3.forward, inward, innerFace, "Wall Back");
        PlaceWall(Instantiate(wallPrefab, cellRoot, false), Vector3.left, inward, innerFace, "Wall Left");
        PlaceWall(Instantiate(wallPrefab, cellRoot, false), Vector3.right, inward, innerFace, "Wall Right");
        GameObject front = Instantiate(wallPrefab, cellRoot, false);
        PlaceWall(front, Vector3.back, inward, innerFace, "Wall Front");
        frontWallRenderers.AddRange(front.GetComponentsInChildren<Renderer>());

        float slabSize = halfSize * 2f + thickness * 2f;
        if (floorPrefab != null)
        {
            GameObject floor = FitSlab(Instantiate(floorPrefab, cellRoot, false), slabSize, 0f, true);
            floor.name = "Floor";
            floorBottom = HierarchyBounds(floor.transform, cellRoot).min.y;
        }
        if (ceilingPrefab != null)
        {
            GameObject ceiling = FitSlab(Instantiate(ceilingPrefab, cellRoot, false), slabSize, height, false);
            ceiling.name = "Ceiling";
            ceilingTop = HierarchyBounds(ceiling.transform, cellRoot).max.y;
        }

        // Our strips glow like a solved room
        if (glowingMaterial != null)
        {
            playerCellGlow = CreateRuntimeMaterial(glowingMaterial, "Player Cell", false);
            foreach (Renderer cellRenderer in cellRoot.GetComponentsInChildren<Renderer>())
            {
                Material[] materials = cellRenderer.sharedMaterials;
                bool changed = false;
                for (int i = 0; i < materials.Length; i++)
                {
                    if (materials[i] == glowingMaterial)
                    {
                        materials[i] = playerCellGlow;
                        changed = true;
                    }
                }
                if (changed) cellRenderer.sharedMaterials = materials;
            }
        }
    }

    private void PlaceWall(GameObject wall, Vector3 outward, float inward, Vector3 innerFace, string wallName)
    {
        wall.name = wallName;
        // Local inner side (0, 0, inward) must point to the center
        Quaternion rotation = Quaternion.LookRotation(-outward * inward, Vector3.up);
        wall.transform.localRotation = rotation;
        wall.transform.localPosition = outward * halfSize - rotation * innerFace;
    }

    /// <summary>
    /// Scales a floor / ceiling prefab to cover the cell and puts its top (floor)
    /// or bottom (ceiling) at the given height.
    /// </summary>
    private GameObject FitSlab(GameObject slab, float size, float y, bool alignTop)
    {
        Bounds bounds = HierarchyBounds(slab.transform, cellRoot);
        if (bounds.size.x > 0.001f && bounds.size.z > 0.001f)
        {
            Vector3 scale = slab.transform.localScale;
            scale.x *= size / bounds.size.x;
            scale.z *= size / bounds.size.z;
            slab.transform.localScale = scale;
        }

        bounds = HierarchyBounds(slab.transform, cellRoot);
        float offsetY = y - (alignTop ? bounds.max.y : bounds.min.y);
        slab.transform.localPosition += new Vector3(-bounds.center.x, offsetY, -bounds.center.z);
        return slab;
    }

    private static Bounds HierarchyBounds(Transform root, Transform space)
    {
        Bounds result = new Bounds(space.InverseTransformPoint(root.position), Vector3.zero);
        bool first = true;
        foreach (MeshFilter filter in root.GetComponentsInChildren<MeshFilter>())
        {
            if (filter.sharedMesh == null) continue;
            Bounds bounds = LocalBounds(filter, space);
            if (first) { result = bounds; first = false; } else result.Encapsulate(bounds);
        }
        return result;
    }

    /// <summary>
    /// Axis-aligned bounds of a mesh expressed in the given space (works with non readable meshes).
    /// </summary>
    private static Bounds LocalBounds(MeshFilter filter, Transform space)
    {
        Bounds meshBounds = filter.sharedMesh.bounds;
        Matrix4x4 toSpace = space.worldToLocalMatrix * filter.transform.localToWorldMatrix;
        Vector3 center = meshBounds.center;
        Vector3 extents = meshBounds.extents;
        var result = new Bounds(toSpace.MultiplyPoint3x4(center), Vector3.zero);
        for (int i = 0; i < 8; i++)
        {
            var corner = new Vector3(
                (i & 1) == 0 ? -extents.x : extents.x,
                (i & 2) == 0 ? -extents.y : extents.y,
                (i & 4) == 0 ? -extents.z : extents.z);
            result.Encapsulate(toSpace.MultiplyPoint3x4(center + corner));
        }
        return result;
    }

    #endregion

    #region Lattice

    private void BuildLattice()
    {
        instancing = SystemInfo.supportsInstancing;

        // Prototype = the player's cell without its front wall (the open side)
        var parts = new List<Part>();
        var instancedCopies = new Dictionary<Material, Material>();
        foreach (MeshRenderer cellRenderer in cellRoot.GetComponentsInChildren<MeshRenderer>())
        {
            if (frontWallRenderers.Contains(cellRenderer)) continue;
            var filter = cellRenderer.GetComponent<MeshFilter>();
            if (filter == null || filter.sharedMesh == null) continue;

            Mesh mesh = filter.sharedMesh;
            Matrix4x4 local = cellRoot.worldToLocalMatrix * cellRenderer.transform.localToWorldMatrix;

            Material[] materials = cellRenderer.sharedMaterials;
            for (int submesh = 0; submesh < mesh.subMeshCount; submesh++)
            {
                if (materials.Length == 0) break;
                Material source = materials[Mathf.Min(submesh, materials.Length - 1)];
                if (source == null) continue;

                bool glowing = source == playerCellGlow;
                Material material = null;
                if (!glowing && !instancedCopies.TryGetValue(source, out material))
                {
                    material = CreateRuntimeMaterial(source, "Lattice", true);
                    instancedCopies[source] = material;
                }

                parts.Add(new Part
                {
                    mesh = mesh,
                    submesh = submesh,
                    material = material,
                    local = local,
                    glowing = glowing
                });
            }
        }

        int groupCount = Mathf.Max(1, flickerGroups);
        int unsolvedGroups = Mathf.RoundToInt(groupCount * unsolvedShare);
        for (int g = 0; g < groupCount; g++)
        {
            glowGroups.Add(new GlowGroup
            {
                material = glowingMaterial != null ? CreateRuntimeMaterial(glowingMaterial, "Lattice " + g, true) : null,
                color = g < unsolvedGroups ? unsolvedColor : solvedColor,
                seed = Random.value * 100f
            });
        }

        // Cells glued together like a real grid: walls back to back,
        // the ceiling of a cell touches the floor of the cell above
        float pitchX = halfSize * 2f + wallThickness * 2f;
        float pitchY = ceilingTop - floorBottom;

        columns = Mathf.Max(1, columns);
        rows = Mathf.Max(1, rows);
        playerColumn = Mathf.Clamp(playerColumn, 0, columns - 1);
        playerRow = Mathf.Clamp(playerRow, 0, rows - 1);
        gridSizeLocal = new Vector2(columns * pitchX, rows * pitchY);
        gridCenterLocal = new Vector3(
            ((columns - 1) * 0.5f - playerColumn) * pitchX,
            ((rows - 1) * 0.5f - playerRow) * pitchY + height * 0.5f,
            -halfSize - wallThickness);

        // The lattice never moves: world matrices are computed once
        cellRoot.localScale = Vector3.one * cellScale;
        Matrix4x4 rootMatrix = cellRoot.localToWorldMatrix;

        var lists = new Dictionary<(int part, int group), List<Matrix4x4>>();
        var random = new System.Random(4271);
        cellCount = 1;
        for (int row = 0; row < rows; row++)
        {
            for (int column = 0; column < columns; column++)
            {
                if (row == playerRow && column == playerColumn) continue; // the player's cell is real
                cellCount++;

                int group = random.Next(groupCount);
                var offset = new Vector3((column - playerColumn) * pitchX, (row - playerRow) * pitchY, 0f);
                Matrix4x4 cellMatrix = rootMatrix * Matrix4x4.Translate(offset);

                for (int p = 0; p < parts.Count; p++)
                {
                    Part part = parts[p];
                    if (part.glowing && glowGroups[group].material == null) continue;

                    var key = (p, part.glowing ? group : -1);
                    if (!lists.TryGetValue(key, out List<Matrix4x4> list))
                    {
                        list = new List<Matrix4x4>();
                        lists[key] = list;
                    }
                    list.Add(cellMatrix * part.local);
                }
            }
        }

        foreach (KeyValuePair<(int part, int group), List<Matrix4x4>> entry in lists)
        {
            Part part = parts[entry.Key.part];
            var batch = new Batch
            {
                mesh = part.mesh,
                submesh = part.submesh,
                material = part.glowing ? glowGroups[entry.Key.group].material : part.material
            };
            List<Matrix4x4> matrices = entry.Value;
            for (int start = 0; start < matrices.Count; start += MaxInstancesPerBatch)
            {
                batch.chunks.Add(matrices.GetRange(start, Mathf.Min(MaxInstancesPerBatch, matrices.Count - start)).ToArray());
            }
            batches.Add(batch);
        }
    }

    private Material CreateRuntimeMaterial(Material source, string suffix, bool enableInstancing)
    {
        var material = new Material(source);
        material.name = source.name + " (" + suffix + ")";
        if (enableInstancing) material.enableInstancing = true;
        runtimeMaterials.Add(material);
        return material;
    }

    #endregion

    #region Glow

    private void UpdateGlow(float dt)
    {
        float flicker = BackroomsAmbience.EmissionFlicker;

        if (playerCellGlow != null)
        {
            playerCellGlow.SetColor(EmissionColorId, solvedColor * emissionIntensity * flicker);
        }

        if (!LatticeVisible) return;

        // Each group of cells has its own failing tubes
        foreach (GlowGroup group in glowGroups)
        {
            if (group.material == null) continue;

            if (group.burstTimeLeft <= 0f && Random.value < flickerRate * dt)
            {
                group.burstTimeLeft = Random.Range(0.1f, 0.7f);
                group.stutterTimer = 0f;
            }

            float value = 1f;
            if (group.burstTimeLeft > 0f)
            {
                group.burstTimeLeft -= dt;
                group.stutterTimer -= dt;
                if (group.stutterTimer <= 0f)
                {
                    group.stutterTimer = Random.Range(0.03f, 0.12f);
                    group.stutterValue = Random.value < 0.55f ? Random.Range(0.05f, 0.4f) : Random.Range(0.85f, 1.1f);
                }
                value = group.stutterValue;
            }
            value += (Mathf.PerlinNoise(group.seed, Time.time * 7f) - 0.5f) * 0.1f;

            group.material.SetColor(EmissionColorId, group.color * emissionIntensity * Mathf.Max(0f, value) * flicker);
        }
    }

    #endregion

    private void OnDrawGizmosSelected()
    {
        Transform origin = anchor != null ? anchor : transform;
        float size = 8f * cellScale;
        Gizmos.matrix = Matrix4x4.TRS(origin.position, Quaternion.Euler(0f, origin.eulerAngles.y, 0f), Vector3.one);
        for (int row = 0; row < rows; row++)
        {
            for (int column = 0; column < columns; column++)
            {
                bool player = row == playerRow && column == playerColumn;
                Gizmos.color = player ? Color.cyan : new Color(0f, 1f, 0.8f, 0.25f);
                var center = new Vector3((column - playerColumn) * size, (row - playerRow) * size + size * 0.5f, 0f);
                Gizmos.DrawWireCube(center, Vector3.one * size);
            }
        }
        Gizmos.matrix = Matrix4x4.identity;
    }
}
