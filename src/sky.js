import * as THREE from 'three';

export const SUN_DIR = new THREE.Vector3(-0.55, 0.32, 1.0).normalize(); // direction TOWARD the sun (off-screen, oblique)

const NOISE = /* glsl */`
vec3 hash3(vec3 p){ p = vec3(dot(p,vec3(127.1,311.7,74.7)), dot(p,vec3(269.5,183.3,246.1)), dot(p,vec3(113.5,271.9,124.6)));
  return -1.0 + 2.0*fract(sin(p)*43758.5453123); }
float gnoise(vec3 p){ vec3 i=floor(p); vec3 f=fract(p); vec3 u=f*f*(3.0-2.0*f);
  return mix(mix(mix(dot(hash3(i+vec3(0,0,0)),f-vec3(0,0,0)),dot(hash3(i+vec3(1,0,0)),f-vec3(1,0,0)),u.x),
                 mix(dot(hash3(i+vec3(0,1,0)),f-vec3(0,1,0)),dot(hash3(i+vec3(1,1,0)),f-vec3(1,1,0)),u.x),u.y),
             mix(mix(dot(hash3(i+vec3(0,0,1)),f-vec3(0,0,1)),dot(hash3(i+vec3(1,0,1)),f-vec3(1,0,1)),u.x),
                 mix(dot(hash3(i+vec3(0,1,1)),f-vec3(0,1,1)),dot(hash3(i+vec3(1,1,1)),f-vec3(1,1,1)),u.x),u.y),u.z); }
float fbm(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<6;i++){ s+=a*gnoise(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=0.5; } return s; }
float fbm4(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*gnoise(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=0.5; } return s; }
`;

export function buildSky(scene) {
  const group = new THREE.Group(); group.name = 'sky';
  // nebula sphere (3D FBM on direction => seamless)
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: {},
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w*0.99999; }`,
    fragmentShader: NOISE + `varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float n = fbm(d*2.2 + vec3(0.0,1.3,0.0));
        float n2 = fbm(d*5.0 + vec3(4.0));
        float bq = (d.y*0.9 + d.x*0.35 - 0.05)*2.4; float band = exp(-bq*bq);
        float neb = smoothstep(-0.05, 0.6, n) * band * (0.55 + 0.45*n2);
        vec3 base = vec3(0.0196, 0.0118, 0.0078);
        vec3 c1 = vec3(0.16, 0.085, 0.035);
        vec3 c2 = vec3(0.30, 0.19, 0.08);
        vec3 col = base + c1*neb*0.55 + c2*pow(max(neb,0.0),3.0)*0.45;
        // dust lanes
        col *= 1.0 - 0.5*smoothstep(0.25,0.6,fbm(d*7.0+vec3(2.0)))*band;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(4500, 64, 32), skyMat);
  sky.frustumCulled = false; sky.renderOrder = -10;
  group.add(sky);

  // micro stars
  const N = 7000;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N);
  const v = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
    if (v.lengthSq() > 1 || v.lengthSq() < 0.01) { i--; continue; }
    v.normalize().multiplyScalar(4000);
    pos.set([v.x, v.y, v.z], i * 3);
    const t = Math.random();
    const c = new THREE.Color().setRGB(1, 0.85 + 0.15 * t, 0.7 + 0.3 * t * t);
    if (Math.random() < 0.12) c.setRGB(0.75, 0.85, 1.0);
    col.set([c.r, c.g, c.b], i * 3);
    size[i] = Math.pow(Math.random(), 6) * 3.2 + 0.7;
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  sg.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const starMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPR: { value: Math.min(devicePixelRatio, 2) } },
    vertexShader: `attribute float size; attribute vec3 color; varying vec3 vC; varying float vA; uniform float uTime; uniform float uPR;
      void main(){ vC = color; vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv; gl_Position.z = gl_Position.w*0.99998;
        float tw = 0.75 + 0.25*sin(uTime*1.7 + position.x*0.13 + position.y*0.07);
        vA = tw; gl_PointSize = size*uPR; }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main(){ vec2 d = gl_PointCoord-0.5; float r = length(d); float a = smoothstep(0.5,0.0,r); gl_FragColor = vec4(vC*a*vA*0.95, a); }`,
  });
  const stars = new THREE.Points(sg, starMat); stars.frustumCulled = false; stars.renderOrder = -9;
  group.add(stars);
  group.userData.starMat = starMat;
  scene.add(group);
  return group;
}

