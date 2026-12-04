attribute float aSeed;
uniform float uTime, uSize, uPixelRatio;
uniform vec3 uCam, uWind;
varying float vFade;
void main() {
  float B = BOX;
  vec3 p = position;
  float fall = 1.6 + aSeed * 1.4;
  p.y -= uTime * fall;
  p += uWind * uTime * (0.6 + aSeed * 0.8);
  p.x += sin(uTime * (0.8 + aSeed) + aSeed * 40.0) * 0.6;
  p.z += cos(uTime * (0.6 + aSeed) + aSeed * 23.0) * 0.4;
  p = mod(p - uCam + B, 2.0 * B) - B + uCam;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = -mv.z;
  vFade = smoothstep(B, B * 0.55, length(p - uCam)) * smoothstep(0.4, 2.5, dist);
  gl_PointSize = uSize * (0.06 + aSeed * 0.07) * uPixelRatio * 420.0 / max(dist, 0.5);
}
