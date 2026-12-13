using System;
using UnityEditor;
using UnityEngine;
using VirtualReflection;

public static class ComplexCheck
{
    [MenuItem("Tools/Virtual Reflection/Check level 4")]
    public static void Run()
    {
        var reference = new ComplexPlan(42);
        int[] angles = { 9, -10, -10, -107, -69, 102 };
        if (reference.Mirrors.Count != angles.Length) throw new Exception("Seed 42 mirror count");
        for (int i = 0; i < angles.Length; i++)
            if (reference.Mirrors[i].Angle != angles[i]) throw new Exception("Seed 42 mismatch");

        for (int i = 1; i <= 10000; i++)
        {
            int seed = (i * 7919) % 999999 + 1;
            var plan = new ComplexPlan(seed, seed%3);
            var circuit = new ComplexCircuit(plan);
            for (int j = 0; j < plan.Mirrors.Count; j++)
            {
                circuit.Angles[j] = plan.Mirrors[j].Solution;
                circuit.Stops[j] = 0;
            }
            circuit.Refresh();
            if (circuit.Open[0] || circuit.Solved) throw new Exception("Bypass, seed " + seed);
            foreach (var w in circuit.Machines)
            {
                foreach (var contact in w.Spec.Contacts)
                {
                    w.Slot = contact.Slot;
                    w.Bank = contact.Bank;
                    for (int phase = 0; phase < 3; phase++)
                    {
                        if (contact.Color == Workshop.Primary(phase) || contact.Color == Workshop.Mix(phase))
                            w.Phase = phase;
                    }
                    circuit.Refresh();
                    circuit.Tick(2);
                    circuit.Refresh();
                }
                if (!w.Locked) throw new Exception("Lift, seed " + seed);
            }
            if (!circuit.Solved || !circuit.Open[0] || !circuit.Open[1])
                throw new Exception("Unsolvable seed " + seed);
            circuit.Machines[0].Bank *= -1;
            circuit.Refresh();
            if (circuit.Solved || circuit.Open[0] || circuit.Open[1])
                throw new Exception("Stale gate, seed " + seed);
        }
        Debug.Log("Level 4 passed for 10000 seeds.");
    }
}
