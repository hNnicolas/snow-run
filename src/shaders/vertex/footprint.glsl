// Light in the print's frame: instance x = right, y = up, -z = toward the toes.
vec3 printLight = normalize(transpose(mat3(instanceMatrix)) * uReliefLight);
vPrintLight = vec3(printLight.x, -printLight.z, printLight.y);
vPrintUv = uv;
vPrintSide = aPrint.x;
vPrintFade = 1.0 - smoothstep(5.0, 9.0, uPrintNow - aPrint.y);
