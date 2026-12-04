// Bends the horizon: view-space drop growing with distance past uCurveStart.
{
  float curveD = max(0.0, -mvPosition.z - uCurveStart);
  mvPosition.y -= uCurve * curveD * curveD;
  gl_Position = projectionMatrix * mvPosition;
}
