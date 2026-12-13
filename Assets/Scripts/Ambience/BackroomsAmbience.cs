using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

/// <summary>
/// "Backrooms" atmosphere: unstable fluorescent lighting, electrical hum,
/// heartbeat and oppressive post-processing.
/// The tension rises with the number of laser sensors currently receiving
/// the beam (everything turning blue = the room "notices" you): lights and
/// emissive tubes flicker more and more often, blackouts appear, the image
/// gets grainier and the vignette pulses like a heartbeat.
/// Lives on the FlatRig so it runs in every scene.
/// </summary>
public class BackroomsAmbience : MonoBehaviour
{
    /// <summary>
    /// Current brightness multiplier for emissive materials (room tubes, witnesses).
    /// Read by ColorizeActivable and LightWitness. 1 = normal.
    /// </summary>
    public static float EmissionFlicker { get; private set; } = 1f;

    /// <summary>
    /// Current smoothed tension (0 = calm, 1 = all sensors lit). Read by CameraLook (breathing).
    /// </summary>
    public static float Tension { get; private set; }

    [Header("Tension (0 = calm, 1 = all sensors lit)")]
    [Tooltip("Tension when no sensor is activated (and in scenes without sensors)")]
    [Range(0f, 1f)] [SerializeField] private float baseTension = 0.15f;
    [Tooltip("Time (s) for the tension to follow sensor changes")]
    [SerializeField] private float tensionSmoothTime = 1.2f;
    [SerializeField] private bool maxTensionWhenRoomUnlocked = true;
    [Tooltip("Debug: force the tension value below")]
    [SerializeField] private bool overrideTension = false;
    [Range(0f, 1f)] [SerializeField] private float tensionOverride = 1f;
    [SerializeField] private float currentTension;

    [Header("Light flicker")]
    [Tooltip("Flicker bursts per second per light, at tension 0 and 1")]
    [SerializeField] private float minFlickerRate = 0.05f;
    [SerializeField] private float maxFlickerRate = 1.6f;
    [Range(0f, 1f)] [SerializeField] private float flickerDepth = 0.9f;
    [Tooltip("Constant fluorescent shimmer amplitude")]
    [Range(0f, 0.3f)] [SerializeField] private float idleShimmer = 0.06f;
    [Tooltip("Full blackouts per second at max tension")]
    [SerializeField] private float maxBlackoutRate = 0.07f;
    [SerializeField] private bool affectDirectionalLights = false;

    [Header("Audio")]
    [Range(0f, 1f)] [SerializeField] private float humVolumeCalm = 0.04f;
    [Range(0f, 1f)] [SerializeField] private float humVolumeTense = 0.14f;
    [Range(0f, 1f)] [SerializeField] private float buzzVolume = 0.25f;
    [Range(0f, 1f)] [SerializeField] private float heartbeatVolume = 0.55f;
    [Tooltip("Tension above which the heartbeat becomes audible")]
    [Range(0f, 1f)] [SerializeField] private float heartbeatThreshold = 0.35f;
    [SerializeField] private float heartbeatMinBpm = 55f;
    [SerializeField] private float heartbeatMaxBpm = 115f;

    [Header("Post-processing")]
    [SerializeField] private bool enablePostProcessing = true;
    [SerializeField] private Color fluorescentTint = new Color(1f, 0.96f, 0.86f);

    private class FlickerChannel
    {
        public Light light;
        public float baseIntensity;
        public float instability;
        public float seed;
        public float value = 1f;
        public bool startedBurst;

        private float burstTimeLeft;
        private float stutterTimer;
        private float stutterValue = 1f;

        public void ForceBurst(float duration)
        {
            burstTimeLeft = Mathf.Max(burstTimeLeft, duration);
            stutterTimer = 0f;
        }

