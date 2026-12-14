using System;
using System.Collections.Generic;
using System.Numerics;

namespace VirtualReflection
{
    // Resources/Level4.json is also imported by the Three.js build.
    [Serializable]
    public sealed class ComplexPlan
    {
        public const int Cell = 6;
        public const float BeamHeight = 1.8f;
        public string[] map;
        public Lintel lintel;
        public Partition[] partitions;
        public Baffle[] baffles;
        public Contact relay;
        public float cyanHeight;
        public Eye[] cameras;
        public Panel[] mirrors;

        [Serializable]
        public sealed class Lintel
        {
            public float x, z, depth, width, bottom;
        }

        [Serializable]
        public sealed class Partition
        {
            public float x, z, width;
        }

        [Serializable]
        public sealed class Contact
        {
            public float x, z;
        }

        [Serializable]
        public sealed class Baffle
        {
            public float x, z, width, depth, height, bottom;
        }

        [Serializable]
        public sealed class Eye
        {
            public float x, y, z, tx, ty, tz, portraitTx, portraitTz;
        }

        [Serializable]
        public sealed class Panel
        {
            public string id;
            public float x, z, angle;
            public int rail, stop;
            public Vector2 Axis => rail == 1 ? Vector2.UnitX : rail == 2 ? Vector2.UnitY : Vector2.Zero;
        }

        private char Tile(int col, int row) =>
            row < 0 || row >= map.Length || col < 0 || col >= map[row].Length ? ' ' : map[row][col];

        private static float Ceiling(char tile) => tile == 'H' ? 8.4f : 4.2f;

        // Fit a single arc at takeoff, including the low end of a flight
        // between two different ceiling heights. Mirrored in web/src/game.js.
        public float? FlightRise(Eye from, Eye to)
        {
            var start = new Vector3(from.x,from.y,from.z);
            var end = new Vector3(to.x,to.y,to.z);
            float distance = Vector3.Distance(start,end);
            float rise = .06f * distance;
            int steps = (int)Math.Ceiling(distance / .1f);
            for (int i = 1; i < steps; i++)
            {
                float t = (float)i / steps;
                var p = Vector3.Lerp(start,end,t);
                char tile = Tile((int)Math.Floor(p.X/Cell), (int)Math.Floor(p.Z/Cell+.5f)+3);
                // Pause-menu returns can cross a gap in the level.
                if (tile == ' ') return null;
                bool underGate = Math.Abs(p.X-lintel.x) <= lintel.depth/2+.2f &&
                                 Math.Abs(p.Z-lintel.z) <= lintel.width/2;
                float limit = underGate ? lintel.bottom-.2f : Ceiling(tile)-.5f;
                rise = Math.Min(rise, (limit-p.Y)/(4*t*(1-t)));
            }
            return rise;
        }

        public IEnumerable<(Vector2 center, float bottom, float top)> Tiles()
        {
            for (int j = 0; j < map.Length; j++)
                for (int i = 0; i < map[j].Length; i++)
                {
                    char tile = Tile(i,j);
                    if (tile != ' ') yield return (new Vector2(i*Cell+3,(j-3)*Cell),tile == '-' ? -3.7f : 0,
                        Ceiling(tile));
                }
        }

        public IEnumerable<(Vector2 center, Vector2 normal, float bottom, float top)> Walls()
        {
            var directions = new[] { Vector2.UnitX, Vector2.UnitY, -Vector2.UnitX, -Vector2.UnitY };
            foreach (var t in Tiles())
                foreach (var dir in directions)
                {
                    var center = t.center + dir*3;
                    char neighbor = Tile((int)t.center.X/Cell+(int)dir.X, (int)t.center.Y/Cell+3+(int)dir.Y);
                    if (neighbor == ' ') yield return (center,dir,t.bottom,t.top);
                    else
                    {
                        if (t.top > 5 && neighbor != 'H') yield return (center,dir,4.2f,t.top);
                        if (t.bottom < 0 && neighbor != '-') yield return (center,dir,t.bottom,0);
                    }
                }
        }
    }
}
