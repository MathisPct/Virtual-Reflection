using System.Collections.Generic;
using UnityEngine;
using UnityEngine.SceneManagement;
using static VirtualReflection.ComplexPlan;
using Point = System.Numerics.Vector2;

namespace VirtualReflection
{
    // One scene owns the runtime geometry. Restarting it also releases all
    // anchors, lights and sensor state, including the previous seed's gates.
    public sealed class ComplexLevel : MonoBehaviour
    {
        [SerializeField] private Material wall, metal, copper, glass, glow;
        [SerializeField] private GameObject ambience, cameraModel, reticlePrefab;
        [SerializeField, Range(0, 999999)] private int initialSeed;
        private static int pendingSeed;
        private ComplexPlan plan;
        private ComplexCircuit circuit;
        private Material cyan, red, beam, amber;
        private Camera eye;
        private TeleportTransitEffect transit;
        private Vector3 departure;
        private float travel, duration, initialPitch, initialYaw;
        private Transform[] panels;
        private Renderer[][] indicators;
        private readonly Transform[] doors = new Transform[3];
        private readonly List<LineRenderer> paths = new List<LineRenderer>();
        private readonly List<(Vector3 eye, Quaternion rotation, Transform rig)> views =
            new List<(Vector3, Quaternion, Transform)>();
        private readonly Stack<int> history = new Stack<int>();
        private GameObject reticle;
        private int current, selected = -1;
        private bool paused;
        private Vector3 previousMouse;
        private float pitch, yaw;
        private string seedText;

        public float Progress { get; private set; }

        private Material LightMaterial(Color color, float power)
        {
            var mat = new Material(glow);
            mat.SetColor("_BaseColor", color);
            mat.SetColor("_EmissionColor", color * power);
            mat.EnableKeyword("_EMISSION");
            return mat;
        }

        private void Awake()
        {
            int seed = pendingSeed == 0 ? initialSeed : pendingSeed;
            pendingSeed = 0;
            if (seed == 0) seed = Random.Range(1, 1000000);
            plan = new ComplexPlan(seed);
            circuit = new ComplexCircuit(plan);
            seedText = seed.ToString();
            panels = new Transform[plan.Mirrors.Count];
            indicators = new Renderer[circuit.Lit.Length][];
            eye = GetComponent<Camera>();
            transit = GetComponent<TeleportTransitEffect>();
            eye.fieldOfView = 63;
            eye.nearClipPlane = .045f;
            cyan = LightMaterial(new Color(.1f, 1, .9f), 2.5f);
            amber = LightMaterial(new Color(1, .35f, .05f), 1.8f);
            red = LightMaterial(new Color(1, .04f, .01f), 2);
            beam = LightMaterial(new Color(1, .065f, .015f), 5);
            Instantiate(ambience);
            reticle = Instantiate(reticlePrefab);
            foreach (var collider in reticle.GetComponentsInChildren<Collider>()) collider.enabled = false;
            reticle.SetActive(false);
            foreach (var deck in plan.Decks) BuildDeck(deck);
            Refresh();
            SetView(0, true);
        }

        private void OnDestroy()
        {
            foreach (var material in new[] { cyan, red, beam, amber }) Destroy(material);
        }

        private static Vector3 World(Point p, float y) => new Vector3(p.X, y, p.Y);

        private Transform Part(Vector3 p, Vector3 size, Material mat, float angle = 0,
            PrimitiveType shape = PrimitiveType.Cube)
        {
            var o = GameObject.CreatePrimitive(shape);
            o.transform.SetPositionAndRotation(p, Quaternion.Euler(0, -angle, 0));
            o.transform.localScale = size;
            o.GetComponent<Renderer>().sharedMaterial = mat;
            return o.transform;
        }

