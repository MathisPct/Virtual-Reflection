using System;
using System.Collections.Generic;
using System.Numerics;
using static VirtualReflection.Workshop;

namespace VirtualReflection
{
    public sealed class ComplexCircuit
    {
        private const int Lock = -2, Join = -3, Home = -4;
        public readonly float[] Angles;
        public readonly int[] Stops;
        public readonly List<int> Colors = new List<int>();
        public readonly bool[] Lit;
        public readonly List<Vector2[]> Paths = new List<Vector2[]>();
        public bool Latched { get; private set; }
        public bool Solved { get; private set; }
        public bool CyanEnabled { get; private set; }
        public int Inputs { get; private set; }
        public int Output => Inputs == 7 ? 7 : 0;
        public int Received { get; private set; }
        private readonly ComplexPlan plan;
        private readonly List<Edge> walls = new List<Edge>();

        public ComplexCircuit(ComplexPlan plan)
        {
            this.plan = plan;
            Angles = Array.ConvertAll(plan.mirrors, m => m.angle);
            Stops = Array.ConvertAll(plan.mirrors, m => m.stop);
            Lit = new bool[Angles.Length];
            foreach (var wall in plan.Walls())
                if (wall.bottom < ComplexPlan.BeamHeight && wall.top > ComplexPlan.BeamHeight)
                    walls.Add(new Edge(wall.center, Perpendicular(wall.normal)*3));
            foreach (var wall in plan.partitions)
                walls.Add(new Edge(new Vector2(wall.x,wall.z), Vector2.UnitX*(wall.width/2)));
            walls.Add(new Edge(new Vector2(15,-18.5f), Vector2.UnitX*.85f, Lock));
            walls.Add(new Edge(new Vector2(4.6f,0), Vector2.UnitY*.85f, Home));
            Box(walls,new Vector2(15,-19.55f),.62f);
            Box(walls,new Vector2(3.55f,0),.62f);
            Box(walls,new Vector2(2,-12),.55f);
            Box(walls,new Vector2(21,4.6f),.55f);
            Box(walls,new Vector2(33,0),.62f,Join);
            Refresh();
        }

        public Vector2 Position(int i)
        {
            var m = plan.mirrors[i];
            return new Vector2(m.x,m.z) + m.Axis*(Stops[i]*1.6f);
        }

        private void Trace(Vector2 p, Vector2 dir, int color, List<Edge> edges)
        {
            var points = new List<Vector2> { p };
            for (int bounce = 0; bounce < 30; bounce++)
            {
                var hit = Cast(ref p,dir,edges);
                points.Add(p);
                if (hit.Sensor < 0)
                {
                    if (hit.Sensor == Lock && color == 1) Latched = true;
                    if (hit.Sensor == Join) Inputs |= color;
                    if (hit.Sensor == Home) Received |= color;
                    break;
                }
                Lit[hit.Sensor] = true;
                var normal = Vector2.Normalize(Perpendicular(hit.Half));
                if (Math.Abs(Vector2.Dot(dir,normal)) > .99985f) break;
                dir = Vector2.Reflect(dir,normal);
            }
            Paths.Add(points.ToArray());
            Colors.Add(color);
        }

        public bool Raised(int i)
        {
            switch (plan.mirrors[i].requires)
            {
                case "gate": return Latched;
                case "cyan": return CyanEnabled;
                default: return true;
            }
        }

        public string Objective(Vector2 view)
        {
            if (Solved) return view.X < 18 && view.Y > -3 ? "Rejoins la porte ouverte." : "Suis le rayon blanc vers l’entrée.";
            if (!Latched) return view.X < 12 ? "Retrouve le faisceau rouge." : "Éclaire le verrou rouge.";
            bool On(string id) => Lit[Array.FindIndex(plan.mirrors, m => m.id == id)];
            if (!On("bridge")) return "Grille ouverte. Vise le miroir sur rail.";
            if (!On("corner")) return "Fais passer le rouge par la grille.";
            if ((Inputs & 1) == 0) return "Amène le rouge au transformateur.";
            if (!On("crane")) return view.Y > 9 ? "Guide le cyan sur la passerelle." : "Retrouve le faisceau cyan.";
            if ((Inputs & 6) == 0) return "Amène le cyan au transformateur.";
            return "Vérifie les miroirs éteints.";
        }

        public void Refresh()
        {
            // Trace again when a permanent contact deploys new reflectors.
            bool gate = Latched, cyan = CyanEnabled;
            TraceCircuit();
            if (gate != Latched || cyan != CyanEnabled) TraceCircuit();
        }

        private void TraceCircuit()
        {
            Array.Clear(Lit,0,Lit.Length);
            Paths.Clear();
            Colors.Clear();
            Inputs = Received = 0;
            var edges = new List<Edge>(walls);
            for (int i = 0; i < Angles.Length; i++)
            {
                if (!Raised(i)) continue;
                double radians = Angles[i] * Math.PI / 180;
                var axis = new Vector2((float)Math.Cos(radians), (float)Math.Sin(radians));
                edges.Add(new Edge(Position(i),axis*1.05f,i));
            }
            if (!Latched) edges.Add(new Edge(new Vector2(24,-6),Vector2.UnitY*3));
            Trace(new Vector2(3,-12),Vector2.UnitX,1,edges);
            if (Inputs == 1) CyanEnabled = true;
            if (CyanEnabled) Trace(new Vector2(21,5.6f),Vector2.UnitY,6,edges);
            if (Output != 0) Trace(new Vector2(32.2f,0),-Vector2.UnitX,Output,edges);
            Solved = Latched && Output == 7 && Received == 7 && Array.TrueForAll(Lit, on => on);
        }
    }
}
