vH = position.y;
vXZ = position.xz;
mat3 toWorld = mat3(modelMatrix);
#ifdef USE_INSTANCING
  toWorld = toWorld * mat3(instanceMatrix);
#endif
vUp = normalize(toWorld * objectNormal).y;