        private void Lamp(Vector3 position, bool warm)
        {
            var lamp = new GameObject("Néon").AddComponent<Light>();
            lamp.transform.position = position;
            lamp.type = LightType.Point;
            lamp.range = 8;
            lamp.intensity = 4;
            lamp.color = warm ? new Color(1, .44f, .18f) : new Color(.62f, .96f, 1);
        }

        private void BuildDeck(Deck deck)
        {
            int f = deck.Floor;
            float y = f * Rise;
            Vector3 Axis(int x) => new Vector3(x * Cell, y + BeamHeight, 0);
            foreach (var tile in deck.Tiles)
            {
                var p = World(tile.Key * Cell, y);
                int lift = f == 0 ? deck.End : deck.Start;
                bool shaft = tile.Key.Y == 0 && (tile.Key.X == lift || tile.Key.X == lift - 1);
                bool alongX = deck.Tiles.ContainsKey(tile.Key + Point.UnitX)
                    && deck.Tiles.ContainsKey(tile.Key - Point.UnitX);
                if (f == 1 && shaft)
                {
                    for (int s = -1; s <= 1; s += 2)
                    {
                        Part(p + new Vector3(0, -.12f, s * 2.15f), new Vector3(6, .24f, 1.7f), metal);
                        Part(p + new Vector3(0, -.32f, s * 1.33f), new Vector3(6, .28f, .22f), metal);
                        Part(p + new Vector3(0, -.33f, s * 1.2f), new Vector3(5.5f, .045f, .05f), cyan);
                        Part(p + new Vector3(0, 1, s * 1.36f), new Vector3(6, .09f, .09f), copper);
                        for (int i = -1; i <= 1; i++)
                            Part(p + new Vector3(i*2.9f, .48f, s*1.36f), new Vector3(.09f,1,.09f), copper);
                    }
                }
                else
                {
                    Part(p - Vector3.up * (tile.Value ? .12f : 1.87f), new Vector3(6, .24f, 6), metal);
                    if (!tile.Value) Bridge(p, alongX);
                }
                if (f != 0 || !shaft)
                {
                    Part(p + Vector3.up * 6.12f, new Vector3(6, .24f, 6), metal);
                    for (int s = -1; s <= 1; s += 2)
                    {
                        Part(p + new Vector3(1.9f*s, 5.77f, 0), new Vector3(.36f,.4f,6), metal);
                        Part(p + new Vector3(1.9f*s, 5.55f, 0), new Vector3(.09f,.06f,3.8f), cyan);
                    }
                }
                Lamp(p + Vector3.up * 4.65f, tile.Value);
            }
            foreach (var edge in deck.Perimeter())
            {
                var center = World(edge.center, y + 2);
                var dir = World(edge.normal, 0);
                var across = Vector3.Cross(dir, Vector3.up);
                float angle = dir.x == 0 ? 0 : 90;
                for (int s = -1; s <= 1; s += 2)
                {
                    Part(center + across * (1.5f*s) + dir*.12f, new Vector3(3,8,.24f), wall, angle);
                    var post = center + across * (2.76f*s) - dir*.2f;
                    Part(post, new Vector3(.42f,8,.42f), metal);
                    Part(post - dir*.225f, new Vector3(.055f,4.6f,.06f), amber);
                }
                Part(center + Vector3.up*2.9f - dir*.12f, new Vector3(5.6f,.18f,.18f), copper, angle);
            }

            var start = Axis(deck.Start);
            var fork = Axis(deck.Split);
            int side = deck.Side;
            if (f == 0)
            {
                Pedestal(start);
                Part(start, new Vector3(1.35f,1.4f,1.3f), metal);
                Part(start + Vector3.right*.69f, new Vector3(.08f,.38f,.38f), beam);
                View(start + new Vector3(-1.95f,1.52f,-side*1.95f), fork, y + 6);
            }
            else View(start + new Vector3(-3.6f, 1.65f, .8f), start, y + 6);
            Pedestal(fork);
            Part(fork, new Vector3(2.05f,1.85f,.055f), glass, side*45);
            for (int s = -1; s <= 1; s += 2)
            {
                Part(fork + Vector3.up*(s*.92f), new Vector3(2.2f,.12f,.16f), cyan, side*45);
                Part(fork + new Vector3(.76f*s,0,.76f*s*side), new Vector3(.12f,1.94f,.16f), copper, side*45);
            }
            // Both ends of the sight line through an open shutter must be below its lintel.
            View(fork + new Vector3(-1.8f, 1.65f, -side*1.35f), fork + new Vector3(0, -.15f, side*2), y + 6);
            Door(f, Axis(deck.Split+1));
            foreach (int i in deck.Mirrors) Mirror(i, y);
            Receiver(deck.Route, y, panels.Length+f);
            var end = Axis(deck.End);
            if (f == 0)
            {
                Pedestal(end);
                for (int s = -1; s <= 1; s += 2)
                    Part(end + new Vector3(0, Rise*.5f, s*.6f), new Vector3(.14f,Rise+1,.14f), copper);
                foreach (var p in new[] { end, end + Vector3.up*Rise })
                {
                    Part(p, Vector3.one, glass);
                    Part(p, Vector3.one*.32f, cyan, 0, PrimitiveType.Sphere);
                }
                Lamp(end + new Vector3(-1.6f,4.9f,2.2f), true);
                Part(end + new Vector3(-8, 5.85f, -1.2f), new Vector3(.23f, .16f, 1.04f), metal);
                View(end + new Vector3(-8, 1.6f, -.8f), end + Vector3.up*3.7f, y + 7.65f);
            }
            else
            {
                Receiver(deck.Finish, y, panels.Length+2);
                Door(2, end + Vector3.right*2.35f);
            }
        }

