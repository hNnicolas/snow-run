uniform vec3 uBore[6];
uniform float uBoreCount;
uniform vec2 uBoreSize;
// Inside a half-ellipse tube along the tunnel polyline (two segments per tunnel).
bool inBore(vec3 p) {
  for (int i = 0; i < 2; i++) {
    if (float(i) >= uBoreCount) break;
    for (int k = 0; k < 2; k++) {
      vec3 a = uBore[i * 3 + k];
      vec3 b = uBore[i * 3 + k + 1];
      vec2 ab = b.xz - a.xz;
      float t = clamp(dot(p.xz - a.xz, ab) / dot(ab, ab), 0.0, 1.0);
      float lat = length(p.xz - (a.xz + ab * t)) / uBoreSize.x;
      float up = (p.y - mix(a.y, b.y, t)) / uBoreSize.y;
      if (up > -0.3 && lat * lat + max(up, 0.0) * max(up, 0.0) < 1.0) return true;
    }
  }
  return false;
}