        public void Tick(float dt, float tension, BackroomsAmbience cfg)
        {
            startedBurst = false;

            float rate = Mathf.Lerp(cfg.minFlickerRate, cfg.maxFlickerRate, tension) * instability;
            if (burstTimeLeft <= 0f && Random.value < rate * dt)
            {
                burstTimeLeft = Random.Range(0.08f, Mathf.Lerp(0.3f, 1.3f, tension));
                stutterTimer = 0f;
                startedBurst = true;
            }

            float target = 1f;
            if (burstTimeLeft > 0f)
            {
                burstTimeLeft -= dt;
                stutterTimer -= dt;
                if (stutterTimer <= 0f)
                {
                    // Hard on/off switching, like a dying fluorescent tube
                    stutterTimer = Random.Range(0.02f, 0.11f);
                    float depth = cfg.flickerDepth * Mathf.Lerp(0.5f, 1f, tension);
                    stutterValue = Random.value < 0.55f
                        ? 1f - depth * Random.Range(0.6f, 1f)
                        : Random.Range(0.85f, 1.1f);
                }
                target = stutterValue;
            }

            float shimmer = (Mathf.PerlinNoise(seed, Time.unscaledTime * 9f) - 0.5f) * 2f
                * cfg.idleShimmer * (0.4f + tension);
            value = Mathf.Max(0f, target + shimmer);
        }
    }

    private readonly List<FlickerChannel> lightChannels = new List<FlickerChannel>();
    private FlickerChannel emissionChannel;

    private LaserSensor[] sensors = new LaserSensor[0];
    private Room[] rooms = new Room[0];
    private float sensorRefreshTimer;
    private float tensionVelocity;

    private float blackoutTimeLeft;
    private float blackoutValue = 1f;

    private float heartbeatPhase;
    private float heartbeatPulse;

    private AudioSource humSource;
    private AudioSource buzzSource;
    private AudioSource heartbeatSource;
    private AudioClip humClip;
    private AudioClip buzzClip;
    private AudioClip heartbeatClip;

    private GameObject volumeObject;
    private VolumeProfile profile;
    private Vignette vignette;
    private ChromaticAberration chromatic;
    private FilmGrain grain;
    private LensDistortion lens;
    private ColorAdjustments colorAdjustments;
    private float glitchSpike;

    private VirtualReflection.ComplexLevel complex;

    private void Start()
    {
        complex = GetComponent<VirtualReflection.ComplexLevel>();
        currentTension = baseTension;
        emissionChannel = new FlickerChannel { instability = 1f, seed = Random.value * 100f };

        CollectLights();
        RefreshSensors();
        SetupAudio();
        if (enablePostProcessing)
        {
            SetupPostProcessing();
        }
    }

    private void OnDisable()
    {
        EmissionFlicker = 1f;
        Tension = 0f;
        foreach (FlickerChannel channel in lightChannels)
        {
            if (channel.light != null)
            {
                channel.light.intensity = channel.baseIntensity;
            }
        }
    }

    private void OnEnable()
    {
        // Re-apply after a disable (base intensities were restored)
        foreach (FlickerChannel channel in lightChannels)
        {
            if (channel.light != null)
            {
                channel.baseIntensity = channel.light.intensity;
            }
        }
    }

    private void OnDestroy()
    {
        if (profile != null) Destroy(profile);
        if (volumeObject != null) Destroy(volumeObject);
        if (humClip != null) Destroy(humClip);
        if (buzzClip != null) Destroy(buzzClip);
        if (heartbeatClip != null) Destroy(heartbeatClip);
    }

    private void Update()
    {
        // Keep running while paused: the room never stops watching
        float dt = Time.unscaledDeltaTime;

        UpdateTension(dt);
        UpdateBlackout(dt);
        UpdateFlicker(dt);
        UpdateHeartbeat(dt);
        UpdateAudio();
        UpdatePostProcessing(dt);
    }

    #region Tension

    private void RefreshSensors()
    {
        sensors = FindObjectsOfType<LaserSensor>();
        rooms = FindObjectsOfType<Room>();
    }

