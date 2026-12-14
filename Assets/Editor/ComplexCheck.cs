using System;
using UnityEditor;
using UnityEngine;
using VirtualReflection;

public static class ComplexCheck
{
    [MenuItem("Tools/Virtual Reflection/Check level 4")]
    public static void Run()
    {
        var plan = JsonUtility.FromJson<ComplexPlan>(Resources.Load<TextAsset>("Level4").text);
        foreach (var (a,b) in new[] { (8,9), (5,6), (3,5), (4,5), (1,11), (2,11), (6,7), (7,10) })
        {
            CheckFlight(plan,a,b);
            CheckFlight(plan,b,a);
        }
        var puzzle = new ComplexCircuit(plan);
        if (puzzle.Solved || puzzle.Latched || puzzle.Paths.Count != 1) throw new Exception("Initial state");
        float[] final = {45,45,45,45,-45,67.5f};
        Array.Copy(final,puzzle.Angles,final.Length);
        Array.Clear(puzzle.Stops,0,puzzle.Stops.Length);
        puzzle.Refresh();
        if (puzzle.Solved || puzzle.Latched) throw new Exception("Closed gate");
        puzzle.Angles[0] = -45;
        puzzle.Refresh();
        if (!puzzle.Latched || puzzle.CyanEnabled) throw new Exception("First lock");
        puzzle.Angles[0] = 45;
        puzzle.Refresh();
        if (puzzle.CyanEnabled || puzzle.Inputs != 1 || puzzle.Paths.Count != 1)
            throw new Exception("The transformer cannot power the second source");
        puzzle.Angles[2] = 31.7f;
        puzzle.Angles[5] = 76.7f;
        puzzle.Refresh();
        if (puzzle.CyanEnabled) throw new Exception("Middle stop bypass");
        puzzle.Stops[4] = 1;
        puzzle.Refresh();
        if (!puzzle.CyanEnabled || puzzle.Solved || puzzle.Paths.Count != 2)
            throw new Exception("Far contact");
        Array.Copy(final,puzzle.Angles,final.Length);
        puzzle.Refresh();
        if (!puzzle.CyanEnabled || puzzle.Output != 0) throw new Exception("Carriage must move");
        puzzle.Stops[4] = -1;
        puzzle.Refresh();
        if (!puzzle.Solved || puzzle.Paths.Count != 3 || puzzle.Output != 7) throw new Exception("White return");
        for (int i = 0; i < final.Length; i++)
        {
            puzzle.Angles[i] = plan.mirrors[i].angle;
            puzzle.Refresh();
            if (puzzle.Solved || !puzzle.Latched) throw new Exception("Mirror " + i);
            puzzle.Angles[i] = final[i];
        }
        Debug.Log("Level 4 passed.");
    }

    private static void CheckFlight(ComplexPlan plan, int a, int b)
    {
        var from = plan.cameras[a];
        var to = plan.cameras[b];
        float rise = plan.FlightRise(from,to) ?? throw new Exception($"Missing flight {a} to {b}");
        var lintel = plan.lintel;
        for (int i = 0; i <= 200; i++)
        {
            float t = i/200f;
            float x = from.x+(to.x-from.x)*t, z = from.z+(to.z-from.z)*t;
            float y = from.y+(to.y-from.y)*t+4*rise*t*(1-t);
            if (Math.Abs(x-lintel.x) <= lintel.depth/2 && Math.Abs(z-lintel.z) <= lintel.width/2 && y > lintel.bottom-.1f)
                throw new Exception($"Lintel on flight {a} to {b}");
            foreach (var tile in plan.Tiles())
                if (Math.Abs(x-tile.center.X) <= 3 && Math.Abs(z-tile.center.Y) <= 3 && y > tile.top-.2f)
                    throw new Exception($"Ceiling on flight {a} to {b}");
        }
    }
}
