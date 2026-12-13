using System;
using System.Collections.Generic;

namespace VirtualReflection
{
    // Primary colours are bits. The combiner adds the rail and direct channels.
    public sealed class Workshop
    {
        public struct Contact
        {
            public readonly string Name;
            public readonly int Slot, Bank, Color;
            public Contact(string name, int slot, int bank, int color)
            {
                Name = name;
                Slot = slot;
                Bank = bank;
                Color = color;
            }
        }

        public sealed class Layout
        {
            public readonly Contact[] Contacts;
            public readonly int Target, Phase, Bank, Slot, Duration, Exposure;
            public Layout(Func<int,int> draw, int floor, int difficulty)
            {
                int phase = draw(3), bank = draw(2) == 1 ? 1 : -1, swap = draw(2) == 1 ? 1 : 2;
                var slots = new List<int>{0,1,2};
                int Take()
                {
                    int i = draw(slots.Count);
                    int slot = slots[i];
                    slots.RemoveAt(i);
                    return slot;
                }
                var motor = new Contact("Levage", Take(), bank, Primary(phase+swap));
                var relay = new Contact("Relais", Take(), -bank, Primary(phase+3-swap));
                var mix = new Contact("Fusion", Take(), draw(2) == 1 ? 1 : -1, Mix(phase));
                Contacts = difficulty + floor >= 2 ? new[] {motor,relay,mix} : new[] {motor,mix};
                Exposure = Contacts.Length == 3 ? Primary(phase+swap+1) : 0;
                Target = Primary(phase+1);
                Phase = (phase+3-swap)%3;
                Bank = -bank;
                Slot = relay.Slot;
                Duration = difficulty == 0 ? 0 : difficulty == 1 ? 30 : 15;
            }
        }

        public static int Primary(int phase) => 1 << (phase%3);
        public static int Mix(int phase) => Primary(phase) | Primary(phase+2);
        public static float Distance(int slot) => (slot+1)*ComplexPlan.Cell;
        public readonly Layout Spec;
        public int Phase, Bank, Slot;
        public int Stage { get; private set; }
        public float Remaining { get; private set; }
        public float Height { get; private set; }
        public bool Holding { get; private set; }
        public bool Calibrated { get; private set; }
        public bool Locked => Stage == Spec.Contacts.Length;
        public bool Powered { get; private set; }
        public int Index { get; private set; }
        public int Channel => Primary(Phase);
        public int Bypass => Primary(Phase+2);
        public int Output { get; private set; }

        public Workshop(Layout layout)
        {
            Spec = layout;
            Calibrated = layout.Exposure == 0;
            Phase = layout.Phase;
            Slot = layout.Slot;
            Bank = layout.Bank;
        }

        public void Resolve(bool power)
        {
            var contacts = Spec.Contacts;
            Index = Array.FindIndex(contacts, c => c.Bank == Bank && c.Slot == Slot);
            bool mixing = Index == contacts.Length-1;
            Output = power ? Bypass | (mixing ? Channel : 0) : 0;
            bool active = power && Index >= 0 && contacts[Index].Color == (mixing ? Output : Channel);
            if (!power && !Locked) Stage = 0;
            if (active && Index == Stage && (Index == 0 || Calibrated)) Stage++;
            Holding = active && Index == Stage-1;
            if (Stage == 0 || Locked) Remaining = 0;
            else if (Holding) Remaining = Spec.Duration;
            Powered = Locked && active && mixing;
        }

        public int Expose(bool complete, int color)
        {
            if (complete && Stage == 1 && Holding && color == Spec.Exposure) Calibrated = true;
            return Calibrated ? Spec.Target : Spec.Exposure;
        }

        public bool Tick(float dt)
        {
            float before = Height;
            double second = Math.Ceiling(Remaining);
            if (!Holding && Remaining > 0)
            {
                Remaining = Math.Max(0, Remaining-dt);
                if (Remaining == 0) Stage = 0;
            }
            Height = Stage > 0 ? Math.Min(1, before+dt*.8f) : Math.Max(0, before-dt*.8f);
            return before != Height || second != Math.Ceiling(Remaining);
        }
    }
}
