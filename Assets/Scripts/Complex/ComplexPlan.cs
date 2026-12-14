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
        public Partition[] partitions;
        public Eye[] cameras;
        public Panel[] mirrors;

        [Serializable]
        public sealed class Partition
        {
            public float x, z, width;
        }

        [Serializable]
        public sealed class Eye
        {
            public float x, y, z, tx, ty, tz, portraitTx;
        }

        [Serializable]
        public sealed class Panel
        {
            public string id, requires;
            public float x, z, angle;
            public int rail, stop;
            public Vector2 Axis => rail == 1 ? Vector2.UnitX : rail == 2 ? Vector2.UnitY : Vector2.Zero;
        }

        private char Tile(int col, int row) =>
            row < 0 || row >= map.Length || col < 0 || col >= map[row].Length ? ' ' : map[row][col];

        public IEnumerable<(Vector2 center, float bottom, float top)> Tiles()
        {
            for (int j = 0; j < map.Length; j++)
                for (int i = 0; i < map[j].Length; i++)
                {
                    char tile = Tile(i,j);
                    if (tile != ' ') yield return (new Vector2(i*Cell+3,(j-3)*Cell),tile == '-' ? -3.7f : 0,
                        tile == 'H' ? 8.4f : 4.2f);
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