    private void UpdateTension(float dt)
    {
        sensorRefreshTimer -= dt;
        if (sensorRefreshTimer <= 0f)
        {
            sensorRefreshTimer = 2f;
            RefreshSensors();
        }

        float target = baseTension;

        int total = 0;
        int lit = 0;
        foreach (LaserSensor sensor in sensors)
        {
            if (sensor == null) continue;
            total++;
            if (sensor.IsRecepting) lit++;
        }
        if (total > 0)
        {
            target = Mathf.Lerp(baseTension, 1f, (float)lit / total);
        }

        if (maxTensionWhenRoomUnlocked)
        {
            foreach (Room room in rooms)
            {
                if (room != null && room.IsUnlocked)
                {
                    target = 1f;
                }
            }
        }

        if (complex != null) target = Mathf.Lerp(baseTension, 1f, complex.Progress);

        if (overrideTension)
        {
            target = tensionOverride;
        }

        currentTension = Mathf.SmoothDamp(currentTension, target, ref tensionVelocity, tensionSmoothTime, Mathf.Infinity, dt);
        Tension = currentTension;
    }

    #endregion

    #region Flicker

    private void CollectLights()
    {
        lightChannels.Clear();
        foreach (Light sceneLight in FindObjectsOfType<Light>())
        {
            if (!affectDirectionalLights && sceneLight.type == LightType.Directional)
            {
                continue;
            }

            lightChannels.Add(new FlickerChannel
            {
                light = sceneLight,
                baseIntensity = sceneLight.intensity,
                // Some tubes are more broken than others
                instability = Random.Range(0.35f, 1f),
                seed = Random.value * 100f
            });
        }
    }

    private void UpdateBlackout(float dt)
    {
        if (blackoutTimeLeft > 0f)
        {
            blackoutTimeLeft -= dt;
            blackoutValue = Mathf.MoveTowards(blackoutValue, 0.02f, dt * 12f);

            if (blackoutTimeLeft <= 0f)
            {
                // Lights sputter back on
                blackoutValue = 1f;
                emissionChannel.ForceBurst(0.5f);
                foreach (FlickerChannel channel in lightChannels)
                {
                    channel.ForceBurst(Random.Range(0.3f, 0.8f));
                }
                PlayBuzz(1f);
                glitchSpike = 1f;
            }
            return;
        }

        blackoutValue = 1f;
        float rate = maxBlackoutRate * currentTension * currentTension;
        if (Random.value < rate * dt)
        {
            blackoutTimeLeft = Random.Range(0.4f, Mathf.Lerp(0.8f, 2f, currentTension));
            PlayBuzz(0.8f);
            glitchSpike = 1f;
        }
    }

    private void UpdateFlicker(float dt)
    {
        emissionChannel.Tick(dt, currentTension, this);
        if (emissionChannel.startedBurst)
        {
            PlayBuzz(0.6f);
            glitchSpike = Mathf.Max(glitchSpike, 0.5f * currentTension);
        }
        EmissionFlicker = emissionChannel.value * blackoutValue;

        foreach (FlickerChannel channel in lightChannels)
        {
            if (channel.light == null) continue;

            channel.Tick(dt, currentTension, this);
            channel.light.intensity = channel.baseIntensity * channel.value * blackoutValue;
        }
    }

    #endregion

    #region Heartbeat

    private void UpdateHeartbeat(float dt)
    {
        float bpm = Mathf.Lerp(heartbeatMinBpm, heartbeatMaxBpm, currentTension);
        heartbeatPhase += dt * bpm / 60f;

        if (heartbeatPhase >= 1f)
        {
            heartbeatPhase -= 1f;

            float audible = Mathf.InverseLerp(heartbeatThreshold, 1f, currentTension);
            if (audible > 0f && heartbeatSource != null)
            {
                heartbeatSource.PlayOneShot(heartbeatClip, heartbeatVolume * audible);
            }
        }

        // "lub-dub" shape
        float lub = Mathf.Exp(-Mathf.Pow((heartbeatPhase - 0.02f) / 0.05f, 2f));
        float dub = 0.6f * Mathf.Exp(-Mathf.Pow((heartbeatPhase - 0.24f) / 0.05f, 2f));
        heartbeatPulse = lub + dub;
    }

