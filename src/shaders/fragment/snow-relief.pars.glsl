uniform vec3 uReliefLight;
uniform vec3 uReliefShadow;
uniform vec3 uReliefGlint;

// Dent in the snow seen from above. n, l: local frame (x across, y along, z up).
// Shadowed walls turn blue, walls facing the light glint, the packed floor takes `floorColor`.
vec4 snowRelief(vec3 n, vec3 l, float pressed, vec3 floorColor) {
  // Light gained or lost against flat snow: untouched snow stays fully transparent.
  float shade = (max(dot(n, l), 0.0) - max(l.z, 0.0)) / 0.3;
  float ws = clamp(-shade, 0.0, 1.0) * 0.85;
  float wh = clamp(shade, 0.0, 1.0) * 0.4;
  float wp = pressed * 0.4;
  float w = ws + wh + wp;
  vec3 col = (uReliefShadow * ws + uReliefGlint * wh + floorColor * wp) / max(w, 1e-4);
  return vec4(col, clamp(w, 0.0, 1.0));
}
