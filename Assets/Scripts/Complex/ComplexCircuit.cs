using System;
using System.Collections.Generic;
using System.Numerics;
using static VirtualReflection.Workshop;

namespace VirtualReflection
{
    public sealed class ComplexCircuit
    {
        private const int Lock = -2, Join = -3, Home = -4, Relay = -5;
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
            foreach (var baffle in plan.baffles)
            {
                var center = new Vector2(baffle.x,baffle.z);
                var dx = Vector2.UnitX*(baffle.width/2);
                var dz = Vector2.UnitY*(baffle.depth/2);
                walls.Add(new Edge(center-dx,dz));
                walls.Add(new Edge(center+dx,dz));
                walls.Add(new Edge(center-dz,dx));
                walls.Add(new Edge(center+dz,dx));
            }
            var relay = new Vector2(plan.relay.x,plan.relay.z);
            walls.Add(new Edge(relay, Vector2.UnitY*.85f, Relay));
            Box(walls,relay-Vector2.UnitX*1.05f,.62f);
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
                    if (hit.Sensor == Relay && color == 1) CyanEnabled = true;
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

        public void Refresh()
        {
            Array.Clear(Lit,0,Lit.Length);
            Paths.Clear();
            Colors.Clear();
            Inputs = Received = 0;
            var edges = new List<Edge>(walls);
            for (int i = 0; i < Angles.Length; i++)
            {
                double radians = Angles[i] * Math.PI / 180;
                var axis = new Vector2((float)Math.Cos(radians), (float)Math.Sin(radians));
                edges.Add(new Edge(Position(i),axis*1.05f,i));
            }
            if (!Latched) edges.Add(new Edge(new Vector2(24,-6),Vector2.UnitY*3));
            Trace(new Vector2(3,-12),Vector2.UnitX,1,edges);
            // The far contact stores the red pulse even after the rail moves.
            if (CyanEnabled) Trace(new Vector2(21,5.6f),Vector2.UnitY,6,edges);
            if (Output != 0) Trace(new Vector2(32.2f,0),-Vector2.UnitX,Output,edges);
            Solved = Latched && CyanEnabled && Output == 7 && Received == 7 && Array.TrueForAll(Lit, on => on);
        }
    }
}
