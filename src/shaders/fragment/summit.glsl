// Rounded footprint, snowline broken into streaks by the texture, foot fading into the sky.
float r01 = length(vWorld.xz - uCenter) / uRadius;
if (r01 > 1.0) discard;
float h01 = clamp((vWorld.y - uBottom) / (uTop - uBottom), 0.0, 1.0);
float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
float line = uSnowLine + (0.5 - lum) * 0.16;
float cover = mix(uSnowBase, 1.0, smoothstep(line - 0.12, line + 0.06, h01));
vec3 rock = mix(diffuseColor.rgb, uRock * (0.7 + 0.6 * lum), uRockMix);
diffuseColor.rgb = mix(rock, vec3(0.92, 0.95, 1.0) * (0.72 + 0.28 * lum), cover) * uTint;
float foot = max(1.0 - smoothstep(0.06, 0.3, h01), smoothstep(0.38, 0.8, r01));
diffuseColor.rgb = mix(diffuseColor.rgb, uHaze, foot);
// Haze alone left a flat skirt around the cone, darker than a sunset sky.
diffuseColor.a *= 1.0 - foot;
