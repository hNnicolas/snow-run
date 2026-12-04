// Rim light: the rider stays readable against the snow.
float rim = pow(1.0 - saturate(dot(normalize(vNormal), normalize(vViewPosition))), 3.0);
totalEmissiveRadiance += diffuseColor.rgb * rim * 0.45;
