// Avalanche snow on the suit: a light dusting on everything facing up, packed clumps stuck to the
// fabric on shoulders, helmet and thighs; sides and undersides stay mostly clear. As uRiderSnow
// falls the clumps break up and melt away patch by patch.
if (uRiderSnow > 0.001) {
  vec3 upN = inverseTransformDirection(normal, viewMatrix);
  vec3 q = vFabric * uRiderSnowScale;
  float n = riderNoise(q * 16.0) * 0.55 + riderNoise(q * 38.0) * 0.3 + riderNoise(q * 90.0) * 0.15;
  float lying = smoothstep(-0.35, 0.85, upN.y);
  float level = uRiderSnow * (0.25 + 0.75 * lying);
  float clump = smoothstep(n - 0.1, n + 0.1, level);
  float dust = uRiderSnow * lying * 0.35;
  float cover = max(clump, dust);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.95, 1.0), cover);
  roughnessFactor = mix(roughnessFactor, 0.95, cover);
}