// Earth: the detailed procedural surface is baked ONCE into equirect textures (colour, relief/city, clouds),
// then rendered with cheap texture lookups every frame.
const TERRAIN = NOISE + `
  float ridge(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<5;i++){ float n = 1.0 - abs(gnoise(p)); s += a*n*n; p = p*2.1 + vec3(3.1,1.7,5.3); a*=0.5; } return s; }
  vec3 warp(vec3 p){ return p + 0.45*vec3(fbm4(p*1.3+vec3(1.7,9.2,0.0)), fbm4(p*1.3+vec3(8.3,2.8,4.1)), fbm4(p*1.3+vec3(4.4,6.1,7.7))); }
  float continent(vec3 p){ vec3 q = warp(p*1.25); return fbm(q*1.15 + vec3(3.1,0.4,1.7)) + 0.12*fbm4(p*7.0); }
  vec3 uvDir(vec2 uv){ float phi = uv.x*6.28318530718; float th = (1.0-uv.y)*3.14159265359; return vec3(-cos(phi)*sin(th), cos(th), sin(phi)*sin(th)); }
`;
const BAKE_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const BAKE_SURFACE = TERRAIN + `varying vec2 vUv; uniform int uMode;
  void main(){
    vec3 p = uvDir(vUv);
    float c = continent(p);
    float land = smoothstep(0.045, 0.06, c);
    float h = c + land * ridge(p*5.5)*0.18;
    float lat = abs(p.y);
    float moist = fbm4(p*3.3 + vec3(5.0,1.0,2.0)) * 0.5 + 0.5;
    if (uMode == 1) { // relief (r) + city lights (g) + land mask (b)
      float city = land * smoothstep(0.55, 0.78, fbm4(p*55.0)) * smoothstep(0.3, 0.6, moist) * (1.0 - smoothstep(0.8,0.9,lat));
      gl_FragColor = vec4(clamp(h*1.4+0.35, 0.0, 1.0), city, land, 1.0); return;
    }
    float coast = smoothstep(-0.06, 0.05, c) * (1.0 - land);
    vec3 deep = vec3(0.012,0.06,0.2), mid = vec3(0.03,0.16,0.42), shelf = vec3(0.07,0.42,0.6);
    vec3 ocean = mix(deep, mid, smoothstep(-0.35, 0.0, c)); ocean = mix(ocean, shelf, coast*0.85);
    float db = (lat-0.42)*5.5; float desertBand = exp(-db*db);
    vec3 forest = vec3(0.10,0.22,0.08), grass = vec3(0.30,0.36,0.15), desert = vec3(0.74,0.58,0.36), rock = vec3(0.42,0.36,0.30), tundra = vec3(0.45,0.44,0.38);
    vec3 landC = mix(grass, forest, smoothstep(0.45, 0.75, moist) * (1.0 - smoothstep(0.55, 0.85, lat)));
    landC = mix(landC, desert, smoothstep(0.35, 0.75, desertBand * (1.15 - moist)));
    landC = mix(landC, tundra, smoothstep(0.62, 0.78, lat));
    landC = mix(landC, rock, smoothstep(0.16, 0.3, h - c));
    landC = mix(landC, vec3(0.93,0.95,0.98), smoothstep(0.24, 0.34, h - c) * smoothstep(0.2, 0.6, lat + 0.25));
    landC *= 0.85 + 0.3 * fbm4(p*40.0);
    vec3 col = mix(ocean, landC, land);
    float ice = smoothstep(0.84, 0.9, lat + fbm4(p*6.0)*0.06);
    col = mix(col, vec3(0.9,0.94,0.98), ice);
    gl_FragColor = vec4(pow(col, vec3(1.0/2.2)), (1.0 - land) * (1.0 - ice)); // sRGB-ish rgb, ocean mask in alpha
  }`;
const BAKE_CLOUDS = NOISE + `varying vec2 vUv;
  vec3 uvDir(vec2 uv){ float phi = uv.x*6.28318530718; float th = (1.0-uv.y)*3.14159265359; return vec3(-cos(phi)*sin(th), cos(th), sin(phi)*sin(th)); }
  void main(){
    vec3 p = uvDir(vUv);
    vec3 q = p + 0.32*vec3(fbm4(p*2.2), fbm4(p*2.2+vec3(7.0)), fbm4(p*2.2+vec3(3.0)));
    vec3 r = q + 0.18*vec3(fbm4(q*5.0+vec3(1.0)), fbm4(q*5.0+vec3(9.0)), fbm4(q*5.0+vec3(4.0)));
    float band = 0.6 + 0.4*cos(p.y*7.0);
    float c = fbm(r*3.4) + 0.25*fbm4(r*14.0) - 0.05*band;
    gl_FragColor = vec4(smoothstep(0.1, 0.42, c), smoothstep(0.25, 0.6, c), 0.0, 1.0);
  }`;

