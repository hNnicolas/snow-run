// Fine woven fabric on the rider's clothes.
vec3 fp = vFabric * 140.0;
float weave = sin(fp.x + sin(fp.y * 0.5)) * sin(fp.y + sin(fp.z * 0.5)) * sin(fp.z);
diffuseColor.rgb *= 0.965 + 0.035 * weave;