        private void Bridge(Vector3 p, bool alongX)
        {
            int a = alongX ? 0 : 90;
            Part(p - Vector3.up*.12f, new Vector3(6,.24f,2.7f), metal, a);
            for (int s = -1; s <= 1; s += 2)
            {
                var edge = p + (alongX ? Vector3.forward : Vector3.right)*(1.35f*s);
                Part(edge + Vector3.up, new Vector3(6,.09f,.09f), copper, a);
                Part(edge + Vector3.up*.15f, new Vector3(6,.035f,.055f), cyan, a);
                for (int i = -1; i <= 1; i++)
                    Part(edge + Vector3.up*.48f + (alongX ? Vector3.right : Vector3.forward)*(2.9f*i),
                        new Vector3(.09f,1,.09f), copper);
            }
        }

        private void Pedestal(Vector3 p)
        {
            Part(p - Vector3.up*1.57f, new Vector3(1.85f,.23f,1.85f), metal, 0, PrimitiveType.Cylinder);
            Part(p - Vector3.up*1.11f, new Vector3(.27f,.5f,.27f), copper, 0, PrimitiveType.Cylinder);
        }

        private void Door(int i, Vector3 p)
        {
            for (int s = -1; s <= 1; s += 2)
            {
                Part(p + new Vector3(0,.3f,s*2.45f), new Vector3(.65f,4.2f,1.1f), metal);
                Part(p + new Vector3(-.35f,.28f,s*1.98f), new Vector3(.05f,3.95f,.09f), cyan);
            }
            Part(p + Vector3.up*3.2f, new Vector3(.78f,2,6), metal);
            doors[i] = Part(p + Vector3.up*.2f, new Vector3(.2f,4,3.85f), wall);
        }

