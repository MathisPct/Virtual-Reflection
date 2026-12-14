using System.Collections.Generic;
using UnityEngine;
using UnityEngine.SceneManagement;
using static VirtualReflection.ComplexPlan;
using Point = System.Numerics.Vector2;

namespace VirtualReflection
{
    public sealed class ComplexLevel : MonoBehaviour
    {
        [SerializeField] private Material wall, metal, copper, glass, glow;
        [SerializeField] private GameObject ambience, cameraModel, reticlePrefab;
        [SerializeField] private WorkshopPart contactPrefab, mirrorPrefab, trackPrefab, combinerPrefab;
        private static readonly int[] RGB = { 0x303443,0xff3527,0x35ff66,0xffdc27,0x447aff,0xff46dd,0x23edff,0xfffaff };
        private readonly Material[] colors = new Material[8];
        private WorkshopPart latch, relay, receiver, transformer;
        private Renderer secondSource;
        private Renderer[] gateCable, relayCable;
        private readonly Renderer[] ports = new Renderer[2];
        private Transform shutter, exit, window;
        private ComplexPlan plan;
        private ComplexCircuit circuit;
        private Material cyan, red, amber;
        private Camera eye;
        private TeleportTransitEffect transit;
        private Vector3 departure;
        private float travel, duration, initialPitch, initialYaw, flightRise;
        private WorkshopPart[] panels;
        private bool AtExit => views[current].eye.x < 18 && views[current].eye.z > -3;
        private readonly List<LineRenderer> paths = new List<LineRenderer>();
        private readonly List<(Vector3 eye, Quaternion rotation, Transform rig)> views =
            new List<(Vector3, Quaternion, Transform)>();
        private readonly Stack<int> history = new Stack<int>();
        private GameObject reticle;
        private int current, selected = -1;
        private bool paused, guide;
        private Vector3 previousMouse;
        private float pitch, yaw;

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
            plan = JsonUtility.FromJson<ComplexPlan>(Resources.Load<TextAsset>("Level4").text);
            circuit = new ComplexCircuit(plan);
            panels = new WorkshopPart[plan.mirrors.Length];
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
            BuildFacility();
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

