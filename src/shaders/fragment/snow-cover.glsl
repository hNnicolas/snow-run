// Snow settles on upward faces, with a wavy edge.
float snowEdge = sin(vSnowP.x * 3.1) * sin(vSnowP.z * 2.7) * 0.08;
float snowAmt = smoothstep(0.42 - uSnowAmount * 0.2, 0.62 - uSnowAmount * 0.2, vSnowN.y + snowEdge) * uSnowAmount;
diffuseColor.rgb = mix(diffuseColor.rgb, uSnowColor, snowAmt);
