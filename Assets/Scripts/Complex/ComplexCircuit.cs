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
            Lit = new bool[count + 3];
            for (int i = 0; i < count; i++) Angles[i] = plan.Mirrors[i].Angle;
            foreach (var deck in plan.Decks)
            {
                var edges = walls[deck.Floor];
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

        public void Refresh()
        {
            Array.Clear(Lit, 0, Lit.Length);
            Array.Clear(Open, 0, Open.Length);
            Paths.Clear();
            var trunk = new List<Vector3>();
            foreach (var deck in plan.Decks)
            {
                int floor = deck.Floor;
                var fork = new Vector2(deck.Split * Cell, 0);
                trunk.Add(Point(new Vector2(deck.Start * Cell, 0), floor));
                trunk.Add(Point(fork, floor));
                var edges = new List<Edge>(walls[floor]);
                foreach (int i in deck.Mirrors)
                {
                    double a = Angles[i] * Math.PI / 180;
                    var axis = new Vector2((float)Math.Cos(a), (float)Math.Sin(a));
                    edges.Add(new Edge(plan.Mirrors[i].Tile * Cell, axis * 1.05f, i));
                }
                // Evaluate the lateral path before transmitting past its shutter.
                var gate = fork + Vector2.UnitX * Cell;
                edges.Add(new Edge(gate, Vector2.UnitY * 3));
                var side = new List<Vector3> { Point(fork, floor) };
                Trace(side, floor, fork, Vector2.UnitY * deck.Side, edges);
                Paths.Add(side.ToArray());
                Open[floor] = Lit[count + floor];
                for (int i = 0; i < deck.Route.Count - 2; i++) Open[floor] &= Lit[deck.Mirrors[i]];
                if (!Open[floor])
                {
                    trunk.Add(Point(gate, floor));
                    break;
                }
                if (floor == 0) trunk.Add(Point(new Vector2(deck.End * Cell, 0), floor));
                else
                {
                    edges.RemoveAt(edges.Count - 1);
                    Trace(trunk, floor, fork, Vector2.UnitX, edges);
                }
            }
            Paths.Insert(0, trunk.ToArray());
            Solved = Array.TrueForAll(Lit, on => on);
        }
    }
}