        private void BuildFacility()
        {
            foreach (var tile in plan.Tiles())
            {
                var p = World(tile.center,0);
                Part(p+Vector3.up*(tile.bottom-.13f),new Vector3(6,.26f,6),metal);
                Part(p+Vector3.up*(tile.top+.13f),new Vector3(6,.26f,6),metal);
                if (tile.bottom < 0) Bridge(p, p.z == 12 ? 4.82f : 2.65f);
                Lamp(p+Vector3.up*(tile.top-1.1f),false);
            }
            foreach (var edge in plan.Walls())
            {
                if (edge.center == Point.Zero) continue;
                float h = edge.top-edge.bottom;
                var dir = World(edge.normal,0);
                int a = dir.x == 0 ? 0 : 90;
                var across = Vector3.Cross(dir,Vector3.up);
                for (int i = -1; i <= 1; i++)
                {
                    var p = World(edge.center,0)+across*(2*i);
                    Part(p+dir*.12f+Vector3.up*(edge.bottom+h/2),new Vector3(2,h,.24f),wall,a);
                    foreach (float y in new[] {edge.bottom+.28f,edge.top-.34f})
                    {
                        Part(p-dir*.2f+Vector3.up*y,new Vector3(1.99f,.57f,.44f),metal,a);
                        if (i == 0 && y > edge.top-1 && edge.top > 0)
                            Part(p-dir*.43f+Vector3.up*y,new Vector3(1.64f,.045f,.045f),cyan,a);
                        Part(p-dir*.42f+Vector3.up*(y+.17f),new Vector3(1.93f,.08f,.08f),copper,a);
                    }
                }
            }

            // Low steel screens separate the two lanes without blocking the cameras.
            foreach (var b in plan.baffles)
            {
                Part(new Vector3(b.x,(b.height+b.bottom)/2,b.z),new Vector3(b.width,b.height-b.bottom,b.depth),metal);
                Part(new Vector3(b.x,b.height+.03f,b.z),new Vector3(b.width+.04f,.06f,b.depth+.04f),metal);
                Part(new Vector3(b.x,.14f,b.z),new Vector3(b.width+.08f,.28f,b.depth+.08f),wall);
                if (b.bottom > 0)
                {
                    var posts = b.width > b.depth ? new[] { b.x-b.width/4, b.x+b.width/4 } : new[] { b.x };
                    foreach (var x in posts) Part(new Vector3(x,b.bottom/2,b.z),new Vector3(.38f,b.bottom,.4f),metal);
                }
            }
            // Red bridge, glass return duct and entrance portal.
            foreach (var partition in plan.partitions)
                Part(new Vector3(partition.x,.25f,partition.z),new Vector3(partition.width,7.9f,.22f),wall);
            Part(new Vector3(8,2.1f,3),new Vector3(.18f,4.2f,.6f),copper);
            for (int s = -1; s <= 1; s+=2)
            {
                Part(new Vector3(18,2.1f,2.52f*s),new Vector3(.38f,4.2f,1),wall);
                Part(new Vector3(18,2.1f,2.04f*s),new Vector3(.56f,4.2f,.26f),copper);
                Part(new Vector3(0,2.1f,2.42f*s),new Vector3(.72f,4.2f,1.18f),metal);
                Part(new Vector3(.4f,1.97f,1.86f*s),new Vector3(.07f,3.8f,.08f),cyan);
                Part(new Vector3(24,2.1f,-6+2.75f*s),new Vector3(.5f,4.2f,.4f),copper);
            }
            window = new GameObject("Return duct").transform;
            Part(new Vector3(18,.63f,0),new Vector3(.55f,1.26f,4),metal).SetParent(window);
            Part(new Vector3(18,3.28f,0),new Vector3(.55f,1.84f,4),metal).SetParent(window);
            Part(new Vector3(18,1.8f,0),new Vector3(.2f,1.1f,4),glass).SetParent(window);
            var lintel = plan.lintel;
            Part(new Vector3(lintel.x,(4.2f+lintel.bottom)/2,lintel.z),
                new Vector3(lintel.depth,4.2f-lintel.bottom,lintel.width),metal);
            Part(new Vector3(0,3.93f,0),new Vector3(.78f,.54f,4),metal);
            Part(new Vector3(-3,-.13f,0),new Vector3(6,.26f,6),metal);
            exit = Part(new Vector3(0,1.86f,0),new Vector3(.24f,3.72f,3.78f),wall);
            shutter = Part(new Vector3(24,1.45f,-6),new Vector3(.22f,2.9f,6),metal);
            Part(new Vector3(24,2.76f,-6),new Vector3(.27f,.1f,6),red).SetParent(shutter);
            Lamp(new Vector3(1.5f,3.35f,.2f),true);
            Lamp(new Vector3(15.8f,3,-16.5f),true);
            Lamp(new Vector3(35.4f,3.65f,12.5f),true);
            Lamp(new Vector3(15.8f,3.64f,-6.8f),true);
            Lamp(new Vector3(33,6.1f,-3.6f),true);
            Lamp(new Vector3(39,4.45f,7.5f),true);

            Source(new Vector3(2,BeamHeight,-12),Vector3.right,1);
            secondSource = Source(new Vector3(21,plan.cyanHeight,4.6f),Vector3.forward,6);
            latch = Sensor(new Vector3(15,BeamHeight,-18.5f),Vector3.back,1);
            receiver = Sensor(new Vector3(4.6f,BeamHeight,0),Vector3.left,7);
            var contact = new Vector3(plan.relay.x, BeamHeight, plan.relay.z);
            relay = Sensor(contact, Vector3.left, 1);
            Lamp(contact + new Vector3(1.6f,1.95f,0),true);
            gateCable = Cable(latch.transform.position, shutter.position, 17.24f);
            relayCable = Cable(contact, new Vector3(21,0,4.6f), contact.x-1.72f);
            var join = new Vector3(33,BeamHeight,0);
            transformer = Instantiate(combinerPrefab,join,Quaternion.identity);
            transformer.transform.localScale = Vector3.one*1.35f;
            for (int i = 0; i < ports.Length; i++)
                ports[i] = Part(join+new Vector3(0,.68f,(i-.5f)*1.13f),new Vector3(.78f,.1f,.13f),metal).GetComponent<Renderer>();

            for (int i = 0; i < panels.Length; i++)
            {
                var m = plan.mirrors[i];
                var p = new Vector3(m.x,BeamHeight,m.z);
                if (m.rail != 0) Track(p-Vector3.up*1.67f, World(m.Axis,0),4.9f);
                else Pedestal(p);
                panels[i] = Instantiate(mirrorPrefab,p,Quaternion.identity);
            }
            foreach (var c in plan.cameras)
            {
                float ceiling = 4.2f;
                foreach (var t in plan.Tiles())
                    if (Mathf.Abs(t.center.X-c.x) <= 3 && Mathf.Abs(t.center.Y-c.z) <= 3)
                        ceiling = t.top;
                float tx = Screen.width < Screen.height && c.portraitTx != 0 ? c.portraitTx : c.tx;
                float tz = Screen.width < Screen.height && c.portraitTz != 0 ? c.portraitTz : c.tz;
                View(new Vector3(c.x,c.y,c.z),new Vector3(tx,c.ty,tz),ceiling);
            }
        }