    #endregion

    #region Audio

    private void SetupAudio()
    {
        int sampleRate = AudioSettings.outputSampleRate > 0 ? AudioSettings.outputSampleRate : 44100;
        humClip = CreateHumClip(sampleRate);
        buzzClip = CreateBuzzClip(sampleRate);
        heartbeatClip = CreateHeartbeatClip(sampleRate);

        humSource = CreateSource("Backrooms Hum");
        humSource.clip = humClip;
        humSource.loop = true;
        humSource.volume = 0f;
        humSource.Play();

        buzzSource = CreateSource("Backrooms Buzz");
        heartbeatSource = CreateSource("Backrooms Heartbeat");
    }

    private AudioSource CreateSource(string sourceName)
    {
        var go = new GameObject(sourceName);
        go.transform.SetParent(transform, false);
        var source = go.AddComponent<AudioSource>();
        source.playOnAwake = false;
        source.spatialBlend = 0f;
        source.ignoreListenerPause = true;
        return source;
    }

    private void UpdateAudio()
    {
        if (humSource == null) return;

        // The hum follows the tubes: it dies during blackouts and crackles with the flicker
        float targetVolume = Mathf.Lerp(humVolumeCalm, humVolumeTense, currentTension) * EmissionFlicker;
        humSource.volume = Mathf.Lerp(humSource.volume, targetVolume, 0.5f);
        humSource.pitch = 1f + (EmissionFlicker - 1f) * 0.04f;
    }

    private void PlayBuzz(float strength)
    {
        if (buzzSource == null || buzzClip == null) return;
        buzzSource.pitch = Random.Range(0.85f, 1.2f);
        buzzSource.PlayOneShot(buzzClip, buzzVolume * strength * Mathf.Lerp(0.4f, 1f, currentTension));
    }

    private static AudioClip CreateHumClip(int sampleRate)
    {
        // 2 seconds, integer frequencies => seamless loop. 100 Hz = 50 Hz mains ballast hum.
        int length = sampleRate * 2;
        var data = new float[length];
        var rng = new System.Random(1234);
        for (int i = 0; i < length; i++)
        {
            float t = (float)i / sampleRate;
            float s = 0.5f * Mathf.Sin(2f * Mathf.PI * 100f * t)
                + 0.28f * Mathf.Sin(2f * Mathf.PI * 200f * t)
                + 0.14f * Mathf.Sin(2f * Mathf.PI * 300f * t)
                + 0.08f * Mathf.Sin(2f * Mathf.PI * 50f * t)
                + 0.05f * Mathf.Sin(2f * Mathf.PI * 1200f * t)
                + 0.04f * ((float)rng.NextDouble() * 2f - 1f);
            data[i] = s * 0.6f;
        }
        var clip = AudioClip.Create("BackroomsHum", length, 1, sampleRate, false);
        clip.SetData(data, 0);
        return clip;
    }

    private static AudioClip CreateBuzzClip(int sampleRate)
    {
        // Short electrical crackle: gated 100 Hz sawtooth + noise
        int length = (int)(sampleRate * 0.35f);
        var data = new float[length];
        var rng = new System.Random(42);
        float gate = 1f;
        for (int i = 0; i < length; i++)
        {
            if (i % (sampleRate / 60) == 0)
            {
                gate = rng.NextDouble() < 0.6 ? 1f : 0.1f;
            }
            float t = (float)i / sampleRate;
            float saw = 2f * (t * 100f - Mathf.Floor(t * 100f + 0.5f));
            float noise = (float)rng.NextDouble() * 2f - 1f;
            float envelope = Mathf.Clamp01(1f - t / 0.35f);
            data[i] = (0.55f * saw + 0.45f * noise) * gate * envelope * 0.8f;
        }
        var clip = AudioClip.Create("BackroomsBuzz", length, 1, sampleRate, false);
        clip.SetData(data, 0);
        return clip;
    }

