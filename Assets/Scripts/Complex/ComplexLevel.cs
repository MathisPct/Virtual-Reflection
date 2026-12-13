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
        [SerializeField] private WorkshopPart prismPrefab, contactPrefab, mirrorPrefab, liftPrefab, trackPrefab, combinerPrefab;
        private static int pendingSeed, pendingDifficulty = 1, pendingRun = 1;
        private int difficulty, run;
        private static readonly string[] Modes = { "Libre", "Défi", "Expert" };
        private static readonly string[] Hues = { "éteint", "rouge", "vert", "jaune", "bleu", "magenta", "cyan", "blanc" };
        private static readonly int[] RGB = { 0x303443,0xff3527,0x35ff66,0xffdc27,0x447aff,0xff46dd,0x23edff,0xfffaff };
        private readonly Material[] colors = new Material[8];
        private readonly WorkshopPart[] prisms = new WorkshopPart[2], shuttles = new WorkshopPart[2],
            lifts = new WorkshopPart[2], combiners = new WorkshopPart[2];
        private readonly WorkshopPart[][] contacts = new WorkshopPart[2][];
        private int station = -1;
        private bool onRail;
        private float drag;
        private ComplexPlan plan;
        private ComplexCircuit circuit;
        private Material cyan, red, amber;
        private Camera eye;
        private TeleportTransitEffect transit;
        private Vector3 departure;
        private float travel, duration, initialPitch, initialYaw;
        private WorkshopPart[] panels;
        private Renderer[][] indicators;
        private readonly Renderer[] bands = new Renderer[2];
        private readonly Transform[] doors = new Transform[3];
        private readonly List<LineRenderer> paths = new List<LineRenderer>();
        private readonly List<(Vector3 eye, Quaternion rotation, Transform rig)> views =
            new List<(Vector3, Quaternion, Transform)>();
        private readonly Stack<int> history = new Stack<int>();
        private GameObject reticle;
        private int current, selected = -1;
        private bool paused, guide;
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
            difficulty = pendingDifficulty;
            run = pendingRun;
            pendingDifficulty = pendingRun = 1;
            plan = new ComplexPlan(seed, difficulty);
            circuit = new ComplexCircuit(plan);
            seedText = seed.ToString();
            panels = new WorkshopPart[plan.Mirrors.Count];
            indicators = new Renderer[circuit.Lit.Length][];
            eye = GetComponent<Camera>();
            transit = GetComponent<TeleportTransitEffect>();
            eye.fieldOfView = 63;
            eye.nearClipPlane = .045f;
            cyan = LightMaterial(new Color(.1f, 1, .9f), 2.5f);
            amber = LightMaterial(new Color(1, .35f, .05f), 1.8f);
            red = LightMaterial(new Color(1, .04f, .01f), 2);
            for (int i = 0; i < colors.Length; i++)
            {
                int rgb = RGB[i];
                var color = new Color32((byte)(rgb >> 16), (byte)(rgb >> 8), (byte)rgb, 255);
                colors[i] = LightMaterial(color, i == 0 ? 0 : 2);
            }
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
            foreach (var material in new[] { cyan, red, amber }) Destroy(material);
            foreach (var color in colors) Destroy(color);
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
                    bool pit = tile.Key == plan.Mirrors[deck.Mirrors[0]].Tile;
                    Part(p - Vector3.up * (pit ? 2.27f : tile.Value ? .12f : 1.87f), new Vector3(6, .24f, 6), metal);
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
                Part(start + Vector3.right*.69f, new Vector3(.08f,.38f,.38f), colors[7]);
                View(start + new Vector3(-1.95f,1.52f,-side*1.95f), fork, y + 6);
            }
            else View(start + new Vector3(-3.6f, 1.65f, .8f), start, y + 6);
            Pedestal(fork);
            BuildWorkshop(deck, fork);
            // Both ends of the sight line through an open shutter must be below its lintel.
            View(fork + new Vector3(-1.8f, 1.65f, -side*1.35f), fork + new Vector3(0, -.15f, side*2), y + 6);
            View(fork + new Vector3(-7.35f, 2.75f, -side*9), fork + new Vector3(0, -.3f, -side*11), y + 6);
            View(fork + new Vector3(1.85f, 2.44f, -side*19.7f), fork + new Vector3(0, -.15f, -side*14), y + 6);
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

        private void BuildWorkshop(Deck deck, Vector3 hub)
        {
            int f = deck.Floor, side = deck.Side;
            prisms[f] = Instantiate(prismPrefab, hub, Quaternion.identity);
            prisms[f].Bands(colors[1], colors[2], colors[4]);
            combiners[f] = Instantiate(combinerPrefab, hub + Vector3.right*2.35f, Quaternion.identity);
            shuttles[f] = Instantiate(mirrorPrefab, hub, Quaternion.identity);
            Track(hub + new Vector3(0,-1.67f,-side*12), Vector3.back*side, 13.7f);
            Part(hub + new Vector3(6,1.2f,-side*3), new Vector3(6,6,.22f), wall);
            var layout = deck.Station.Contacts;
            contacts[f] = new WorkshopPart[layout.Length];
            for (int i = 0; i < layout.Length; i++)
            {
                var socket = layout[i];
                var p = hub + new Vector3(socket.Bank*6,0,-side*Workshop.Distance(socket.Slot));
                var target = Instantiate(contactPrefab, p, Quaternion.Euler(0, socket.Bank < 0 ? 180 : 0, 0));
                target.Bands(colors[socket.Color]);
                contacts[f][i] = target;
                Pedestal(p);
                for (int n = 0; n <= i; n++)
                    Part(p + new Vector3(0,1.47f,(n-i*.5f)*.34f), new Vector3(.22f,.46f,.17f), colors[socket.Color]);
            }
            for (int s = -1; s <= 1; s += 2)
                Part(hub + new Vector3(5.58f,1,s*1.62f), new Vector3(.1f,1.45f,.12f), colors[layout[layout.Length-1].Color]);
        }

        private void Track(Vector3 p, Vector3 axis, float length)
        {
            Instantiate(trackPrefab, p, Quaternion.identity).StretchTrack(axis, length);
            for (int i = -1; i <= 1; i++)
            {
                var mark = p + axis*i*(length/2-.85f);
                Part(mark, new Vector3(1.88f,.18f,.35f), metal, axis.x == 0 ? 0 : 90);
                for (int n = 0; n < i+2; n++)
                    Part(mark + Vector3.up*.11f + Vector3.Cross(Vector3.up,axis)*((n-i*.5f-.5f)*.24f),
                        new Vector3(.12f,.05f,.22f), cyan);
            }
        }

        private void Mirror(int i, float y)
        {
            var panel = plan.Mirrors[i];
            var p = World(panel.Tile*Cell, y + BeamHeight);
            if (panel.Lift) lifts[panel.Floor] = Instantiate(liftPrefab, p, Quaternion.identity);
            else if (panel.Slide != Point.Zero) Track(p - Vector3.up*1.67f, World(panel.Slide,0), 5);
            else Part(p - Vector3.up*1.61f, new Vector3(1.85f,.18f,1.85f), metal, 0, PrimitiveType.Cylinder);
            panels[i] = Instantiate(mirrorPrefab, p, Quaternion.identity);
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
            int target = sensor == panels.Length+2 ? plan.Decks[1].Station.Contacts[contacts[1].Length-1].Color
                : plan.Decks[sensor-panels.Length].Station.Target;
            var band = Part(p + Vector3.up*1.33f, new Vector3(1.54f,.18f,1.54f), colors[target]);
            if (sensor < panels.Length+2) bands[sensor-panels.Length] = band.GetComponent<Renderer>();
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
            int lit = 0, total = indicators.Length;
            for (int f = 0; f < 2; f++)
            {
                var machine = circuit.Machines[f];
                var hub = prisms[f].transform.position;
                bands[f].sharedMaterial = colors[machine.Calibrated ? machine.Spec.Target : machine.Spec.Exposure];
                prisms[f].TurnPrism(machine);
                shuttles[f].PlaceShuttle(machine, hub, plan.Decks[f].Side);
                shuttles[f].Light(colors[f == 0 || circuit.Open[0] ? machine.Channel : 0]);
                combiners[f].Light(colors[machine.Output]);
                for (int i = 0; i < contacts[f].Length; i++)
                    contacts[f][i].Light(i < machine.Stage ? cyan : colors[0]);
                lit += machine.Stage;
                total += contacts[f].Length;
            }
            for (int i = 0; i < indicators.Length; i++)
            {
                if (circuit.Lit[i]) lit++;
                var material = circuit.Lit[i] ? cyan : red;
                if (i < panels.Length)
                {
                    var p = circuit.Position(i);
                    var pos = new Vector3(p.X,p.Y,p.Z);
                    panels[i].transform.SetPositionAndRotation(pos, Quaternion.Euler(0,-circuit.Angles[i],0));
                    panels[i].Light(material);
                    if (plan.Mirrors[i].Lift) lifts[plan.Mirrors[i].Floor].transform.position = pos - Vector3.up*1.63f;
                }
                else foreach (Renderer part in indicators[i]) part.sharedMaterial = material;
            }
            Progress = (float)lit / total;
            while (paths.Count < circuit.Paths.Count)
            {
                var line = new GameObject("Laser").AddComponent<LineRenderer>();
                line.useWorldSpace = true;
                line.startWidth = line.endWidth = .045f;
                line.numCornerVertices = 3;
                paths.Add(line);
            }
            for (int i = 0; i < paths.Count; i++)
            {
                paths[i].enabled = i < circuit.Paths.Count;
                if (!paths[i].enabled) continue;
                paths[i].sharedMaterial = colors[circuit.Colors[i]];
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
            station = selected = -1;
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
            if (travel >= 1)
            {
                transit.End();
                // Apply any lift changes that occurred during the material overlay.
                Refresh();
            }
        }

        private void PointAtScene(Vector3 mouse)
        {
            var guiPoint = new Vector2(mouse.x, Screen.height - mouse.y);
            bool overMenu = new Rect(Screen.width-98, 12, 86, 40).Contains(guiPoint)
                || (circuit.Solved && new Rect(Screen.width-310, Screen.height-60, 298, 42).Contains(guiPoint));
            if (overMenu)
            {
                reticle.SetActive(false);
                return;
            }

            // Only the first object under the cursor is interactive. Walls,
            // catwalks and moving shutters occlude both the reticle and click.
            bool click = Input.GetMouseButtonDown(0);
            if (click) station = selected = -1;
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
                {
                    for (int i = 0; i < panels.Length; i++)
                        if (hit.transform.IsChildOf(panels[i].transform)) selected = i;
                    for (int f = 0; f < 2; f++)
                    {
                        bool rail = hit.transform.IsChildOf(shuttles[f].transform);
                        if (!rail && !hit.transform.IsChildOf(prisms[f].transform)) continue;
                        station = f;
                        onRail = rail;
                        drag = 0;
                    }
                }
            }
            reticle.SetActive(false);
        }

        private void Update()
        {
            var mouse = Input.mousePosition;
            var delta = mouse - previousMouse;
            previousMouse = mouse;
            if (Input.GetKeyDown(KeyCode.Escape) || Input.GetKeyDown(KeyCode.L))
            {
                if (guide) guide = false;
                else paused = !paused;
            }
            if (paused) { reticle.SetActive(false); return; }

            if (circuit.Tick(Time.deltaTime)) Refresh();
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
            if (Input.GetMouseButton(2) || (selected < 0 && station < 0 && Input.GetMouseButton(1)))
            {
                yaw += delta.x*.18f;
                pitch = Mathf.Clamp(pitch - delta.y*.18f, -85, 85);
                eye.transform.rotation = Quaternion.Euler(pitch, yaw, 0);
            }
            int step = (Input.GetKeyDown(KeyCode.RightArrow) || Input.GetKeyDown(KeyCode.D) ? 1 : 0)
                - (Input.GetKeyDown(KeyCode.LeftArrow) ? 1 : 0);
            if (station >= 0)
            {
                int turn = (Input.GetKeyDown(KeyCode.E) ? 1 : 0)
                    - (Input.GetKeyDown(KeyCode.Q) || Input.GetKeyDown(KeyCode.A) ? 1 : 0);
                if (Input.GetMouseButton(1)) drag += delta.x;
                else drag = 0;
                if (Mathf.Abs(drag) > 45) { turn = drag > 0 ? 1 : -1; drag = 0; }
                if (turn == 0 && step == 0) return;
                var w = circuit.Machines[station];
                if (onRail)
                {
                    w.Slot = Mathf.Clamp(w.Slot+step,0,2);
                    if (turn != 0) w.Bank *= -1;
                }
                else w.Phase = (w.Phase+turn+3)%3;
                Refresh();
                return;
            }
            if (selected < 0) return;
            if (step != 0 && plan.Mirrors[selected].Slide != Point.Zero)
            {
                circuit.Stops[selected] = Mathf.Clamp(circuit.Stops[selected]+step,-1,1);
                Refresh();
            }
            float amount = (Input.GetKey(KeyCode.E) ? 1 : 0)
                - (Input.GetKey(KeyCode.Q) || Input.GetKey(KeyCode.A) ? 1 : 0);
            amount *= 25*Time.deltaTime;
            if (Input.GetMouseButton(1)) amount += delta.x*.17f;
            if (Input.GetKey(KeyCode.LeftShift) || Input.GetKey(KeyCode.RightShift)) amount *= .16f;
            if (amount == 0) return;
            circuit.Angles[selected] += amount;
            Refresh();
        }

        private void Restart(int seed, int sequence = 1, int mode = -1)
        {
            pendingDifficulty = mode < 0 ? plan.Difficulty : mode;
            pendingRun = sequence;
            pendingSeed = seed;
            SceneManager.LoadScene("Level_4");
        }

        private void OnGUI()
        {
            if (paused)
            {
                GUILayout.BeginArea(new Rect(Screen.width/2-145,Screen.height/2-202,290,404), GUI.skin.box);
                if (guide)
                {
                    GUILayout.Label("SALLE 04   /   ATELIER OPTIQUE");
                    GUILayout.Label("Repère les caméras suspendues. Clic gauche pour les rejoindre. Glisse avec le bouton central pour regarder autour de toi.");
                    GUILayout.Label("Tourne le prisme avec A ou Q et E. Les flèches déplacent le chariot. Pivote-le pour viser les bornes dans l’ordre des barres.");
                    GUILayout.Label("Garde le levage alimenté pendant l’étalonnage des miroirs. Le chrono démarre quand tu quittes une borne. En cas d’échec, réactive le levage.");
                    GUILayout.Label("Fusionne la couleur du rail avec le rayon direct pour verrouiller la plateforme. Maintiens la fusion et éclaire le récepteur latéral.");
                    GUILayout.Label("Rouge + bleu = magenta\nVert + bleu = cyan\nRouge + vert = jaune");
                    if (GUILayout.Button("Retour", GUILayout.Height(30))) guide = false;
                    GUILayout.EndArea();
                    return;
                }
                GUILayout.Label("SALLE 04   /   PAUSE");
                if (GUILayout.Button("Reprendre", GUILayout.Height(30))) paused = false;
                if (GUILayout.Button("Comment jouer", GUILayout.Height(30))) guide = true;
                difficulty = GUILayout.Toolbar(difficulty, Modes, GUILayout.Height(30));
                GUILayout.Label("Graine de 1 à 999999   /   " + new[] { "Sans chrono", "30 s", "15 s" }[difficulty]);
                seedText = GUILayout.TextField(seedText, 6);
                GUI.enabled = int.TryParse(seedText, out int seed) && seed > 0 && seed.ToString() == seedText;
                if (GUILayout.Button("Lancer cette graine", GUILayout.Height(30))) Restart(seed, 1, difficulty);
                GUI.enabled = true;
                if (GUILayout.Button("Nouvelle graine", GUILayout.Height(30))) Restart(Random.Range(1,1000000), 1, difficulty);
                if (GUILayout.Button("Recommencer", GUILayout.Height(30))) Restart(plan.Seed, run);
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

            string goal = circuit.Solved ? "Sortie ouverte" : "Récepteur final";
            int floor = !circuit.Open[0] ? 0 : 1;
            if (!circuit.Open[floor])
            {
                var w = circuit.Machines[floor];
                int n = Mathf.Min(w.Stage, w.Spec.Contacts.Length-1);
                var contact = w.Spec.Contacts[n];
                goal = "Sas " + (floor+1) + "   /   " + (w.Powered ? "Miroirs · " + Hues[w.Spec.Target]
                    : (n+1) + " " + contact.Name + " · " + Hues[contact.Color]);
                if (w.Stage == 1 && !w.Calibrated) goal = "Étalonnage · " + Hues[w.Spec.Exposure];
                if (!w.Holding && w.Remaining > 0) goal += "   /   " + Mathf.CeilToInt(w.Remaining) + " s";
                goal += "   /   Rail " + Hues[w.Channel] + " + direct " + Hues[w.Bypass];
            }
            GUI.Box(new Rect(12,12,460,79), "SALLE 04    /    " + plan.Seed + "   /   " + Modes[plan.Difficulty]
                + "   /   Complexe " + run + "\n" + goal);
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
            string hint = "Repère les caméras. Vise la borne de levage avec le chariot, puis la fusion.";
            var active = circuit.Machines[floor];
            if (active.Stage == 1 && !active.Calibrated) hint = "Garde le levage alimenté. Aligne les miroirs de l’autre aile.";
            else if (active.Powered) hint = "Éclaire le récepteur latéral. Traverse le sas puis regarde vers le haut.";
            if (circuit.Open[1]) hint = circuit.Solved ? "Choisis la suite ou la sortie." : "Dirige le dernier miroir vers le récepteur final.";
            if (station >= 0)
            {
                var w = circuit.Machines[station];
                hint = onRail ? "Chariot " + (w.Bank > 0 ? "B" : "A") + (w.Slot+1) + "   /   Flèches pour déplacer, A ou Q et E pour pivoter"
                    : "Prisme   /   A ou Q et E pour changer la couleur du rail";
            }
            else if (selected >= 0) hint = "Miroir " + (selected+1) + "   /   A ou Q et E, Maj pour affiner"
                + (plan.Mirrors[selected].Slide != Point.Zero ? "   /   Rail " + (circuit.Stops[selected]+2) + " · flèches" : "");
            if (!circuit.Solved || Screen.width > 620)
                GUI.Box(new Rect(12, Screen.height-59, Mathf.Min(545,Screen.width-(circuit.Solved ? 335 : 24)),40),hint);
            if (circuit.Solved && GUI.Button(new Rect(Screen.width-310,Screen.height-60,163,42),"Complexe suivant"))
                Restart(plan.NextSeed, run+1);
            if (circuit.Solved && GUI.Button(new Rect(Screen.width-136,Screen.height-60,124,42), "Sortir"))
                SceneManager.LoadScene("GameEnded");
        }

        private void Witness(int index, int position, string label)
        {
            GUI.contentColor = circuit.Lit[index] ? Color.cyan : Color.white;
            GUI.Box(new Rect(26 + position*29,58,29,25), label);
            GUI.contentColor = Color.white;
        }
    }
}