        private Renderer Source(Vector3 p, Vector3 dir, int color)
        {
            Pedestal(new Vector3(p.x,BeamHeight,p.z));
            Part(p, Vector3.one*1.15f,metal);
            var lens = Part(p+dir*.76f,new Vector3(.34f,.23f,.34f),colors[color],0,PrimitiveType.Cylinder);
            lens.up = dir;
            return lens.GetComponent<Renderer>();
        }

        private WorkshopPart Sensor(Vector3 p, Vector3 dir, int color)
        {
            Pedestal(p);
            var sensor = Instantiate(contactPrefab,p,Quaternion.FromToRotation(Vector3.right,dir));
            sensor.Bands(colors[color]);
            return sensor;
        }

        private Renderer[] Cable(Vector3 from, Vector3 to, float x)
        {
            Renderer Segment(float cx, float cz, float width, float depth) =>
                Part(new Vector3(cx,.03f,cz),new Vector3(width+.068f,.025f,depth+.068f),copper).GetComponent<Renderer>();
            return new[] {
                Segment((from.x+x)/2, from.z, Mathf.Abs(from.x-x), 0),
                Segment(x, (from.z+to.z)/2, 0, Mathf.Abs(from.z-to.z)),
                Segment((to.x+x)/2, to.z, Mathf.Abs(to.x-x), 0)
            };
        }

        private void Bridge(Vector3 p, float width)
        {
            Part(p - Vector3.up*.12f, new Vector3(6,.24f,width), metal);
            for (int s = -1; s <= 1; s+=2)
            {
                var edge = p + Vector3.forward*(width/2*s);
                Part(edge + Vector3.up, new Vector3(6,.09f,.09f), copper);
                for (int i = -1; i <= 1; i++)
                    Part(edge + Vector3.up*.48f + Vector3.right*(2.9f*i),new Vector3(.09f,1,.09f),copper);
            }
        }

