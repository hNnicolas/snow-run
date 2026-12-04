// Camera-facing quad; shrinks near the camera: no glare when passing a lamp.
float haloScale = 1.0;
#ifdef USE_INSTANCING
  haloScale = length(instanceMatrix[0].xyz);
#endif
haloScale *= smoothstep(2.0, 10.0, -mvPosition.z);
mvPosition.xy += haloOffset * haloScale;
gl_Position = projectionMatrix * mvPosition;
