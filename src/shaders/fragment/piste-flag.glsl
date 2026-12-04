// Red cloth of the source model takes the flag colour.
if (diffuseColor.r - max(diffuseColor.g, diffuseColor.b) > 0.15) diffuseColor.rgb = uFlag * (0.45 + diffuseColor.r);
