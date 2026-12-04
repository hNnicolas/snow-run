attribute vec3 aColor; attribute float aSize; attribute float aAlpha; attribute float aSprite; attribute float aSpin;
uniform float uPixelRatio;
#include <curve_pars_vertex>
varying vec3 vColor; varying float vAlpha; varying float vSprite; varying float vSpin;
void main() {
  vColor = aColor; vAlpha = aAlpha; vSprite = aSprite; vSpin = aSpin;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  #include <curve_vertex>
  gl_PointSize = aSize * uPixelRatio * 600.0 / max(-mvPosition.z, 0.5);
}
