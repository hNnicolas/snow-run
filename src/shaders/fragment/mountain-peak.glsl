// Snow on the heights and on flat-enough faces, bare rock elsewhere.
float h01 = clamp(vH / uMaxY, 0.0, 1.0);
float edge = sin(vXZ.x * 9.0) * sin(vXZ.y * 7.0) * 0.06;
float snow = clamp(smoothstep(0.55, 0.8, h01 + edge) + smoothstep(0.62, 0.85, vUp + edge) * smoothstep(0.1, 0.3, h01), 0.0, 1.0);
diffuseColor.rgb = mix(vec3(0.33, 0.35, 0.4), vec3(0.94, 0.96, 1.0), snow);