        private void Mirror(int i, float y)
        {
            var panel = plan.Mirrors[i];
            var p = World(panel.Tile*Cell, y + BeamHeight);
            Pedestal(p);
            var pivot = new GameObject("Miroir " + (i+1)).transform;
            pivot.position = p;
            panels[i] = pivot;
            Part(p, new Vector3(2.1f,1.58f,.075f), wall).SetParent(pivot);
            indicators[i] = new Renderer[2];
            for (int s = -1; s <= 1; s += 2)
            {
                var strip = Part(p + Vector3.up*(s*.83f), new Vector3(2.22f,.105f,.17f), red);
                indicators[i][s < 0 ? 0 : 1] = strip.GetComponent<Renderer>();
                strip.SetParent(pivot);
                Part(p + Vector3.right*(s*1.08f), new Vector3(.09f,1.72f,.17f), copper).SetParent(pivot);
            }
            View(World(panel.Eye, y + panel.EyeHeight), p, y + 6);
        }

        private void Receiver(List<Point> path, float y, int sensor)
        {
            var last = path[path.Count-1];
            var p = World(last*Cell, y + BeamHeight);
            var dir = World(last - path[path.Count-2], 0).normalized;
            Pedestal(p);
            var ring = Part(p + dir*.1f, new Vector3(1.64f,.1f,1.64f), red, 0, PrimitiveType.Cylinder);
            ring.up = dir;
            Part(p + dir*.49f, new Vector3(2,.3f,2), metal, 0, PrimitiveType.Cylinder).up = dir;
            indicators[sensor] = new[] { ring.GetComponent<Renderer>() };
        }

        private void View(Vector3 position, Vector3 target, float ceiling)
        {
            // Use the original security camera mesh, without the legacy VR
            // interaction scripts. Recenter the FBX pivot on its visible body.
            var rig = new GameObject("Security camera").transform;
            var model = Instantiate(cameraModel, rig, false).transform;
            var renderers = model.GetComponentsInChildren<Renderer>();
            var bounds = renderers[0].bounds;
            foreach (var part in renderers) bounds.Encapsulate(part.bounds);
            float scale = 1.22f / bounds.size.y;
            model.localScale *= scale;
            model.localPosition = (model.localPosition - bounds.center) * scale;
            rig.position = position;
            rig.forward = Vector3.ProjectOnPlane(target - position, Vector3.up);
            rig.gameObject.AddComponent<BoxCollider>().size = new Vector3(1.1f, 1.26f, 1.1f);
            float arm = ceiling - position.y - .55f;
            Part(position + Vector3.up * (.55f + arm/2), new Vector3(.13f, arm/2, .13f),
                metal, 0, PrimitiveType.Cylinder).SetParent(rig);
            Part(position + Vector3.up * .51f, new Vector3(.88f, .033f, .88f),
                cyan, 0, PrimitiveType.Cylinder).SetParent(rig);
            views.Add((position, Quaternion.LookRotation(target-position), rig));
        }

        private void Refresh()
        {
            circuit.Refresh();
            int lit = 0;
            for (int i = 0; i < indicators.Length; i++)
            {
                if (i < panels.Length) panels[i].rotation = Quaternion.Euler(0,-circuit.Angles[i],0);
                if (circuit.Lit[i]) lit++;
                foreach (Renderer part in indicators[i]) part.sharedMaterial = circuit.Lit[i] ? cyan : red;
            }
            Progress = (float)lit / indicators.Length;
            while (paths.Count < circuit.Paths.Count)
            {
                var line = new GameObject("Laser").AddComponent<LineRenderer>();
                line.sharedMaterial = beam;
                line.useWorldSpace = true;
                line.startWidth = line.endWidth = .045f;
                line.numCornerVertices = 3;
                paths.Add(line);
            }
            for (int i = 0; i < paths.Count; i++)
            {
                paths[i].enabled = i < circuit.Paths.Count;
                if (!paths[i].enabled) continue;
                var path = circuit.Paths[i];
                paths[i].positionCount = path.Length;
                for (int j = 0; j < path.Length; j++)
                    paths[i].SetPosition(j, new Vector3(path[j].X,path[j].Y,path[j].Z));
            }
        }

