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
        var puzzle = new ComplexCircuit(plan);
        if (puzzle.Solved || puzzle.Latched || puzzle.Paths.Count != 1) throw new Exception("Initial state");
        float[] final = {45,45,45,45,-45,67.5f};
        Array.Copy(final,puzzle.Angles,final.Length);
        Array.Clear(puzzle.Stops,0,puzzle.Stops.Length);
        puzzle.Refresh();
        if (puzzle.Solved || puzzle.Latched) throw new Exception("Closed gate");
        puzzle.Angles[0] = -45;
        puzzle.Refresh();
        if (!puzzle.Latched || puzzle.Solved) throw new Exception("Lock");
        puzzle.Angles[0] = 45;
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
}
