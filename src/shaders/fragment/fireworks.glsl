uniform sampler2D uMap;
varying vec3 vColor; varying float vAlpha; varying float vSprite; varying float vSpin;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float s = sin(vSpin), k = cos(vSpin);
  vec2 uv = vec2(c.x * k - c.y * s, c.x * s + c.y * k) + 0.5;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
  float a = texture2D(uMap, vec2((uv.x + vSprite) / 3.0, 1.0 - uv.y)).r * vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor * a * 1.6, a);
}
