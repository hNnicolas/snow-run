// Glints on fresh snow near the camera.
#ifdef SPARKLE
  vec3 cell = floor(vGP * 9.0);
  float h = hash13(cell);
  float tw = 0.5 + 0.5 * sin(uTime * 3.0 + h * 40.0 + dot(normalize(vGP - uCamPos), vec3(17.0, 9.0, 13.0)));
  float glint = smoothstep(0.22, 0.0, length(fract(vGP * 9.0) - 0.5));
  float spark = step(0.993, h) * glint * tw * (1.0 - smoothstep(6.0, 40.0, camDist));
  totalEmissiveRadiance += vec3(spark * 1.6 * uSparkle);
#endif