function bake(renderer, frag, w, h, mode = 0) {
  const rt = new THREE.WebGLRenderTarget(w, h, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping });
  const mat = new THREE.ShaderMaterial({ vertexShader: BAKE_VS, fragmentShader: frag, uniforms: { uMode: { value: mode } }, depthTest: false, depthWrite: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  const sc = new THREE.Scene(); sc.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const prev = renderer.getRenderTarget(); const tm = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setRenderTarget(rt); renderer.render(sc, cam); renderer.setRenderTarget(prev);
  renderer.toneMapping = tm;
  mat.dispose(); quad.geometry.dispose();
  rt.texture.anisotropy = 8;
  return rt.texture;
}

// Photoreal Earth from NASA Blue Marble–derived textures (day, night lights, bump/roughness/clouds).
export function buildEarthReal(scene, tex) {
  const g = new THREE.Group(); g.name = 'earth';
  const R = 92;
  const { day, night, brc } = tex;
  day.colorSpace = THREE.SRGBColorSpace; night.colorSpace = THREE.SRGBColorSpace;
  for (const t of [day, night, brc]) { t.anisotropy = 16; t.wrapS = THREE.RepeatWrapping; }
  const uniforms = { uSun: { value: SUN_DIR.clone() }, uTime: { value: 0 }, tDay: { value: day }, tNight: { value: night }, tBRC: { value: brc }, uCloudShift: { value: 0 }, uTexel: { value: new THREE.Vector2(1 / 4096, 1 / 2048) } };
  const earthMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `varying vec3 vN; varying vec3 vW; varying vec2 vUv; varying vec3 vT; varying vec3 vB;
      void main(){ vUv = uv; vN = normalize(mat3(modelMatrix)*normal);
        vec3 tl = normalize(vec3(-position.z, 0.0, position.x) + 1e-5);
        vT = normalize(mat3(modelMatrix)*tl); vB = cross(vN, vT);
        vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 uSun; uniform sampler2D tDay; uniform sampler2D tNight; uniform sampler2D tBRC; uniform float uCloudShift; uniform vec2 uTexel;
      varying vec3 vN; varying vec3 vW; varying vec2 vUv; varying vec3 vT; varying vec3 vB;
      // Stylised "storybook" Earth: real geography, but repainted with a clean, soft palette.
      void main(){
        vec4 brc = texture2D(tBRC, vUv, 0.6);
        float land = smoothstep(0.32, 0.62, brc.g);
        float nearLand = smoothstep(0.05, 0.55, texture2D(tBRC, vUv, 4.5).g);        // blurred land mask -> shoreline glow
        vec3 dayS = texture2D(tDay, vUv, 1.4).rgb;                                   // softened photo, used only to read biomes
        float lat = abs(vUv.y - 0.5) * 2.0;
        // ---- ocean: smooth deep-to-lagoon gradient ----
        vec3 deep = vec3(0.03, 0.16, 0.46), mid = vec3(0.06, 0.36, 0.72), lagoon = vec3(0.22, 0.74, 0.80);
        vec3 ocean = mix(deep, mid, smoothstep(0.0, 0.6, nearLand) * 0.8 + 0.1 * (1.0 - lat));
        ocean = mix(ocean, lagoon, smoothstep(0.35, 0.95, nearLand) * 0.75);
        // ---- land: repaint biomes from the photo's hue ----
        float green = dayS.g - dayS.r * 0.92;
        float bright = dot(dayS, vec3(0.333));
        vec3 forest = vec3(0.16, 0.48, 0.24), meadow = vec3(0.44, 0.68, 0.26), sand = vec3(0.92, 0.76, 0.48), clay = vec3(0.82, 0.56, 0.36), snow = vec3(0.96, 0.98, 1.0);
        vec3 landC = mix(meadow, forest, smoothstep(0.0, 0.08, green));
        landC = mix(landC, mix(sand, clay, smoothstep(0.35, 0.6, dayS.r - dayS.b)), smoothstep(0.0, -0.07, green));
        landC = mix(landC, snow, smoothstep(0.62, 0.78, bright) * smoothstep(0.45, 0.75, lat + 0.2));
        landC = mix(landC, snow, smoothstep(0.80, 0.9, lat));
        landC *= 0.92 + 0.16 * brc.r;                                                 // gentle relief tint
        vec3 col = mix(ocean, landC, land);
        // ---- soft, wrapped lighting (illustration look) ----
        vec3 N = normalize(vN);
        float hx = texture2D(tBRC, vUv + vec2(uTexel.x*2.0, 0.0), 1.0).r - texture2D(tBRC, vUv, 1.0).r;
        float hy = texture2D(tBRC, vUv + vec2(0.0, uTexel.y*2.0), 1.0).r - texture2D(tBRC, vUv, 1.0).r;
        vec3 Nb = normalize(N - (normalize(vT)*hx + normalize(vB)*hy) * 1.4 * land);
        vec3 L = normalize(uSun), V = normalize(cameraPosition - vW);
        float ndl = dot(Nb, L), ndlS = dot(N, L);
        float wrap = smoothstep(-0.35, 0.85, ndl);
        vec3 nightTint = vec3(0.10, 0.12, 0.30);
        vec3 lit = mix(col * nightTint, col * 1.12, wrap);
        // cloud shadows, very soft
        float cs = smoothstep(0.2, 0.9, texture2D(tBRC, vUv + vec2(uCloudShift - 0.0012, 0.0006), 2.0).b);
        lit *= 1.0 - 0.18 * cs * wrap;
        // pretty sun glint on water
        vec3 H = normalize(L + V);
        lit += vec3(1.0, 0.94, 0.82) * pow(max(dot(N, H), 0.0), 60.0) * 0.55 * (1.0 - land) * smoothstep(0.0, 0.3, ndlS);
        // warm sunset band + cosy city sparkles on the night side
        float tm = ndlS * 4.0; lit += vec3(1.0, 0.55, 0.45) * exp(-tm*tm) * 0.16;
        lit += texture2D(tNight, vUv, 0.8).rgb * vec3(1.0, 0.82, 0.55) * (1.0 - smoothstep(-0.2, 0.15, ndlS)) * 0.9;
        // airy haze toward the rim
        float mu = max(dot(N, V), 0.0);
        float fres = pow(1.0 - mu, 2.6);
        vec3 haze = mix(vec3(1.0, 0.62, 0.62), vec3(0.55, 0.80, 1.0), smoothstep(-0.15, 0.4, ndlS));
        lit = mix(lit, haze * (0.15 + 0.9 * smoothstep(-0.3, 0.5, ndlS)), fres * 0.42);
        gl_FragColor = vec4(lit, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const earth = new THREE.Mesh(new THREE.SphereGeometry(R, 192, 128), earthMat);
  g.add(earth);
  const cloudMat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `varying vec3 vN; varying vec3 vW; varying vec2 vUv;
      void main(){ vUv = uv; vN = normalize(mat3(modelMatrix)*normal); vec4 w = modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 uSun; uniform sampler2D tBRC; uniform float uCloudShift; varying vec3 vN; varying vec3 vW; varying vec2 vUv;
      void main(){
        float c = texture2D(tBRC, vUv + vec2(uCloudShift, 0.0), 1.2).b;
        c = smoothstep(0.3, 0.85, c);
        vec3 N = normalize(vN), L = normalize(uSun), V = normalize(cameraPosition - vW);
        float ndl = dot(N, L);
        float w = smoothstep(-0.3, 0.8, ndl);
        vec3 col = mix(vec3(0.42, 0.44, 0.66), vec3(1.0, 0.99, 0.97), w);
        float tc = ndl * 4.0; col += vec3(1.0, 0.6, 0.55) * exp(-tc*tc) * 0.22;
        float limb = smoothstep(0.0, 0.3, dot(N, V));
        gl_FragColor = vec4(col, c * 0.85 * smoothstep(-0.45, 0.05, ndl + 0.1) * (0.35 + 0.65 * limb));
        #include <colorspace_fragment>
      }`,
  });
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(R * 1.006, 160, 96), cloudMat);
  g.add(clouds);
  const atmoMat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 vN; varying vec3 vW; void main(){ vN = normalize(mat3(modelMatrix)*normal); vec4 w = modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 uSun; varying vec3 vN; varying vec3 vW;
      void main(){ vec3 V = normalize(cameraPosition - vW); vec3 N = normalize(vN);
        float mu = abs(dot(N, V));
        float glow = pow(1.0 - mu, 3.0);
        float day = smoothstep(-0.45, 0.4, dot(-N, normalize(uSun)));
        vec3 col = mix(vec3(1.0, 0.55, 0.62), vec3(0.45, 0.75, 1.0), day) * glow * (0.25 + 0.9 * day);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(R * 1.04, 128, 64), atmoMat);
  g.add(atmo);
  g.userData = { earth, clouds, uniforms, R };
  // East Asia (Taiwan, ~121°E 23.5°N) faces the cabin window
  earth.rotation.set(0.36, 2.6, 0.0);
  clouds.rotation.copy(earth.rotation);
  scene.add(g);
  return g;
}

export function buildEarth(scene, renderer) {
  const g = new THREE.Group(); g.name = 'earth';
  const R = 92;
  const W = 2048, H = 1024;
  const surf = bake(renderer, BAKE_SURFACE, W, H, 0);
  const relief = bake(renderer, BAKE_SURFACE, W, H, 1);
  const cloudTex = bake(renderer, BAKE_CLOUDS, W, H, 0);
  const uniforms = { uSun: { value: SUN_DIR.clone() }, uTime: { value: 0 }, tSurf: { value: surf }, tRelief: { value: relief }, tCloud: { value: cloudTex }, uTexel: { value: new THREE.Vector2(1 / W, 1 / H) }, uCloudShift: { value: 0 } };
  const earthMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `varying vec3 vN; varying vec3 vW; varying vec2 vUv; varying vec3 vT; varying vec3 vB;
      void main(){ vUv = uv; vN = normalize(mat3(modelMatrix)*normal);
        vec3 tl = normalize(vec3(-position.z, 0.0, position.x) + 1e-5); // east tangent (d/dphi)
        vT = normalize(mat3(modelMatrix)*tl); vB = cross(vN, vT);
        vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 uSun; uniform sampler2D tSurf; uniform sampler2D tRelief; uniform sampler2D tCloud; uniform vec2 uTexel; uniform float uCloudShift;
      varying vec3 vN; varying vec3 vW; varying vec2 vUv; varying vec3 vT; varying vec3 vB;
      void main(){
        vec4 s = texture2D(tSurf, vUv);
        vec3 col = pow(s.rgb, vec3(2.2));
        float ocean = s.a;
        vec4 rl = texture2D(tRelief, vUv);
        float land = rl.b;
        float hx = texture2D(tRelief, vUv + vec2(uTexel.x*1.5, 0.0)).r - rl.r;
        float hy = texture2D(tRelief, vUv + vec2(0.0, uTexel.y*1.5)).r - rl.r;
        vec3 N = normalize(vN);
        vec3 Nb = normalize(N - (normalize(vT)*hx + normalize(vB)*hy) * 6.0 * land);
        vec3 L = normalize(uSun), V = normalize(cameraPosition - vW);
        float ndl = dot(Nb, L), ndlS = dot(N, L);
        float cs = texture2D(tCloud, vUv + vec2(uCloudShift - 0.002, 0.0)).r;
        vec3 lit = col * (0.035 + 1.15*max(ndl,0.0)) * (1.0 - 0.35*cs);
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N,H),0.0), 90.0) * 0.9 + pow(max(dot(N,H),0.0), 18.0) * 0.08;
        lit += vec3(1.0,0.93,0.8) * spec * ocean * smoothstep(0.0, 0.2, ndlS);
        float tm = ndlS*7.0; lit += vec3(0.5,0.22,0.06) * exp(-tm*tm) * 0.12;
        float night = 1.0 - smoothstep(-0.1, 0.12, ndlS);
        lit += vec3(1.0,0.68,0.32) * rl.g * night * 0.55;
        float mu = max(dot(N,V),0.0);
        float fres = pow(1.0 - mu, 4.0);
        vec3 sky = vec3(0.32,0.6,1.0);
        lit = mix(lit, sky * (0.12 + 1.0*smoothstep(-0.25, 0.5, ndlS)), fres * 0.75);
        lit += sky * 0.05 * smoothstep(-0.1,0.6,ndlS) * (1.0 - mu);
        gl_FragColor = vec4(lit, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const earth = new THREE.Mesh(new THREE.SphereGeometry(R, 160, 96), earthMat);
  g.add(earth);

  const cloudMat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `varying vec3 vN; varying vec3 vW; varying vec2 vUv;
      void main(){ vUv = uv; vN = normalize(mat3(modelMatrix)*normal); vec4 w = modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 uSun; uniform sampler2D tCloud; uniform float uCloudShift; varying vec3 vN; varying vec3 vW; varying vec2 vUv;
      void main(){
        vec4 c = texture2D(tCloud, vUv + vec2(uCloudShift, 0.0));
        vec3 N = normalize(vN); vec3 L = normalize(uSun); vec3 V = normalize(cameraPosition - vW);
        float ndl = dot(N, L);
        vec3 col = mix(vec3(0.98), vec3(0.82,0.85,0.9), c.g*0.6) * (0.04 + 0.95*max(ndl,0.0));
        float tc = ndl*6.0; col += vec3(0.55,0.28,0.1) * exp(-tc*tc) * 0.25;
        float limbFade = smoothstep(0.0, 0.25, dot(N,V));
        gl_FragColor = vec4(col, c.r * 0.92 * smoothstep(-0.3, 0.05, ndl + 0.15) * limbFade);
        #include <colorspace_fragment>
      }`,
  });
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(R * 1.008, 128, 80), cloudMat);
  g.add(clouds);

  const atmoMat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 vN; varying vec3 vW; void main(){ vN = normalize(mat3(modelMatrix)*normal); vec4 w = modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 uSun; varying vec3 vN; varying vec3 vW;
      void main(){ vec3 V = normalize(cameraPosition - vW); vec3 N = normalize(vN);
        float mu = abs(dot(N, V));
        float glow = pow(1.0 - mu, 5.0);
        float day = smoothstep(-0.35, 0.45, dot(-N, normalize(uSun)));
        vec3 col = mix(vec3(0.25,0.5,1.0), vec3(0.45,0.72,1.0), day) * glow * (0.12 + 0.9*day);
        gl_FragColor = vec4(col*0.85, 1.0);
      }`,
  });
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(R * 1.03, 96, 48), atmoMat);
  g.add(atmo);
  g.userData = { earth, clouds, uniforms, R };
  earth.rotation.set(0.35, 2.2, 0.1);
  clouds.rotation.copy(earth.rotation);
  scene.add(g);
  return g;
}

export function buildMoon(scene) {
  const uniforms = { uSun: { value: SUN_DIR.clone() } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `varying vec3 vN; varying vec3 vP; void main(){ vP = position; vN = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: NOISE + `uniform vec3 uSun; varying vec3 vN; varying vec3 vP;
      float crater(vec3 p, float scale){
        vec3 q = p*scale; vec3 i = floor(q); vec3 f = fract(q); float h = 0.0;
        for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) for(int z=-1;z<=1;z++){
          vec3 o = vec3(x,y,z); vec3 r = 0.5+0.45*hash3(i+o); float rad = 0.25 + 0.2*hash3(i+o+3.1).x;
          float d = length(o + r - f)/rad;
          if (d < 1.25) { h += (d<1.0 ? (d*d - 1.0)*0.6 : 0.0) + exp(-(d-1.0)*(d-1.0)*49.0)*0.35; }
        }
        return h;
      }
      void main(){
        vec3 p = normalize(vP);
        float maria = smoothstep(0.0,0.25,fbm4(p*1.8+vec3(2.0)));
        float h = crater(p,4.0)*0.6 + crater(p,9.0)*0.35 + crater(p,19.0)*0.2;
        vec3 base = mix(vec3(0.62,0.6,0.57), vec3(0.36,0.35,0.34), maria);
        base *= 0.85 + 0.25*fbm(p*12.0);
        // fake bump: derivative of crater height along sun direction
        vec3 N = normalize(vN);
        float e = 0.012;
        vec3 L = normalize(uSun);
        vec3 tang = normalize(L - N*dot(L,N) + 1e-4);
        float h2 = crater(normalize(p + tang*e),4.0)*0.6 + crater(normalize(p+tang*e),9.0)*0.35 + crater(normalize(p+tang*e),19.0)*0.2;
        float bump = (h2 - h)*5.0;
        float ndl = dot(N, L);
        float lit = smoothstep(-0.02, 0.08, ndl) * clamp(ndl*1.1 + bump*0.6 + 0.08, 0.0, 1.4);
        vec3 col = base * lit * 1.25 + base*0.01;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const moon = new THREE.Mesh(new THREE.SphereGeometry(34, 96, 64), mat);
  moon.name = 'moon';
  scene.add(moon);
  return moon;
}
