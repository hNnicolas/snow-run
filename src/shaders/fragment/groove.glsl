float gx = vGroove.x * 2.0 - 1.0;
const float ge = 0.03;
float slope = (grooveHeight(gx + ge) - grooveHeight(gx - ge)) / (2.0 * ge);
float pressed = 1.0 - smoothstep(0.3, 0.7, abs(gx));
vec4 relief = snowRelief(normalize(vec3(-slope * 0.12, 0.0, 1.0)), vGrooveLight, pressed, diffuseColor.rgb);
// Older tracks fill in with loose snow.
diffuseColor = vec4(relief.rgb, relief.a * opacity * (1.0 - smoothstep(0.55, 1.0, vGroove.y)));
