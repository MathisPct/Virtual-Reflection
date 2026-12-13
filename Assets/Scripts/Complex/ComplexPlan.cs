using System;
using System.Collections.Generic;
using System.Numerics;

namespace VirtualReflection
{
    // Keep the order of the xorshift32 draws in sync with web/src/complex.js.
    // Tile and panel positions are in cells. Camera positions are in metres.
    public sealed class ComplexPlan
    {
        public const int Cell = 6, Rise = 8;
        public const float BeamHeight = 1.8f;
        public readonly int Seed, Difficulty;
        public int NextSeed => (Seed-1+7919)%999999+1;
        public readonly List<Deck> Decks = new List<Deck>();
        public readonly List<Panel> Mirrors = new List<Panel>();
        private uint state;

        public sealed class Panel
        {
            public Vector2 Tile, Eye, Slide;
            public bool Lift;
            public int Offset;
            public float EyeHeight;
            public int Floor, Angle, Solution;
        }

        public sealed class Deck
        {
            public int Floor, Start, Split, End, Side;
            public Workshop.Layout Station;
            public readonly List<Vector2> Route = new List<Vector2>();
            public readonly List<Vector2> Finish = new List<Vector2>();
            public readonly Dictionary<Vector2, bool> Tiles = new Dictionary<Vector2, bool>();
            public readonly List<int> Mirrors = new List<int>();

            public void Corridor(List<Vector2> path)
            {
                Vector2 pos = path[0];
                Tiles[pos] = true;
                foreach (Vector2 to in path)
                {
                    while (pos != to)
                    {
                        pos += Sign(to - pos);
                        if (pos == to || !Tiles.ContainsKey(pos)) Tiles[pos] = pos == to;
                    }
                }
            }

            public IEnumerable<(Vector2 center, Vector2 normal)> Perimeter()
            {
                foreach (Vector2 pos in Tiles.Keys)
                    foreach (Vector2 dir in new[] { Vector2.UnitX, Vector2.UnitY, -Vector2.UnitX, -Vector2.UnitY })
                        if (!Tiles.ContainsKey(pos + dir)) yield return ((pos + dir * .5f) * Cell, dir);
            }
        }

        private int Draw(int n)
        {
            state ^= state << 13;
            state ^= state >> 17;
            state ^= state << 5;
            return (int)(state % (uint)n);
        }

        private int Sign() => Draw(2) == 1 ? 1 : -1;
        private static Vector2 Sign(Vector2 v) => new Vector2(Math.Sign(v.X), Math.Sign(v.Y));

        public ComplexPlan(int seed, int difficulty = 1)
        {
            if (seed < 1 || seed > 999999) throw new ArgumentOutOfRangeException(nameof(seed));
            if (difficulty < 0 || difficulty > 2) throw new ArgumentOutOfRangeException(nameof(difficulty));
            Difficulty = difficulty;
            Seed = seed;
            state = (uint)seed;
            int start = -Draw(3);
            for (int floor = 0; floor < 2; floor++)
            {
                int split = start + 1 + Draw(2), end = split + 3 + Draw(2);
                int side = Sign(), depth = 2 + Draw(2), run = Sign() * (2 + Draw(2));
                int z = side * depth, x = split + run;
                int turn = depth == 3 && Draw(2) == 1 ? -side : side;
                int tail = z + turn * (turn == side ? 1 + Draw(2) : 1);
                var deck = new Deck { Floor = floor, Start = start, Split = split, Side = side, End = end };
                deck.Route.AddRange(new[] { new Vector2(split, 0), new Vector2(split, z),
                    new Vector2(x, z), new Vector2(x, tail) });
                if (Draw(2) == 1)
                {
                    int along = turn == side ? Sign() : Math.Sign(run);
                    deck.Route.Add(new Vector2(x + along * (1 + Draw(2)), tail));
                }
                deck.Finish.Add(new Vector2(split, 0));
                deck.Finish.Add(new Vector2(end, 0));
                if (floor == 1) deck.Finish.Add(new Vector2(end, -side * (2 + Draw(2))));
                deck.Corridor(new List<Vector2> { new Vector2(start, 0), new Vector2(split, 0) });
                deck.Corridor(deck.Finish);
                deck.Corridor(deck.Route);
                if (floor == 1) deck.Tiles[new Vector2(start - 1, 0)] = true;
                deck.Tiles[new Vector2(split - Math.Sign(run), z)] = true;
                if (Draw(2) == 1) deck.Tiles[new Vector2(split - Math.Sign(run), z - side)] = true;
                AddPanels(deck, deck.Route);
                AddPanels(deck, deck.Finish);
                Decks.Add(deck);
                start = end;
            }
            // Draw the machinery after the existing layouts, matching complex.js.
            foreach (var deck in Decks)
            {
                deck.Station = new Workshop.Layout(Draw, deck.Floor, difficulty);
                for (int i = 1; i <= 3; i++)
                    for (int dx = -1; dx <= 1; dx++)
                        deck.Tiles[new Vector2(deck.Split+dx, -deck.Side*i)] = dx == 0 || i != 2;
                var route = deck.Route;
                int width = Math.Sign(route[2].X-deck.Split);
                for (int i = 1; i <= Math.Abs(route[1].Y); i++)
                    for (int dx = -1; dx <= 1; dx += 2)
                    {
                        if (dx == 1 && i == 1) continue;
                        var pos = new Vector2(deck.Split+dx, deck.Side*i);
                        if (!deck.Tiles.ContainsKey(pos)) deck.Tiles[pos] = dx == width;
                    }
                Mirrors[deck.Mirrors[0]].Lift = true;
                for (int j = 1; j < route.Count-2; j++)
                {
                    var m = Mirrors[deck.Mirrors[j]];
                    int offset = Sign();
                    if (difficulty == 2 || (j == 1 && (deck.Floor > 0 || difficulty > 0)))
                    {
                        m.Slide = Sign(route[j+2]-m.Tile);
                        m.Offset = offset;
                    }
                }
            }
        }

        private void AddPanels(Deck deck, List<Vector2> path)
        {
            for (int i = 1; i < path.Count - 1; i++)
            {
                var pos = path[i];
                var incoming = Sign(pos - path[i - 1]);
                var outgoing = Sign(path[i + 1] - pos);
                var axis = incoming + outgoing;
                int solution = (int)(45 * axis.X * axis.Y);
                // Do not start with the panel edge-on to the incoming ray.
                int direction = Sign(), roll = Draw(34);
                int angle = solution + direction * (20 + roll + (roll >= 17 ? 17 : 0));
                float offset = Sign() * (15 + Draw(7)) / 10f;
                // Outside the bend, both corridors are visible above the
                // mirrors. Keep the final camera below the shutter lintel.
                bool final = path == deck.Finish;
                var cameraOffset = final ? new Vector2(-3.5f, deck.Side * 1.45f)
                    : incoming * (offset < 0 ? 1.55f : 1.95f) - outgoing * Math.Abs(offset);
                deck.Mirrors.Add(Mirrors.Count);
                Mirrors.Add(new Panel {
                    Floor = deck.Floor, Tile = pos, Angle = angle, Solution = solution,
                    Eye = pos * Cell + cameraOffset, EyeHeight = final ? 3.35f : 4.12f
                });
            }
        }
    }
}
