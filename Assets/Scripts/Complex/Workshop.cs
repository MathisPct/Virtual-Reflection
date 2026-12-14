using System;
using System.Collections.Generic;
using System.Numerics;

namespace VirtualReflection
{
    // Intersection with the horizontal plane of the laser.
    internal static class Workshop
    {
        internal struct Edge
        {
            public readonly Vector2 Center, Half;
            public readonly int Sensor;
            public Edge(Vector2 center, Vector2 half, int sensor = -1)
            {
                Center = center;
                Half = half;
                Sensor = sensor;
            }
        }

        public static Vector2 Perpendicular(Vector2 v) => new Vector2(-v.Y, v.X);

        public static void Box(List<Edge> edges, Vector2 center, float radius, int sensor = -1)
        {
            foreach (var dir in new[] { Vector2.UnitX, Vector2.UnitY, -Vector2.UnitX, -Vector2.UnitY })
                edges.Add(new Edge(center + dir*radius, Perpendicular(dir)*radius, sensor));
        }

        public static Edge Cast(ref Vector2 p, Vector2 dir, List<Edge> edges)
        {
            float nearest = 60;
            var hit = new Edge(Vector2.Zero, Vector2.Zero);
            foreach (var edge in edges)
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
            return hit;
        }
    }
}