        private void SetView(int index, bool instant = false, bool remember = true)
        {
            if (transit.IsActive || (!instant && current == index)) return;
            if (remember && !instant) history.Push(current);
            reticle.SetActive(false);
            departure = eye.transform.position;
            initialPitch = pitch;
            initialYaw = yaw;
            views[current].rig.gameObject.SetActive(true);
            current = index;
            var view = views[current];
            view.rig.gameObject.SetActive(false);
            selected = -1;
            yaw = view.rotation.eulerAngles.y;
            pitch = Mathf.DeltaAngle(0, view.rotation.eulerAngles.x);
            if (instant) eye.transform.SetPositionAndRotation(view.eye, view.rotation);
            else
            {
                duration = Mathf.Clamp(Vector3.Distance(departure, view.eye)/14, .7f, 1.6f);
                travel = 0;
                transit.Begin(departure, duration);
            }
        }

        private void Fly()
        {
            travel = Mathf.Min(1, travel + Time.deltaTime/duration);
            float t = Mathf.SmoothStep(0, 1, travel);
            var target = views[current].eye;
            var p = Vector3.Lerp(departure, target, t);
            p.y += .24f * Vector3.Distance(departure, target) * t * (1-t);
            var rotation = Quaternion.Euler(Mathf.Lerp(initialPitch, pitch, t), Mathf.LerpAngle(initialYaw, yaw, t), 0);
            eye.transform.SetPositionAndRotation(p, rotation);
            transit.Evaluate(travel, Time.deltaTime);
            if (travel >= 1) transit.End();
        }

        private void PointAtScene(Vector3 mouse)
        {
            var guiPoint = new Vector2(mouse.x, Screen.height - mouse.y);
            bool overMenu = new Rect(Screen.width-98, 12, 86, 40).Contains(guiPoint)
                || (circuit.Solved && new Rect(Screen.width-136, Screen.height-60, 124, 42).Contains(guiPoint));
            if (overMenu)
            {
                reticle.SetActive(false);
                return;
            }

            // Only the first object under the cursor is interactive. Walls,
            // catwalks and moving shutters occlude both the reticle and click.
            bool click = Input.GetMouseButtonDown(0);
            if (click) selected = -1;
            if (Physics.Raycast(eye.ScreenPointToRay(mouse), out RaycastHit hit, 60))
            {
                for (int i = 0; i < views.Count; i++)
                {
                    if (i == current || !hit.transform.IsChildOf(views[i].rig)) continue;
                    reticle.transform.SetPositionAndRotation(hit.point, Quaternion.LookRotation(hit.normal));
                    reticle.SetActive(true);
                    if (click) SetView(i);
                    return;
                }
                if (click)
                    for (int i = 0; i < panels.Length; i++)
                        if (hit.transform.IsChildOf(panels[i])) selected = i;
            }
            reticle.SetActive(false);
        }

        private void Update()
        {
            var mouse = Input.mousePosition;
            var delta = mouse - previousMouse;
            previousMouse = mouse;
            if (Input.GetKeyDown(KeyCode.Escape) || Input.GetKeyDown(KeyCode.L)) paused = !paused;
            if (paused) { reticle.SetActive(false); return; }

            for (int i = 0; i < doors.Length; i++)
            {
                bool open = i == 2 ? circuit.Solved : circuit.Open[i];
                float target = Mathf.Min(i, 1)*Rise + 2 + (open ? 4.1f : 0);
                var p = doors[i].position;
                p.y = Mathf.MoveTowards(p.y, target, 4*Time.deltaTime);
                doors[i].position = p;
            }
            if (transit.IsActive) { Fly(); return; }
            PointAtScene(mouse);
            if (transit.IsActive) return;
            if (Input.GetMouseButton(2) || (selected < 0 && Input.GetMouseButton(1)))
            {
                yaw += delta.x*.18f;
                pitch = Mathf.Clamp(pitch - delta.y*.18f, -85, 85);
                eye.transform.rotation = Quaternion.Euler(pitch, yaw, 0);
            }
            if (selected < 0) return;
            float amount = (Input.GetKey(KeyCode.E) ? 1 : 0)
                - (Input.GetKey(KeyCode.Q) || Input.GetKey(KeyCode.A) ? 1 : 0);
            amount *= 25*Time.deltaTime;
            if (Input.GetMouseButton(1)) amount += delta.x*.17f;
            if (Input.GetKey(KeyCode.LeftShift) || Input.GetKey(KeyCode.RightShift)) amount *= .16f;
            if (amount == 0) return;
            circuit.Angles[selected] += amount;
            Refresh();
        }

