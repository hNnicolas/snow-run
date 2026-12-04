uniform vec3 uColor; uniform float uOpacity; uniform sampler2D uMap;
varying float vFade;
void main() {
  float a = texture2D(uMap, gl_PointCoord).a;
  gl_FragColor = vec4(uColor, a * uOpacity * vFade);
  if (gl_FragColor.a < 0.01) discard;
}
