mat4 snowM = modelMatrix;
#ifdef USE_INSTANCING
  snowM = modelMatrix * instanceMatrix;
#endif
vSnowN = normalize(mat3(snowM) * objectNormal);
vSnowP = (snowM * vec4(transformed, 1.0)).xyz;
