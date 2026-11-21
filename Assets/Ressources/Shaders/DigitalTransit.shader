// Overlay drawn on top of every mesh while the player travels between two anchors:
// the world reveals itself as what it really is, a digital construct.
// World-space grid, falling "matrix" glyphs, fresnel rim (same spirit as the
// selection shader) and a reveal wave expanding from the departure point.
// _Intensity is driven by TeleportTransitEffect (0 = invisible).
Shader "VirtualReflection/DigitalTransit"
{
    Properties
    {
        [HDR] _Color ("Glow Color", Color) = (1.8, 0.35, 0.05, 1)
        _Intensity ("Intensity", Range(0, 1)) = 0
        _Darken ("Darken Real Surfaces", Range(0, 1)) = 0.85
        _GridScale ("Grid Scale (lines per meter)", Float) = 1.5
        _GridWidth ("Grid Line Width", Range(0.001, 0.2)) = 0.025
        _RainDensity ("Glyph Columns per meter", Float) = 6
        _RainSpeed ("Glyph Fall Speed", Float) = 1.5
        _FresnelPower ("Fresnel Power", Float) = 3
        _Origin ("Reveal Origin (world)", Vector) = (0, 0, 0, 0)
        _Radius ("Reveal Radius", Float) = 1000
    }

    SubShader
    {
        Tags { "RenderType" = "Transparent" "Queue" = "Transparent+50" "RenderPipeline" = "UniversalPipeline" "IgnoreProjector" = "True" }

        Pass
        {
            Name "DigitalTransit"
            Tags { "LightMode" = "UniversalForward" }

            // Premultiplied: glow is added, real surface is darkened by alpha
            Blend One OneMinusSrcAlpha
            ZWrite Off
            ZTest LEqual
            Cull Back

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag

            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            CBUFFER_START(UnityPerMaterial)
                half4 _Color;
                float _Intensity;
                float _Darken;
                float _GridScale;
                float _GridWidth;
                float _RainDensity;
                float _RainSpeed;
                float _FresnelPower;
                float4 _Origin;
                float _Radius;
            CBUFFER_END

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS : NORMAL;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 positionWS : TEXCOORD0;
                float3 normalWS : TEXCOORD1;
            };

            Varyings vert(Attributes input)
            {
                Varyings output;
                VertexPositionInputs positions = GetVertexPositionInputs(input.positionOS.xyz);
                output.positionCS = positions.positionCS;
                output.positionWS = positions.positionWS;
                output.normalWS = TransformObjectToWorldNormal(input.normalOS);
                return output;
            }

            float Hash11(float n)
            {
                return frac(sin(n * 127.1) * 43758.5453);
            }

            float Hash21(float2 p)
            {
                return frac(sin(dot(p, float2(127.1, 311.7))) * 43758.5453);
            }

            // 1 on integer values of x, 0 elsewhere
            float GridLine(float x, float width)
            {
                float f = abs(frac(x) - 0.5);
                return smoothstep(0.5 - width, 0.5, f);
            }

            half4 frag(Varyings input) : SV_Target
            {
                if (_Intensity <= 0.001)
                {
                    return half4(0, 0, 0, 0);
                }

                float3 positionWS = input.positionWS;
                float3 normalWS = normalize(input.normalWS);
                float3 viewDirWS = normalize(_WorldSpaceCameraPos - positionWS);
                float3 absNormal = abs(normalWS);

                // Fresnel rim
                float fresnel = pow(1.0 - saturate(abs(dot(normalWS, viewDirWS))), _FresnelPower);

                // World-space grid, only the lines lying on the surface
                float3 g = positionWS * _GridScale;
                float grid = max(GridLine(g.x, _GridWidth) * (1.0 - absNormal.x),
                             max(GridLine(g.y, _GridWidth) * (1.0 - absNormal.y),
                                 GridLine(g.z, _GridWidth) * (1.0 - absNormal.z)));

                // Falling glyphs: columns across the surface, flowing down walls / along floors
                bool horizontalSurface = absNormal.y > 0.7;
                float across = horizontalSurface ? positionWS.x : (absNormal.x > absNormal.z ? positionWS.z : positionWS.x);
                float along = horizontalSurface ? positionWS.z : positionWS.y;

                float column = floor(across * _RainDensity);
                float columnRandom = Hash11(column);
                float cellAlong = along * _RainDensity;
                float row = floor(cellAlong);

                float speed = _RainSpeed * (0.5 + columnRandom);
                // Bright head at the bottom, fading trail above, moving down
                float trail = pow(1.0 - frac(along * 0.25 + _Time.y * speed * 0.25 + columnRandom * 7.0), 6.0);
                float glyphOn = step(0.35, Hash21(float2(column, row + floor(_Time.y * (4.0 + 8.0 * columnRandom)))));
                float2 cellLocal = frac(float2(across * _RainDensity, cellAlong));
                float glyphShape = step(0.15, cellLocal.x) * step(cellLocal.x, 0.85) * step(0.1, cellLocal.y) * step(cellLocal.y, 0.9);
                float rain = trail * glyphOn * glyphShape;

                // Reveal wave expanding from the departure point
                float dist = distance(positionWS, _Origin.xyz);
                float inside = 1.0 - smoothstep(_Radius - 1.5, _Radius, dist);
                float ring = exp(-abs(dist - _Radius) * 2.0) * step(dist, _Radius + 3.0);

                float3 glow = _Color.rgb * (grid * 1.2 + rain * 1.6 + fresnel * 0.6 + ring * 2.5);
                glow *= _Intensity * max(inside, ring);

                float alpha = saturate(_Darken * _Intensity * inside);
                return half4(glow, alpha);
            }
            ENDHLSL
        }
    }

    FallBack Off
}
