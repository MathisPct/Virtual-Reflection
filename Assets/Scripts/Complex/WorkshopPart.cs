using UnityEngine;

namespace VirtualReflection
{
    // Prefabs own their mesh hierarchy and light bindings. A workshop instance
    // provides the optical state and the shared palette for its two decks.
    public sealed class WorkshopPart : MonoBehaviour
    {
        [SerializeField] private Renderer[] lamps, strips;

        public void Light(Material material)
        {
            foreach (var lamp in lamps) lamp.sharedMaterial = material;
        }

        public void Bands(params Material[] colors)
        {
            for (int i = 0; i < strips.Length; i++)
                strips[i].sharedMaterial = colors[i % colors.Length];
        }

        public void StretchTrack(Vector3 axis, float length)
        {
            transform.forward = axis;
            transform.localScale = new Vector3(1, 1, length);
        }

        public void PlaceShuttle(Workshop state, Vector3 hub, int side)
        {
            transform.SetPositionAndRotation(hub - Vector3.forward * (side * Workshop.Distance(state.Slot)),
                Quaternion.Euler(0, 45 * side * state.Bank, 0));
        }

        public void TurnPrism(Workshop state)
        {
            transform.rotation = Quaternion.Euler(0, -120 * state.Phase, 0);
        }
    }
}