        private void Pedestal(Vector3 p)
        {
            Part(p - Vector3.up*1.57f, new Vector3(1.85f,.23f,1.85f), metal, 0, PrimitiveType.Cylinder);
            Part(p - Vector3.up*1.11f, new Vector3(.27f,.5f,.27f), copper, 0, PrimitiveType.Cylinder);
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

        private void View(Vector3 position, Vector3 target, float ceiling)
        {
            // Use the original security camera mesh, without the legacy VR
            // interaction scripts. Recenter the FBX pivot on its visible body.
            var rig = new GameObject("Security camera").transform;
            var model = Instantiate(cameraModel, rig, false).transform;
            var renderers = model.GetComponentsInChildren<Renderer>();
            var bounds = renderers[0].bounds;
            foreach (var part in renderers) bounds.Encapsulate(part.bounds);
            float scale = 1.06f / bounds.size.y;
            model.localScale *= scale;
            model.localPosition = (model.localPosition - bounds.center) * scale;
            rig.position = position;
            rig.forward = Vector3.ProjectOnPlane(target - position, Vector3.up);
            rig.gameObject.AddComponent<BoxCollider>().size = new Vector3(.96f, 1.1f, .96f);
            float arm = ceiling - position.y - .43f;
            Part(position + Vector3.up * (.43f + arm/2), new Vector3(.13f, arm/2, .13f),
                metal, 0, PrimitiveType.Cylinder).SetParent(rig);
            Part(position + Vector3.up * .4f, new Vector3(.71f, .025f, .71f),
                cyan, 0, PrimitiveType.Cylinder).SetParent(rig);
            views.Add((position, Quaternion.LookRotation(target-position), rig));
        }

        private void PositionPanel(int i)
        {
            panels[i].transform.SetPositionAndRotation(World(circuit.Position(i),BeamHeight),
                Quaternion.Euler(0,-circuit.Angles[i],0));
        }

        private void Refresh()
        {
            circuit.Refresh();
            int lit = 0;
            for (int i = 0; i < panels.Length; i++)
            {
                if (circuit.Lit[i]) lit++;
                PositionPanel(i);
                panels[i].Light(circuit.Lit[i] ? cyan : colors[0]);
            }
            latch.Light(circuit.Latched ? cyan : red);
            relay.Light(circuit.CyanEnabled ? cyan : red);
            foreach (var segment in gateCable) segment.sharedMaterial = circuit.Latched ? amber : copper;
            foreach (var segment in relayCable) segment.sharedMaterial = circuit.CyanEnabled ? amber : copper;
            secondSource.sharedMaterial = colors[circuit.CyanEnabled ? 6 : 0];
            transformer.Light(colors[circuit.Output]);
            ports[0].sharedMaterial = colors[circuit.Inputs & 1];
            ports[1].sharedMaterial = colors[circuit.Inputs & 6];
            receiver.Light(colors[circuit.Received]);
            Progress = (lit+(circuit.Latched ? 1 : 0)+(circuit.CyanEnabled ? 1 : 0)+(circuit.Solved ? 1 : 0))/(panels.Length+3f);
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
                float height = circuit.Colors[i] == 6 ? plan.cyanHeight : BeamHeight;
                paths[i].positionCount = path.Length;
                for (int j = 0; j < path.Length; j++)
                    paths[i].SetPosition(j, World(path[j],height));
            }
        }

