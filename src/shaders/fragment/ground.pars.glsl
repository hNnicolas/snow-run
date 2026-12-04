varying vec2 vTrack;
varying float vPiste;
varying vec3 vGP;
uniform float uTime;
uniform float uSparkle;
uniform vec3 uCamPos;
float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
