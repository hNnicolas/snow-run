uniform float uRiderSnow;
uniform float uRiderSnowScale;

float riderHash(vec3 p) {
  return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
}

float riderNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(riderHash(i), riderHash(i + vec3(1, 0, 0)), f.x), mix(riderHash(i + vec3(0, 1, 0)), riderHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(riderHash(i + vec3(0, 0, 1)), riderHash(i + vec3(1, 0, 1)), f.x), mix(riderHash(i + vec3(0, 1, 1)), riderHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
