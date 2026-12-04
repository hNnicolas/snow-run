varying vec2 vGroove;
varying vec3 vGrooveLight;

// Carved groove across the track (x in -1..1): hollow floor, snow banked on both lips.
float grooveHeight(float x) {
  float a = abs(x);
  float lip = smoothstep(0.5, 0.75, a) * (1.0 - smoothstep(0.82, 1.0, a));
  return -(1.0 - smoothstep(0.3, 0.7, a)) + 0.45 * lip;
}
