// Aerial haze, strongest at the foot.
float foot = 1.0 - smoothstep(0.02, 0.45, clamp(vH / uMaxY, 0.0, 1.0));
outgoingLight = mix(outgoingLight, uHaze, clamp(uHazeAmount + foot * 0.97, 0.0, 1.0));
