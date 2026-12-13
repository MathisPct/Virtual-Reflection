using System;
using System.Collections.Generic;
using System.Numerics;
using static VirtualReflection.ComplexPlan;

namespace VirtualReflection
{
    // All dynamic reflections occur in a floor's XZ plane. The two fixed
    // couplers on the trunk carry it vertically through the open shaft.
    public sealed class ComplexCircuit
    {
        public readonly float[] Angles;
        public readonly int[] Stops;
        public readonly Workshop[] Machines = new Workshop[2];
        public readonly List<int> Colors = new List<int>();
        public readonly bool[] Lit;
        public readonly bool[] Open = new bool[2];
        public readonly List<Vector3[]> Paths = new List<Vector3[]>();
        public bool Solved { get; private set; }
        private readonly ComplexPlan plan;
        private readonly List<Edge>[] walls = { new List<Edge>(), new List<Edge>() };
        private readonly int count;

        private struct Edge
        {
            public Vector2 Center, Half;
            public int Sensor;
            public Edge(Vector2 center, Vector2 half, int sensor = -1)
            {
                Center = center;
                Half = half;
                Sensor = sensor;
            }
        }

        public ComplexCircuit(ComplexPlan plan)
        {
            this.plan = plan;
            count = plan.Mirrors.Count;
            Angles = new float[count];
            Stops = new int[count];
            for (int i = 0; i < count; i++) Stops[i] = plan.Mirrors[i].Offset;
            Lit = new bool[count + 3];
            for (int i = 0; i < count; i++) Angles[i] = plan.Mirrors[i].Angle;
            foreach (var deck in plan.Decks)
            {
                Machines[deck.Floor] = new Workshop(deck.Station);
                var edges = walls[deck.Floor];
                edges.Add(new Edge(new Vector2(deck.Split*Cell+6, -deck.Side*3), Vector2.UnitX*3));
                foreach (var wall in deck.Perimeter())
                    edges.Add(new Edge(wall.center, Perpendicular(wall.normal) * 3));
                edges.Add(Receiver(deck.Route, count + deck.Floor));
                if (deck.Floor == 1) edges.Add(Receiver(deck.Finish, count + 2));
            }
            Refresh();
        }

        private static Vector2 Perpendicular(Vector2 v) => new Vector2(-v.Y, v.X);
        private static Edge Receiver(List<Vector2> path, int sensor)
        {
            var end = path[path.Count - 1];
            var direction = Vector2.Normalize(end - path[path.Count - 2]);
            return new Edge(end * Cell, Perpendicular(direction) * .82f, sensor);
        }

        private static Vector3 Point(Vector2 p, int floor) => new Vector3(p.X, floor * Rise + BeamHeight, p.Y);

        private void Trace(List<Vector3> points, int floor, Vector2 p, Vector2 dir, List<Edge> edges)
        {
            for (int bounce = 0; bounce <= 25; bounce++)
            {
                float nearest = 50;
                Edge hit = new Edge(Vector2.Zero, Vector2.Zero);
                foreach (Edge edge in edges)
                {
                    var normal = Perpendicular(edge.Half);
                    float divisor = Vector2.Dot(dir, normal);
                    if (Math.Abs(divisor) < 1e-6f) continue;
                    float t = Vector2.Dot(edge.Center - p, normal) / divisor;
                    if (t <= .00005f || t >= nearest) continue;
                    var delta = p + dir * t - edge.Center;
                    if (delta.LengthSquared() > edge.Half.LengthSquared() + .00001f) continue;
                    nearest = t;
                    hit = edge;
                }
                p += dir * nearest;
                points.Add(Point(p, floor));
                if (hit.Sensor < 0) break;
                Lit[hit.Sensor] = true;
                if (hit.Sensor >= count) break;
                dir = Vector2.Reflect(dir, Vector2.Normalize(Perpendicular(hit.Half)));
            }
        }

        public Vector3 Position(int i)
        {
            var m = plan.Mirrors[i];
            var p = Point(m.Tile*Cell + m.Slide*(Stops[i]*1.65f), m.Floor);
            if (m.Lift) p.Y -= 2*(1-Machines[m.Floor].Height);
            return p;
        }

        public bool Tick(float dt) => Machines[0].Tick(dt) | Machines[1].Tick(dt);

        private void Beam(int color, params Vector3[] points)
        {
            Colors.Add(color);
            Paths.Add(points);
        }

        public void Refresh()
        {
            Array.Clear(Lit, 0, Lit.Length);
            Array.Clear(Open, 0, Open.Length);
            Paths.Clear();
            Colors.Clear();
            foreach (var deck in plan.Decks)
            {
                int f = deck.Floor;
                var w = Machines[f];
                bool power = f == 0 || Open[f-1];
                w.Resolve(power);
                if (!power) continue;
                var fork = new Vector2(deck.Split*Cell, 0);
                var join = fork + Vector2.UnitX*2.35f;
                var rail = fork - Vector2.UnitY*(deck.Side*Workshop.Distance(w.Slot));
                var hit = rail + Vector2.UnitX*(w.Bank*(w.Index >= 0 ? 6 : 9));
                Beam(7, Point(new Vector2(deck.Start*Cell,0), f), Point(fork,f));
                Beam(w.Bypass, Point(fork,f), Point(join,f));
                Beam(w.Channel, Point(fork,f), Point(rail,f), Point(hit,f));
                if (w.Index == w.Spec.Contacts.Length-1)
                {
                    var top = Point(hit,f)+Vector3.UnitY*2.9f;
                    var corner = Point(join,f)+Vector3.UnitY*2.9f;
                    Beam(w.Channel, Point(hit,f), top, new Vector3(corner.X,top.Y,top.Z), corner, Point(join,f));
                }

                var edges = new List<Edge>(walls[f]);
                foreach (int i in deck.Mirrors)
                {
                    if (plan.Mirrors[i].Lift && w.Height < 1) continue;
                    double a = Angles[i] * Math.PI / 180;
                    var axis = new Vector2((float)Math.Cos(a), (float)Math.Sin(a));
                    var p = Position(i);
                    edges.Add(new Edge(new Vector2(p.X,p.Z),axis*1.05f,i));
                }
                var gate = fork + Vector2.UnitX * Cell;
                edges.Add(new Edge(gate, Vector2.UnitY * 3));
                var side = new List<Vector3> { Point(fork,f) };
                Trace(side, f, fork, Vector2.UnitY*deck.Side, edges);
                int lateral = Workshop.Primary(w.Phase+1);
                Beam(lateral, side.ToArray());
                bool complete = Lit[count+f];
                for (int i = 0; i < deck.Route.Count-2; i++) complete &= Lit[deck.Mirrors[i]];
                if (lateral != w.Expose(complete,lateral)) Lit[count+f] = false;
                if (f == 1) Lit[count+2] = false;
                Open[f] = w.Powered && complete && Lit[count+f];
                if (!Open[f]) Beam(w.Output, Point(join,f), Point(gate,f));
                else if (f == 0)
                {
                    var bottom = Point(new Vector2(deck.End*Cell,0),f);
                    Beam(w.Output, Point(join,f), bottom, bottom+Vector3.UnitY*Rise);
                }
                else
                {
                    edges.RemoveAt(edges.Count-1);
                    var tail = new List<Vector3> { Point(join,f) };
                    Trace(tail, f, join, Vector2.UnitX, edges);
                    Beam(w.Output, tail.ToArray());
                }
            }
            Solved = Open[1] && Array.TrueForAll(Lit, on => on);
        }
    }
}
