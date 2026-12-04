varying vec2 vPrintUv;
varying vec3 vPrintLight;
varying float vPrintFade;
varying float vPrintSide;

// Broad sole and three clawed toes: depth from 1 (heel bowl) to 0 on the untouched snow.
float printShape(vec2 p) {
  float sole = 1.0 - smoothstep(0.15, 1.0, length((p - vec2(0.0, -0.07)) / vec2(0.15, 0.27)));
  for (int i = 0; i < 3; i++) {
    float f = float(i) - 1.0;
    vec2 c = vec2(f * 0.1 + 0.015, 0.27 - abs(f) * 0.05);
    sole = max(sole, 0.8 - 0.8 * smoothstep(0.2, 1.0, length((p - c) / vec2(0.05, 0.07))));
  }
  return sole;
}

// Pressed hollow with the snow it pushed out around it.
float printHeight(vec2 p) {
  float d = printShape(p);
  return -d + 0.35 * max(printShape(p * 0.84) - d, 0.0);
}
