// Groomed corduroy lines on the piste, faded with distance.
float camDist = length(vGP - uCamPos);
float cord = smoothstep(0.2, 0.8, abs(fract(vTrack.y * 2.6) - 0.5) * 2.0);
diffuseColor.rgb *= 1.0 - vPiste * 0.05 * cord * (1.0 - smoothstep(10.0, 70.0, camDist));
