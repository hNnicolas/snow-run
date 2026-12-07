uniform vec3 uTop, uHorizon, uBottom, uSunDir, uSunColor;
uniform float uSunDisc, uStars, uAurora, uClouds, uTime, uSoft, uOvercast, uClear, uPhotoMix, uPhotoRot, uPhotoRot2, uPhotoBlend;
uniform sampler2D uPhoto, uPhoto2;
varying vec3 vDir;
float hash(vec3 p){ p = fract(p*0.3183099+0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash2(i), hash2(i+vec2(1,0)), f.x), mix(hash2(i+vec2(0,1)), hash2(i+vec2(1,1)), f.x), f.y);
}
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = h > 0.0
    ? mix(uHorizon, uTop, pow(smoothstep(0.0, 0.85, h), 0.55))
    : uBottom;
  // At the horizon: exact fog color, distant terrain blends in.
  col = mix(uBottom, col, smoothstep(0.0, 0.06, h));
  // Photo sky: upper hemisphere, rotated so its sun matches the scene light; bottom fades into haze.
  float photo = 0.0;
  if (uPhotoMix > 0.0 && h > 0.0) {
    float az = atan(d.z, d.x) / 6.2831853 + 0.5;
    float el = asin(clamp(h, 0.0, 1.0)) / 1.5707963;
    vec3 pc = texture2D(uPhoto, vec2(fract(az + uPhotoRot), el)).rgb;
    // Time of day moving: cross-fade towards the next sky.
    if (uPhotoBlend > 0.0) pc = mix(pc, texture2D(uPhoto2, vec2(fract(az + uPhotoRot2), el)).rgb, uPhotoBlend);
    photo = uPhotoMix * smoothstep(0.03, 0.13, h);
    col = mix(col, pc, photo);
  }
  col = mix(col, uBottom, uOvercast * 0.75);
  col = mix(col, uTop, uClear * 0.6 * smoothstep(0.02, 0.4, h));
  float sd = max(dot(d, uSunDir), 0.0);
  // Procedural sun, clouds and stars only where the photo doesn't provide them.
  float veil = (1.0 - uOvercast * 0.75) * (1.0 - photo);
  // Discs sink into the horizon haze: never drawn under the skyline, in the gaps below the peaks.
  float above = smoothstep(0.0, 0.05, h);
  col += uSunColor * (pow(sd, 6.0) * 0.28 + pow(sd, 64.0) * 0.5 * above) * veil;
  if (uSunDisc > 0.5) {
    // Just over the bloom threshold: a tight glow, not a halo spilling over the peaks in front.
    col += uSunColor * smoothstep(0.9993, 0.9996, sd) * 1.8 * veil * above;
  } else {
    float moon = smoothstep(0.99935, 0.99955, sd) * above;
    vec2 mp = (d.xz - uSunDir.xz) * 900.0;
    float crater = 0.82 + 0.18 * vnoise(mp * 0.6);
    col = mix(col, vec3(0.93, 0.95, 1.0) * crater * 1.6, moon * (1.0 - photo));
    col += vec3(0.5, 0.6, 0.9) * pow(sd, 180.0) * 0.6 * (1.0 - photo);
  }
  if (uClouds > 0.0 && h > 0.0) {
    vec2 cp = d.xz / (h + 0.18) * 1.6 + vec2(uTime * 0.004, 0.0);
    float n = vnoise(cp) * 0.6 + vnoise(cp * 2.3) * 0.3 + vnoise(cp * 5.1) * 0.1;
    float cl = smoothstep(0.55, 0.85, n) * smoothstep(0.0, 0.12, h) * (1.0 - smoothstep(0.35, 0.8, h));
    vec3 cloudCol = mix(uHorizon * 1.05, uSunColor, (0.25 + 0.5 * pow(sd, 3.0)) * (1.0 - uOvercast)) + 0.06;
    cloudCol = mix(cloudCol, vec3(dot(cloudCol, vec3(0.299, 0.587, 0.114))) * 0.72, uOvercast * 0.7);
    cl = mix(cl, smoothstep(0.35, 0.7, n) * smoothstep(0.0, 0.12, h), uOvercast * 0.6);
    col = mix(col, cloudCol, cl * uClouds * 0.7 * (1.0 - photo));
  }
  if (uStars > 0.0 && h > 0.0) {
    vec3 p = d * 260.0;
    vec3 cell = floor(p);
    float r = hash(cell);
    if (r > 0.985) {
      vec3 f = fract(p) - 0.5;
      float tw = mix(1.0, 0.55 + 0.45 * sin(uTime * (1.0 + r * 3.0) + r * 60.0), 1.0 - uSoft);
      float star = smoothstep(0.12, 0.0, length(f)) * tw * smoothstep(0.02, 0.25, h);
      col += vec3(0.85, 0.9, 1.0) * star * uStars * (0.6 + (r - 0.985) * 40.0) * (1.0 - photo);
    }
  }
  if (uAurora > 0.0 && h > 0.05) {
    float az = atan(d.x, -d.z);
    float wave = sin(az * 3.0 + uTime * 0.07) * 0.06 + vnoise(vec2(az * 4.0, uTime * 0.05)) * 0.08;
    float band = smoothstep(0.08, 0.22, h + wave) * (1.0 - smoothstep(0.25, 0.55, h + wave));
    float rays = 0.55 + 0.45 * vnoise(vec2(az * 38.0, uTime * 0.12));
    float side = smoothstep(-0.2, 0.6, sin(az + 0.6));
    vec3 ac = mix(vec3(0.1, 0.95, 0.55), vec3(0.35, 0.4, 1.0), smoothstep(0.15, 0.45, h));
    col += ac * band * rays * side * uAurora * 0.55;
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