    private static AudioClip CreateHeartbeatClip(int sampleRate)
    {
        int length = (int)(sampleRate * 0.6f);
        var data = new float[length];
        for (int i = 0; i < length; i++)
        {
            float t = (float)i / sampleRate;
            float lub = Mathf.Sin(2f * Mathf.PI * 55f * t) * Mathf.Exp(-t * 22f);
            float t2 = t - 0.22f;
            float dub = t2 > 0f ? 0.7f * Mathf.Sin(2f * Mathf.PI * 48f * t2) * Mathf.Exp(-t2 * 26f) : 0f;
            data[i] = Mathf.Clamp(lub + dub, -1f, 1f);
        }
        var clip = AudioClip.Create("BackroomsHeartbeat", length, 1, sampleRate, false);
        clip.SetData(data, 0);
        return clip;
    }

    #endregion

    #region Post-processing

    private void SetupPostProcessing()
    {
        volumeObject = new GameObject("Backrooms Volume");
        volumeObject.transform.SetParent(transform, false);

        var volume = volumeObject.AddComponent<Volume>();
        volume.isGlobal = true;
        volume.priority = 50f;

        profile = ScriptableObject.CreateInstance<VolumeProfile>();
        profile.name = "Backrooms Runtime Profile";
        vignette = profile.Add<Vignette>(true);
        chromatic = profile.Add<ChromaticAberration>(true);
        grain = profile.Add<FilmGrain>(true);
        lens = profile.Add<LensDistortion>(true);
        colorAdjustments = profile.Add<ColorAdjustments>(true);
        volume.sharedProfile = profile;
    }

    private void UpdatePostProcessing(float dt)
    {
        if (profile == null) return;

        float tension = currentTension;
        glitchSpike = Mathf.MoveTowards(glitchSpike, 0f, dt * 3f);
        float pulse = heartbeatPulse * Mathf.InverseLerp(heartbeatThreshold * 0.5f, 1f, tension);

        // The whole picture follows the tubes: darker when they die
        float brightness = Mathf.Max(EmissionFlicker, 0.04f);
        colorAdjustments.postExposure.value = Mathf.Log(brightness, 2f) * 0.7f;
        colorAdjustments.saturation.value = Mathf.Lerp(-5f, -35f, tension);
        colorAdjustments.contrast.value = Mathf.Lerp(5f, 18f, tension);
        colorAdjustments.colorFilter.value = Color.Lerp(Color.white, fluorescentTint, Mathf.Lerp(0.6f, 1f, tension));

        // Tunnel vision that beats with the heart: you are being watched
        vignette.intensity.value = Mathf.Clamp01(Mathf.Lerp(0.42f, 0.58f, tension) + pulse * 0.1f + glitchSpike * 0.08f);
        vignette.smoothness.value = Mathf.Lerp(0.35f, 0.6f, tension);
        vignette.color.value = Color.Lerp(new Color(0.12f, 0.14f, 0.16f), Color.black, tension);

        chromatic.intensity.value = Mathf.Clamp01(0.15f + 0.3f * tension + 0.6f * glitchSpike);

        grain.type.value = FilmGrainLookup.Medium2;
        grain.intensity.value = Mathf.Lerp(0.35f, 0.85f, tension);
        grain.response.value = 0.8f;

        float breathing = Mathf.Sin(Time.unscaledTime * 0.7f) * 0.04f * tension;
        lens.intensity.value = Mathf.Clamp(breathing - pulse * 0.05f - glitchSpike * 0.15f, -1f, 1f);
    }

    #endregion
}