        private void Restart(int seed)
        {
            pendingSeed = seed;
            SceneManager.LoadScene("Level_4");
        }

        private void OnGUI()
        {
            if (paused)
            {
                GUILayout.BeginArea(new Rect(Screen.width/2-145,Screen.height/2-175,290,350), GUI.skin.box);
                GUILayout.Label("SALLE 04   /   PAUSE");
                if (GUILayout.Button("Reprendre", GUILayout.Height(30))) paused = false;
                GUILayout.Label("Graine de 1 à 999999");
                seedText = GUILayout.TextField(seedText, 6);
                GUI.enabled = int.TryParse(seedText, out int seed) && seed > 0 && seed.ToString() == seedText;
                if (GUILayout.Button("Lancer cette graine", GUILayout.Height(30))) Restart(seed);
                GUI.enabled = true;
                if (GUILayout.Button("Nouvelle graine", GUILayout.Height(30))) Restart(Random.Range(1,1000000));
                if (GUILayout.Button("Recommencer", GUILayout.Height(30))) Restart(plan.Seed);
                if (!transit.IsActive && history.Count > 0 && GUILayout.Button("Caméra précédente", GUILayout.Height(30)))
                {
                    SetView(history.Pop(), remember: false);
                    paused = false;
                }
                if (!transit.IsActive && current != 0 && GUILayout.Button("Retour au départ", GUILayout.Height(30)))
                {
                    SetView(0);
                    paused = false;
                }
                if (GUILayout.Button("Menu principal", GUILayout.Height(30))) SceneManager.LoadScene("Menu");
                GUILayout.EndArea();
                return;
            }

            string goal = circuit.Solved ? "Sortie ouverte" : !circuit.Open[0] ? "Sas 1 · Étage bas"
                : !circuit.Open[1] ? "Sas 2 · Étage haut" : "Récepteur final";
            GUI.Box(new Rect(12,12,320,58), "SALLE 04    /    Graine " + plan.Seed + "    /    " + goal);
            int k = 0;
            foreach (var deck in plan.Decks)
            {
                foreach (int i in deck.Mirrors)
                {
                    if (deck.Floor == 1 && i == panels.Length-1) break;
                    Witness(i, k++, (i+1).ToString());
                }
                Witness(panels.Length+deck.Floor, k++, "S"+(deck.Floor+1));
            }
            Witness(panels.Length-1, k++, panels.Length.ToString());
            Witness(panels.Length+2, k, "Fin");
            if (GUI.Button(new Rect(Screen.width-98,12,86,40), "Pause")) paused = true;
            if (transit.IsActive) return;
            string hint = selected < 0 ? "Observe la salle. Clique sur une caméra pour t’y téléporter."
                : "Miroir " + (selected+1) + "   /   A ou Q, E ou glisser droit   /   Maj pour affiner";
            GUI.Box(new Rect(12, Screen.height-59, Mathf.Min(460, Screen.width-160), 40), hint);
            if (circuit.Solved && GUI.Button(new Rect(Screen.width-136,Screen.height-60,124,42), "Sortir"))
                SceneManager.LoadScene("GameEnded");
        }

        private void Witness(int index, int position, string label)
        {
            GUI.contentColor = circuit.Lit[index] ? Color.cyan : Color.white;
            GUI.Box(new Rect(26 + position*29,37,29,25), label);
            GUI.contentColor = Color.white;
        }
    }
}
