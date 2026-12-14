using UnityEngine;

namespace VirtualReflection
{
    // Prefabs own their mesh hierarchy and light bindings.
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
    }
}