        private void SetView(int index, bool instant = false, bool remember = true)
        {
            if (transit.IsActive || (!instant && current == index)) return;
            if (remember && !instant) history.Push(current);
            var rise = plan.FlightRise(plan.cameras[current], plan.cameras[index]);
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
            if (instant || !rise.HasValue) eye.transform.SetPositionAndRotation(view.eye, view.rotation);
            else
            {
                flightRise = rise.Value;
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
            p.y += 4 * flightRise * t * (1-t);
            var rotation = Quaternion.Euler(Mathf.Lerp(initialPitch, pitch, t), Mathf.LerpAngle(initialYaw, yaw, t), 0);
            eye.transform.SetPositionAndRotation(p, rotation);
            transit.Evaluate(travel, Time.deltaTime);
            if (travel >= 1)
            {
                transit.End();
                Refresh();
            }
        }

        private void PointAtScene(Vector3 mouse)
        {
            var guiPoint = new Vector2(mouse.x, Screen.height - mouse.y);
            bool overMenu = new Rect(Screen.width-98, 12, 86, 40).Contains(guiPoint)
                || (circuit.Solved && AtExit && new Rect(Screen.width-136, Screen.height-60, 124, 42).Contains(guiPoint));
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
                {
                    for (int i = 0; i < panels.Length; i++)
                        if (hit.transform.IsChildOf(panels[i].transform)) selected = i;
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

            var p = shutter.position;
            p.y = Mathf.MoveTowards(p.y,circuit.Latched ? -1.5f : 1.45f,2.36f*Time.deltaTime);
            shutter.position = p;
            window.position = Vector3.MoveTowards(window.position,Vector3.up*(circuit.Solved ? 4.3f : 0),4*Time.deltaTime);
            p = exit.position;
            p.y = Mathf.MoveTowards(p.y,circuit.Solved ? 5.96f : 1.86f,4*Time.deltaTime);
            exit.position = p;
            if (transit.IsActive) { Fly(); return; }
            PointAtScene(mouse);
            if (transit.IsActive) return;
            if (Input.GetMouseButton(2) || (selected < 0 && Input.GetMouseButton(1)))
            {
                yaw += delta.x*.18f;
                pitch = Mathf.Clamp(pitch - delta.y*.18f, -85, 85);
                eye.transform.rotation = Quaternion.Euler(pitch, yaw, 0);
            }
            int step = (Input.GetKeyDown(KeyCode.RightArrow) || Input.GetKeyDown(KeyCode.D) ? 1 : 0)
                - (Input.GetKeyDown(KeyCode.LeftArrow) ? 1 : 0);
            if (selected < 0) return;
            if (step != 0 && plan.mirrors[selected].rail != 0)
            {
                float dot = Vector3.Dot(World(plan.mirrors[selected].Axis,0),eye.transform.right);
                if (dot < -.2f) step *= -1;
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

        private void OnGUI()
        {
            if (paused)
            {
                GUILayout.BeginArea(new Rect(Screen.width/2-145,Screen.height/2-202,290,404), GUI.skin.box);
                if (guide)
                {
                    GUILayout.Label("SALLE 04");
                    GUILayout.Label("Repère les caméras suspendues. Clic gauche pour les rejoindre. Glisse avec le bouton central pour regarder autour de toi.");
                    GUILayout.Label("Règle les miroirs avec A ou Q et E. Les flèches déplacent les miroirs sur rail.");
                    if (GUILayout.Button("Retour", GUILayout.Height(30))) guide = false;
                    GUILayout.EndArea();
                    return;
                }
                GUILayout.Label("SALLE 04   /   PAUSE");
                if (GUILayout.Button("Reprendre", GUILayout.Height(30))) paused = false;
                if (GUILayout.Button("Comment jouer", GUILayout.Height(30))) guide = true;
                if (GUILayout.Button("Recommencer", GUILayout.Height(30))) SceneManager.LoadScene("Level_4");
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

            GUI.Label(new Rect(18,18,110,24), "SALLE 04");
            if (GUI.Button(new Rect(Screen.width-98,12,86,40), "Pause")) paused = true;
            if (transit.IsActive) return;
            if (selected >= 0)
            {
                string hint = "Miroir " + (selected+1);
                if (plan.mirrors[selected].rail != 0) hint += "   /   Rail " + (circuit.Stops[selected]+2);
                GUI.Box(new Rect(12,Screen.height-59,Mathf.Min(210,Screen.width-160),40),hint);
            }
            if (circuit.Solved && AtExit && GUI.Button(new Rect(Screen.width-136,Screen.height-60,124,42), "Sortir"))
                SceneManager.LoadScene("GameEnded");
        }
    }
}
