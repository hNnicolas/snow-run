// Puffer jacket: padded baffles between stitched seams, bump-mapped from the seam height.
#ifdef RIDER_QUILT
{
  float t = dot(vFabric, uQuiltAxis) * uQuiltScale * 8.5;
  float f = fract(t);
  // Fades out once the seams get thinner than a pixel: no moiré from afar.
  float fade = 1.0 - smoothstep(0.2, 0.5, fwidth(t));
  float h = 0.011 * fade * sqrt(max(0.0, sin(3.14159265 * f)));
  vec3 dpx = dFdx(-vViewPosition);
  vec3 dpy = dFdy(-vViewPosition);
  vec3 r1 = cross(dpy, normal);
  vec3 r2 = cross(normal, dpx);
  float det = dot(dpx, r1);
  vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  normal = normalize(abs(det) * normal - grad);
  diffuseColor.rgb *= mix(mix(1.0, 0.66, fade), 1.0, smoothstep(0.0, 0.08, min(f, 1.0 - f)));
}
#endif
