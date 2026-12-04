attribute float aSize; attribute vec3 aColor; attribute float aAlpha;
uniform float uPixelRatio;
#include <curve_pars_vertex>
varying vec3 vColor; varying float vAlpha;
void main() {
  vColor = aColor; vAlpha = aAlpha;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  #include <curve_vertex>
  vec4 mv = mvPosition;
  gl_PointSize = aSize * uPixelRatio * 600.0 / max(-mv.z, 0.3);
}
