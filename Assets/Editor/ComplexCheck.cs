using System;
using UnityEditor;
using UnityEngine;
using VirtualReflection;

public static class ComplexCheck
{
    [MenuItem("Tools/Virtual Reflection/Check level 4")]
    public static void Run()
    {
        // The web suite pins the same sequence, including the initial angles.
        var reference = new ComplexPlan(42);
        int[] angles = { 9, -10, -10, -107, -69, 102 };
        if (reference.Mirrors.Count != angles.Length) throw new Exception("Seed 42 mirror count");
        for (int i = 0; i < angles.Length; i++)
            if (reference.Mirrors[i].Angle != angles[i]) throw new Exception("Seed 42 mismatch");

        for (int i = 1; i <= 10000; i++)
        {
            int seed = (i * 7919) % 999999 + 1;
            var plan = new ComplexPlan(seed);
            var circuit = new ComplexCircuit(plan);
            if (!circuit.Lit[0] || circuit.Open[0] || circuit.Open[1] || circuit.Solved)
                throw new Exception("Initial state, seed " + seed);
            for (int j = 0; j < plan.Mirrors.Count; j++) circuit.Angles[j] = plan.Mirrors[j].Solution;
            circuit.Refresh();
            if (!circuit.Solved || !circuit.Open[0] || !circuit.Open[1])
                throw new Exception("Unsolvable seed " + seed);
            circuit.Angles[0] += 45;
            circuit.Refresh();
            if (circuit.Solved || circuit.Open[0] || circuit.Open[1])
                throw new Exception("Stale gate, seed " + seed);
        }
        Debug.Log("Level 4 passed for 10000 seeds.");
    }
}
