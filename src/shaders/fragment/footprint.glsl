vec2 p = (vPrintUv - 0.5) * vec2(vPrintSide, 1.0);
vec3 l = vPrintLight * vec3(vPrintSide, 1.0, 1.0);
const float e = 0.012;
vec2 g = vec2(printHeight(p + vec2(e, 0.0)) - printHeight(p - vec2(e, 0.0)), printHeight(p + vec2(0.0, e)) - printHeight(p - vec2(0.0, e))) / (2.0 * e);
vec4 relief = snowRelief(normalize(vec3(-g * 0.06, 1.0)), l, printShape(p), mix(diffuseColor.rgb, uReliefShadow, 0.45));
diffuseColor = vec4(relief.rgb, relief.a * vPrintFade * opacity);
