import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { supercarMaterials, carPaint } from './carkit.js';
import { buildSupercar, WHEEL as SUPER_WHEEL } from './supercar.js';
import { buildGT, WHEEL as GT_WHEEL } from './gt.js';
import { buildTruck, WHEEL as TRUCK_WHEEL } from './truck.js';

/* ---------- helpers ---------- */
const $ = i => document.getElementById(i), { sin, cos, PI, abs, min, max, sqrt, atan2, hypot, floor, sign } = Math;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const wrap = a => atan2(sin(a), cos(a));
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, rr = (a, b) => a + rnd() * (b - a), pick = a => a[floor(rnd() * a.length)];
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));

/* ---------- renderer ---------- */
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
$('view').append(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, .2, 4000);
scene.fog = new THREE.FogExp2(0xffffff, .0011);
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { samples: 2, type: THREE.HalfFloatType }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .35, .6, .95); composer.addPass(bloom); composer.addPass(new OutputPass());
let pr = min(devicePixelRatio, 1.25);
function resize() { const w = innerWidth || 800, h = innerHeight || 600; renderer.setPixelRatio(pr); renderer.setSize(w, h); composer.setPixelRatio(pr); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

/* ---------- sky, sun, time of day ---------- */
const skyU = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunC: { value: new THREE.Color() }, sun: { value: new THREE.Vector3() }, night: { value: 0 }, cloud: { value: .5 }, t: { value: 0 } };
const skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
  vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `varying vec3 d;uniform vec3 top,hor,sunC,sun;uniform float night,cloud,t;
  float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
  float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
  float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.1+3.;a*=.5;}return s;}
  void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec3 c=mix(hor,top,pow(smoothstep(0.,.65,y),.6));
  float s=max(dot(v,sun),0.);c+=sunC*(pow(s,6.)*.22+pow(s,60.)*.5)*(1.-night);c+=sunC*smoothstep(.9994,.9998,s)*14.*(1.-night);
  vec2 q=v.xz/(y+.12);float f=smoothstep(1.-cloud,1.35-cloud*.6,fb(q*1.3+t*.004)+.12);
  vec3 cc=mix(mix(hor,vec3(1.),.35),sunC*.9+hor*.3,.45)*(1.-night*.93);c=mix(c,cc,f*.75*smoothstep(.02,.2,y));
  vec2 g=floor(v.xz/(y+.3)*170.);c+=step(.9975,h(g))*night*(1.-f)*smoothstep(.05,.3,y)*.9;
  gl_FragColor=vec4(c,1.);}` });
const dome = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 24), skyMat); dome.frustumCulled = false; scene.add(dome);
const skyScene = new THREE.Scene(), dome2 = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 24), skyMat); skyScene.add(dome2);
// The paint and glass reflect this small stand-in street: road below, buildings either side, lit windows at night.
const envRoad = new THREE.MeshBasicMaterial(), envWall = new THREE.MeshBasicMaterial(), envGlow = new THREE.MeshBasicMaterial(), envStrip = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }); { const m = new THREE.Mesh(new THREE.CircleGeometry(48, 40).rotateX(-PI / 2), envRoad); m.position.y = -1.2; skyScene.add(m); for (let k = 0; k < 22; k++) { const a = k / 22 * PI * 2; if (abs(cos(a)) > .93 || abs(sin(a)) > .97) continue; const h = 4 + (k * 7 % 5) * 2.6, b = new THREE.Mesh(new THREE.BoxGeometry(7.5, h, 4), envWall), g = new THREE.Mesh(new THREE.BoxGeometry(7, .5, 4.2), envGlow); b.position.set(sin(a) * 30, h / 2 - 1.2, cos(a) * 30); g.position.set(sin(a) * 30, .6 + k % 3 * 1.3, cos(a) * 30); b.rotation.y = g.rotation.y = a; skyScene.add(b, g); } for (const [x, y, w, l] of [[0, 26, 5, 46], [19, 17, 2.2, 44], [-19, 17, 2.2, 44]]) { const s = new THREE.Mesh(new THREE.PlaneGeometry(w, l), envStrip); s.rotation.set(PI / 2, 0, 0); s.position.set(x, y, 0); skyScene.add(s); } }
const pmrem = new THREE.PMREMGenerator(renderer); let envRT;
const sun = new THREE.DirectionalLight(0xffffff, 3); sun.castShadow = true; sun.shadow.mapSize.setScalar(matchMedia('(pointer:coarse)').matches ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -56, right: 56, top: 56, bottom: -56, near: 10, far: 500 }); sun.shadow.bias = -.0004; sun.shadow.normalBias = .035; scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(0xffffff, 0x6b5a45, .5); scene.add(hemi);
const C = h => new THREE.Color(h);
// hour, zenith, horizon, sun colour, sun intensity, night
const KEYS = [[0, '#060a18', '#16213a', '#8fa8d8', .35, 1], [5.2, '#0d1530', '#3a3350', '#8fa8d8', .3, .95], [6.4, '#3a5f9c', '#ff9f6b', '#ffb27a', 1.8, .3], [8, '#2f7ac9', '#d8dccf', '#ffe3bd', 3.2, 0], [13, '#1f6fc8', '#b4d7ea', '#fff6e6', 4, 0], [16.5, '#2b72bd', '#dcd9c4', '#ffe2b0', 3.6, 0], [17.7, '#33538f', '#ff9a55', '#ffa45c', 3.1, .12], [18.7, '#232c5a', '#e0605a', '#ff7a4d', 1.1, .6], [20, '#080d20', '#1d2744', '#8fa8d8', .35, 1], [24, '#060a18', '#16213a', '#8fa8d8', .35, 1]];
let tod = 16.7, envTod = -9, night = 0, rain = 0, rainOn = false; const nightMats = [], sunDir = new THREE.Vector3();
function setTime() {
  let i = 0; while (tod > KEYS[i + 1][0]) i++; const a = KEYS[i], b = KEYS[i + 1], t = (tod - a[0]) / (b[0] - a[0]);
  skyU.top.value.copy(C(a[1])).lerp(C(b[1]), t); skyU.hor.value.copy(C(a[2])).lerp(C(b[2]), t); skyU.sunC.value.copy(C(a[3])).lerp(C(b[3]), t);
  const grey = C('#77808a').multiplyScalar(1 - .85 * lerp(a[5], b[5], t)); skyU.top.value.lerp(grey, rain * .8); skyU.hor.value.lerp(grey, rain * .7);
  night = lerp(a[5], b[5], t); skyU.night.value = night; skyU.cloud.value = lerp(.52, .95, rain);
  const day = tod > 5.9 && tod < 18.9, A = (tod - 6) / 12 * PI; if (day) sunDir.set(cos(A) * .62, max(sin(A) * .85, .1), -.6).normalize(); else sunDir.set(-.4, .8, .45).normalize();
  skyU.sun.value.copy(sunDir); sun.color.copy(skyU.sunC.value); sun.intensity = lerp(a[4], b[4], t) * (1 - rain * .75);
  hemi.color.copy(skyU.hor.value).lerp(C('#fff1dc'), .45 * (1 - night)); hemi.intensity = lerp(1.35, .8, night); scene.fog.color.copy(skyU.hor.value).lerp(skyU.top.value, .25); scene.fog.density = lerp(.0009, .0035, rain);
  for (const [m, d, n] of nightMats) m.emissiveIntensity = lerp(d, n, night);
  roadMats.forEach(m => { m.roughness = lerp(.82, .16, rain); m.color.setScalar(lerp(1, .55, rain)); m.envMapIntensity = lerp(.55, 1.3, rain); });
  scene.environmentIntensity = lerp(.8, .95, night); renderer.toneMappingExposure = lerp(1.12, 1.3, night); bloom.strength = lerp(.22, .6, night);
  envRoad.color.copy(skyU.hor.value).multiplyScalar(.13); envWall.color.copy(skyU.hor.value).lerp(C('#c9b8a4'), .4).multiplyScalar(lerp(.34, .05, night)); envStrip.color.copy(skyU.hor.value).lerp(C('#fff4e2'), .5).multiplyScalar(lerp(3.2, 0, night)).add(C('#ffd6a0').multiplyScalar(night * 2.2)); envGlow.color.copy(envWall.color).lerp(C('#ffcf96').multiplyScalar(3), night);
  if (abs(envTod - tod - rain * 9) > .12) { envTod = tod + rain * 9; const o = envRT, z = skyU.top.value.clone(); skyU.top.value.lerp(C('#fff').multiplyScalar((z.r + z.g + z.b) / 3), .6); envRT = pmrem.fromScene(skyScene, 0, .1, 100); skyU.top.value.copy(z); scene.environment = envRT.texture; o?.dispose(); }
}

/* ---------- textures ---------- */
function tex(w, h, draw, srgb = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }
const noise = (g, w, h, n, a, s = 2) => { for (let i = 0; i < n; i++) { g.fillStyle = rnd() < .5 ? `rgba(0,0,0,${a * rnd()})` : `rgba(255,255,255,${a * rnd()})`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * s, 1 + rnd() * s); } };
const asphalt = (g, w, h) => { g.fillStyle = '#625f5c'; g.fillRect(0, 0, w, h); noise(g, w, h, 16000, .1, 1.2); g.strokeStyle = '#25272a88'; g.lineWidth = 2; for (let i = 0; i < 7; i++) { g.beginPath(); let x = rnd() * w, y = rnd() * h; g.moveTo(x, y); for (let k = 0; k < 6; k++) g.lineTo(x += rr(-30, 30), y += rr(5, 40)); g.stroke(); } };
const roadT = tex(512, 512, (g, w, h) => { asphalt(g, w, h); for (const x of [90, 166, 346, 422]) { const l = g.createLinearGradient(x - 24, 0, x + 24, 0); l.addColorStop(0, '#0000'); l.addColorStop(.5, '#00000038'); l.addColorStop(1, '#0000'); g.fillStyle = l; g.fillRect(x - 24, 0, 48, h); } g.fillStyle = '#e0a92e'; g.fillRect(249, 0, 4, h); g.fillRect(259, 0, 4, h); g.fillStyle = '#d9d7cf'; g.fillRect(126, 40, 4, 170); g.fillRect(126, 296, 4, 170); g.fillRect(382, 40, 4, 170); g.fillRect(382, 296, 4, 170); g.fillRect(14, 0, 5, h); g.fillRect(493, 0, 5, h); noise(g, w, h, 4000, .12); });
const crossT = tex(512, 512, (g, w, h) => { asphalt(g, w, h); g.fillStyle = '#d9d7cf'; for (let i = 24; i < 490; i += 34) { g.fillRect(i, 6, 17, 60); g.fillRect(i, 446, 17, 60); } for (let i = 92; i < 420; i += 34) { g.fillRect(6, i, 60, 17); g.fillRect(446, i, 60, 17); } noise(g, w, h, 5000, .15); });
const paveT = tex(256, 256, (g, w, h) => { g.fillStyle = '#b9ada0'; g.fillRect(0, 0, w, h); noise(g, w, h, 5000, .1); g.strokeStyle = '#8c8176'; g.lineWidth = 3; for (let i = 0; i <= 4; i++) { g.strokeRect(i * 64, -4, 0, 270); g.strokeRect(-4, i * 64, 270, 0); } });
const sandT = tex(256, 256, (g, w, h) => { g.fillStyle = '#dcc292'; g.fillRect(0, 0, w, h); noise(g, w, h, 9000, .1); });
const grassT = tex(256, 256, (g, w, h) => { g.fillStyle = '#5d7a3a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 7000; i++) { g.fillStyle = `hsl(${rr(75, 105)} ${rr(30, 50)}% ${rr(22, 40)}%)`; g.fillRect(rnd() * w, rnd() * h, 1.5, 4); } });
// Facades: each tile is 8 x 8 windows. Returns colour and lit-window maps that share a layout.
function facade(wall, glass, wx, wy, lit) {
  const cells = Array.from({ length: 64 }, () => rnd()), warm = Array.from({ length: 64 }, () => pick(['#ffd9a0', '#ffc67a', '#fff0d2', '#cfe6ff']));
  const d = em => (g, w, h) => { g.fillStyle = em ? '#000' : wall; g.fillRect(0, 0, w, h); if (!em) noise(g, w, h, 5000, .06); cells.forEach((c, i) => { const x = i % 8 * 64 + 32 - wx / 2, y = floor(i / 8) * 64 + 32 - wy / 2; if (em) { if (c < lit) { g.globalAlpha = .35 + c / lit * .65; g.fillStyle = warm[i]; g.fillRect(x + 2, y + 2, wx - 4, wy - 4); g.globalAlpha = 1; } } else { const l = g.createLinearGradient(x, y, x, y + wy); l.addColorStop(0, glass[0]); l.addColorStop(1, glass[1]); g.fillStyle = l; g.fillRect(x, y, wx, wy); g.fillStyle = '#0003'; g.fillRect(x, y, wx, 4); if (wall !== '#29363d') { g.fillStyle = '#ffffff55'; g.fillRect(x - 3, y + wy, wx + 6, 4); } } }); };
  return { map: tex(512, 512, d(false)), emissiveMap: tex(512, 512, d(true)) };
}
const shopT = em => tex(1024, 128, (g, w, h) => { seed = 99; g.fillStyle = em ? '#000' : '#4a4540'; g.fillRect(0, 0, w, h); for (let i = 0; i < 8; i++) { const x = i * 128, c = `hsl(${pick([5, 28, 45, 170, 190, 340])} 75% ${em ? 55 : 45}%)`; g.fillStyle = em ? '#ffdca655' : '#1b2a30'; g.fillRect(x + 6, 44, 116, 80); g.fillStyle = em ? '#ffe2b4' : '#26383f'; g.fillRect(x + 10, 50, 50, 70); g.fillStyle = c; g.fillRect(x + 4, 12, 120, 26); g.fillStyle = em ? '#fff' : '#fff6ea'; g.font = 'bold 20px sans-serif'; g.textAlign = 'center'; g.fillText(['CAFE SOL', 'SURF CO', 'DINER', 'TACOS', 'RECORDS', 'HOTEL', 'GELATO', 'ARCADE'][i], x + 64, 32); } });

/* ---------- city ---------- */
const N = 7, P = 120, RW = 20, SIZE = N * P, EDGE = 85, roadMats = [];
const std = o => new THREE.MeshStandardMaterial(o), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), ONE = V(1, 1, 1);
const place = (x, y, z, ry = 0, s = 1) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, ry), V(s, s, s));
function inst(geo, mat, list, cast = false, recv = true) { const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((x, i) => m.setMatrixAt(i, x)); m.castShadow = cast; m.receiveShadow = recv; m.frustumCulled = false; scene.add(m); return m; }
const flat = (w, d, uu = 1, vv = 1) => { const g = new THREE.PlaneGeometry(w, d).rotateX(-PI / 2), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * uu, u.getY(i) * vv); return g; };
const colliders = {}, trees = [], ramps = [], key = (x, z) => floor(x / P) + ',' + floor(z / P);
const addCol = (x, z, w, d) => (colliders[key(x, z)] ??= []).push([x - w / 2, z - d / 2, x + w / 2, z + d / 2]);
class Batch { constructor() { this.p = []; this.n = []; this.u = []; this.c = []; }
  box(x, y, z, w, h, d, col, us = 28, vs = us) { const c = C(col), hw = w / 2, hd = d / 2, o = floor(rnd() * 8) / 8;
    const f = (a, b, c1, d1, n, L, H) => { for (const [q, u, v] of [[a, 0, 0], [b, L, 0], [c1, L, H], [a, 0, 0], [c1, L, H], [d1, 0, H]]) { this.p.push(...q); this.n.push(...n); this.u.push(u / us + o, v / vs); this.c.push(c.r, c.g, c.b); } };
    const X0 = x - hw, X1 = x + hw, Z0 = z - hd, Z1 = z + hd, Y1 = y + h;
    f([X0, y, Z1], [X1, y, Z1], [X1, Y1, Z1], [X0, Y1, Z1], [0, 0, 1], w, h); f([X1, y, Z0], [X0, y, Z0], [X0, Y1, Z0], [X1, Y1, Z0], [0, 0, -1], w, h);
    f([X1, y, Z1], [X1, y, Z0], [X1, Y1, Z0], [X1, Y1, Z1], [1, 0, 0], d, h); f([X0, y, Z0], [X0, y, Z1], [X0, Y1, Z1], [X0, Y1, Z0], [-1, 0, 0], d, h);
    f([X0, Y1, Z1], [X1, Y1, Z1], [X1, Y1, Z0], [X0, Y1, Z0], [0, 1, 0], .01, .01); }
  mesh(mat) { const g = new THREE.BufferGeometry(); for (const [k, a, s] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.u, 2], ['color', this.c, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s)); const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; scene.add(m); } }
const lampPos = [], palmPos = [];
const water = std({ color: '#0f6f7d', roughness: .12, metalness: .25 });
function buildCity() {
  const wn = tex(256, 256, (g, w, h) => { const im = g.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = x / w * PI * 2, b = y / h * PI * 2, i = (y * w + x) * 4; im.data[i] = 128 + 28 * (sin(a * 3 + b * 2) + sin(a * 7 - b * 5) * .7 + sin(b * 11 + a) * .5); im.data[i + 1] = 128 + 28 * (cos(b * 4 - a * 2) + cos(a * 9 + b * 6) * .6); im.data[i + 2] = 255; im.data[i + 3] = 255; } g.putImageData(im, 0, 0); }, false);
  wn.repeat.set(260, 260); water.normalMap = wn; water.normalScale.set(.5, .5);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-PI / 2), water); sea.position.set(SIZE / 2, -1.2, SIZE / 2); scene.add(sea);
  const S = SIZE + EDGE * 2, isl = new THREE.Mesh(flat(S, S, S / 12, S / 12), std({ map: sandT, roughness: 1 })); isl.position.set(SIZE / 2, 0, SIZE / 2); isl.receiveShadow = true; scene.add(isl);
  const slope = new THREE.Mesh(new THREE.CylinderGeometry(S * .7071, S * .7071 + 36, 3, 4, 1, true).rotateY(PI / 4), std({ map: sandT, roughness: .9 })); slope.position.set(SIZE / 2, -1.5, SIZE / 2); scene.add(slope);
  const seg = [], cr = [], walk = [], park = [];
  const rm = std({ map: roadT, roughness: .8, envMapIntensity: .55 }), cm = std({ map: crossT, roughness: .8, envMapIntensity: .55 }); roadMats.push(rm, cm);
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { cr.push(place(i * P, .03, j * P)); if (j < N) seg.push(place(i * P, .03, j * P + P / 2)); if (i < N) seg.push(place(i * P + P / 2, .03, j * P, PI / 2)); }
  inst(flat(RW, P - RW, 1, 5), rm, seg); inst(flat(RW, RW), cm, cr);
  const glassy = facade('#29363d', ['#4f7f92', '#22424f'], 58, 54, .4), conc = facade('#c9bfb2', ['#5a7480', '#2a3c44'], 34, 40, .35), deco = facade('#f4ece0', ['#5d8790', '#2b4a52'], 44, 34, .45), brick = facade('#a3624a', ['#51656d', '#26343a'], 28, 42, .35);
  const mats = [[glassy, .18, .75], [conc, .75, .05], [deco, .7, 0], [brick, .85, 0]].map(([t, r, m]) => { const q = std({ ...t, roughness: r, metalness: m, vertexColors: true, emissive: '#fff', emissiveIntensity: 0 }); nightMats.push([q, 0, 1.5]); return q; });
  const bs = mats.map(() => new Batch()), roof = new Batch(), shops = new Batch(), neon = {};
  const neonB = c => neon[c] ??= new Batch();
  const PASTEL = ['#ffd2c2', '#c8efe4', '#fff0c4', '#ffc3cf', '#cfe4f7', '#ffe0b8', '#ffffff'];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const cx = i * P + P / 2, cz = j * P + P / 2, W = P - RW; walk.push(place(cx, .09, cz));
    const beach = i === N - 1, dc = hypot(i - 2.6, j - 3), isPark = (i === 4 && j === 3) || (i === 1 && j === 5) || (i === 5 && j === 0);
    for (let k = 0; k < 4; k++) for (let q = -1; q <= 1; q += 2) { const a = k * PI / 2, o = W / 2 - 1.6, s = q * 30; lampPos.push([cx + sin(a) * o + cos(a) * s, cz + cos(a) * o - sin(a) * s, a]); if (beach || isPark || rnd() < .55) { const t = q * 13; palmPos.push([cx + sin(a) * (o - .4) + cos(a) * t, cz + cos(a) * (o - .4) - sin(a) * t]); } }
    if (isPark) { park.push(place(cx, .2, cz)); for (let k = 0; k < 14; k++) palmPos.push([cx + rr(-38, 38), cz + rr(-38, 38)]); continue; }
    const n = beach ? 3 : dc < 2 ? 2 : pick([2, 3]), cell = 84 / n;
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      if (n === 3 && a === 1 && b === 1) continue;
      const x = cx - 42 + cell * (a + .5), z = cz - 42 + cell * (b + .5), w = cell - rr(1.5, 5), d = cell - rr(1.5, 5);
      const h = beach ? rr(12, 30) : dc < 1.6 ? rr(70, 165) : dc < 2.8 ? rr(30, 80) : rr(10, 28);
      const t = beach ? 2 : h > 60 ? (rnd() < .7 ? 0 : 1) : pick([1, 2, 3, 3, 2]), col = t === 2 ? pick(PASTEL) : t === 0 ? pick(['#ffffff', '#cfe6ee', '#e9d8c8']) : pick(['#ffffff', '#eadfce', '#f6d9c0']);
      addCol(x, z, w, d); shops.box(x, .18, z, w + .3, 4.6, d + .3, '#ffffff', 36, 4.6); bs[t].box(x, 4.7, z, w, h, d, col);
      if (h > 60) { bs[t].box(x, 4.7 + h, z, w * .72, h * .22, d * .72, col); roof.box(x, 4.7 + h * 1.22, z, .7, rr(8, 22), .7, '#777777'); neonB('#ff3a2a').box(x, 4.7 + h * 1.22 + 7, z, 1, .8, 1, '#ffffff'); }
      roof.box(x, 4.7 + h, z, w + .5, .9, d + .5, t === 0 ? '#3a4549' : col); if (h < 60) for (let k = 0; k < 3; k++) roof.box(x + rr(-.3, .3) * w, 5.4 + h, z + rr(-.3, .3) * d, rr(2, 5), rr(1.2, 3), rr(2, 5), '#8d8a84');
      if (beach || (t === 2 && rnd() < .5)) { const nc = pick(['#ff4f7b', '#2fe0d0', '#ffb43a', '#ff6a3a']); neonB(nc).box(x, 4.9 + h - 1.4, z, w + .7, .22, d + .7, '#ffffff'); neonB(nc).box(x, 5, z, w + 1.1, .2, d + 1.1, '#ffffff'); }
    }
  }
  bs.forEach((b, i) => b.mesh(mats[i])); roof.mesh(std({ vertexColors: true, roughness: .9 }));
  const sm = std({ map: shopT(false), emissiveMap: shopT(true), emissive: '#fff', emissiveIntensity: 0, roughness: .4 }); nightMats.push([sm, .12, .6]); shops.mesh(sm);
  for (const c in neon) { const m = std({ color: c, emissive: c, emissiveIntensity: 0 }); nightMats.push([m, .3, 4]); neon[c].mesh(m); }
  const wg = new THREE.BoxGeometry(P - RW, .18, P - RW); { const u = wg.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 14, u.getY(i) * 14); }
  inst(wg, std({ map: paveT, roughness: .9 }), walk); inst(flat(86, 86, 14, 14), std({ map: grassT, roughness: 1 }), park);
  // beach palms and ramps
  for (let k = 0; k < 70; k++) palmPos.push([SIZE + rr(18, 60), rr(-40, SIZE + 40)]); for (let k = 0; k < 60; k++) palmPos.push([rr(-60, SIZE), pick([-1, 1]) > 0 ? SIZE + rr(18, 60) : rr(-60, -18)]);
  const pg = [], bend = y => (y / 9) ** 2 * 1.3; const trunk = new THREE.CylinderGeometry(.16, .28, 9, 7, 8).translate(0, 4.5, 0); { const p = trunk.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + bend(p.getY(i))); trunk.computeVertexNormals(); }
  for (let k = 0; k < 12; k++) { const g = new THREE.PlaneGeometry(1.1, 4.4, 2, 5).rotateX(-PI / 2).translate(0, 0, 2.2), p = g.attributes.position, lift = k % 2 ? .95 : .4; for (let i = 0; i < p.count; i++) { const z = p.getZ(i), t = z / 4.4, s = abs(p.getX(i)); p.setX(i, p.getX(i) * sin(PI * min(1, t * .9 + .1)) * 1.1); p.setY(i, lift * z - .3 * z * z * (k % 2 ? 1 : .9) * .75 - s * .55); } g.rotateY(k / 12 * PI * 2).translate(1.3, 9, 0); g.computeVertexNormals(); pg.push(g); }
  const pl = palmPos.map(([x, z]) => { trees.push([x, z]); return place(x, .1, z, rr(0, 6.28), rr(.8, 1.25)); });
  inst(trunk, std({ color: '#8a7258', roughness: 1 }), pl, true); inst(mergeGeometries(pg), std({ color: '#4f7d35', roughness: .75, side: THREE.DoubleSide }), pl, true);
  const pole = mergeGeometries([new THREE.CylinderGeometry(.07, .11, 7.5, 6).translate(0, 3.75, 0), new THREE.BoxGeometry(.09, .09, 2.8).translate(0, 7.4, 1.3)]), ll = lampPos.map(([x, z, a]) => place(x, .15, z, a));
  inst(pole, std({ color: '#4b5356', roughness: .5, metalness: .6 }), ll, true); const lm = std({ color: '#fff2d8', emissive: '#ffd79a', emissiveIntensity: 0 }); nightMats.push([lm, 0, 7]); inst(new THREE.BoxGeometry(.34, .1, .9).translate(0, 7.33, 2.5), lm, ll);
  const pool = tex(128, 128, g => { const l = g.createRadialGradient(64, 64, 4, 64, 64, 64); l.addColorStop(0, '#ffcf8c'); l.addColorStop(.5, '#7a5a30'); l.addColorStop(1, '#000'); g.fillStyle = l; g.fillRect(0, 0, 128, 128); });
  poolMat = new THREE.MeshBasicMaterial({ map: pool, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, fog: false }); inst(flat(19, 19).translate(0, .22, 3.6), poolMat, lampPos.map(([x, z, a]) => place(x, 0, z, a)), false, false);
  // traffic lights
  const tp = [], ns = [], ew = []; for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) for (let d = 0; d < 4; d++) { const a = d * PI / 2, fx = sin(a), fz = cos(a), x = i * P + fx * 11 - cos(a) * 10.8, z = j * P + fz * 11 + sin(a) * 10.8; tp.push(place(x, 0, z, a)); (d % 2 ? ew : ns).push(place(x, 0, z, a)); }
  inst(mergeGeometries([new THREE.CylinderGeometry(.09, .12, 6, 6).translate(0, 3, 0), new THREE.BoxGeometry(5.6, .1, .1).translate(2.8, 5.9, 0), new THREE.BoxGeometry(.4, 1.1, .3).translate(4.6, 5.6, .05)]), std({ color: '#2e3537', roughness: .6 }), tp, true);
  for (const [l, k] of [[ns, 0], [ew, 1]]) { sig[k] = std({ color: '#111', emissive: '#f00', emissiveIntensity: 5 }); inst(new THREE.SphereGeometry(.17, 8, 6).translate(4.6, 5.6, -.12), sig[k], l); }
  // stunt ramps on the beach and in parks
  const rg = new THREE.BufferGeometry(), pv = [], RL = 14, RWd = 7, RH = 2.6; for (let k = 0; k < 10; k++) { const a = k / 10, b = (k + 1) / 10, y0 = RH * a * a, y1 = RH * b * b, z0 = a * RL, z1 = b * RL, w = RWd / 2; pv.push(-w, y0, z0, -w, y1, z1, w, y1, z1, -w, y0, z0, w, y1, z1, w, y0, z0, w, 0, z0, w, y0, z0, w, y1, z1, w, 0, z0, w, y1, z1, w, 0, z1, -w, 0, z0, -w, y1, z1, -w, y0, z0, -w, 0, z0, -w, 0, z1, -w, y1, z1); } pv.push(-3.5, 0, RL, 3.5, 0, RL, 3.5, RH, RL, -3.5, 0, RL, 3.5, RH, RL, -3.5, RH, RL); rg.setAttribute('position', new THREE.Float32BufferAttribute(pv, 3)); rg.computeVertexNormals();
  for (const [x, z, a] of [[SIZE + 32, 180, 0], [SIZE + 32, 420, PI], [SIZE + 32, 640, 0], [300, SIZE + 34, PI / 2], [560, -36, -PI / 2], [-36, 400, 0]]) { const m = new THREE.Mesh(rg, std({ color: '#ff7a4a', roughness: .6, side: THREE.DoubleSide })); m.position.set(x, .02, z); m.rotation.y = a; m.castShadow = m.receiveShadow = true; scene.add(m); ramps.push([x, z, a, RL, RWd, RH]); }
  for (let i = trees.length; i--;) if (ramps.some(r => hypot(r[0] - trees[i][0], r[1] - trees[i][1]) < 20)) trees.splice(i, 1);
  // far skyline across the bay
  const far = new Batch(); for (let k = 0; k < 90; k++) { const a = rnd() * PI * 2, R = rr(1500, 1800); far.box(SIZE / 2 + cos(a) * R, -2, SIZE / 2 + sin(a) * R, rr(30, 90), rr(20, 150), rr(30, 90), '#8fa0a8'); } far.mesh(mats[1]);
}
let poolMat; const sig = [];
function rampH(x, z) { for (const [rx, rz, a, L, W, H] of ramps) { const dx = x - rx, dz = z - rz, l = dx * sin(a) + dz * cos(a), s = dx * cos(a) - dz * sin(a); if (l > 0 && l < L && abs(s) < W / 2) return H * (l / L) ** 2; } return 0; }
function onRoad(x, z) { const h = RW / 2, a = abs(x - Math.round(x / P) * P), b = abs(z - Math.round(z / P) * P), inn = x > -h && x < SIZE + h && z > -h && z < SIZE + h; return inn && (a < h || b < h); }
function groundH(x, z) { const r = rampH(x, z); if (r) return r; return x > 0 && z > 0 && x < SIZE && z < SIZE && !onRoad(x, z) ? .18 : .03; }

/* ---------- cars: lofted bodies with real wheel arches ---------- */
const spl = p => z => { const n = p.length; if (z <= p[0][0]) return p[0][1]; if (z >= p[n - 1][0]) return p[n - 1][1]; let i = 0; while (z > p[i + 1][0]) i++; const m = k => { const a = max(k - 1, 0), b = min(k + 1, n - 1); return (p[b][1] - p[a][1]) / (p[b][0] - p[a][0]); }, h = p[i + 1][0] - p[i][0], t = (z - p[i][0]) / h, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h * m(i) + (3 * t2 - 2 * t3) * p[i + 1][1] + (t3 - t2) * h * m(i + 1); };
const SPEC = {
  super: { L: 4.72, w: 1.0, r: .352, ax: 1.39 }, gt: { L: 4.6, w: .95, r: .352, ax: 1.23 }, truck: { L: 5.34, w: 1.13, r: .48, ax: 1.722, tall: .62, track: 1 },
  muscle: { L: 4.8, w: .98, r: .36, ax: 1.42, base: .2, top: [[-2.4, .88], [-2.2, 1], [-1.4, 1.03], [0, .96], [.8, .98], [1.9, .93], [2.3, .84], [2.4, .7]], roof: [[-1.8, 1.01], [-.95, 1.31], [-.2, 1.38], [.2, 1.35], [.98, .97]], wing: .1, scoop: 1 },
  coupe: { L: 4.55, w: .96, r: .35, ax: 1.3, base: .18, top: [[-2.27, .84], [-2.1, .95], [-1.3, 1], [0, .9], [.9, .88], [1.7, .76], [2.15, .62], [2.27, .48]], roof: [[-2, .95], [-1.1, 1.2], [-.2, 1.3], [.2, 1.27], [1.1, .86]] },
  sedan: { L: 4.7, w: .92, r: .33, ax: 1.4, base: .2, top: [[-2.35, .82], [-2.2, .97], [-1.5, 1], [0, .93], [1, .93], [1.9, .83], [2.25, .72], [2.35, .56]], roof: [[-1.85, .97], [-1.05, 1.36], [-.2, 1.45], [.3, 1.41], [1.2, .92]] },
  suv: { L: 4.85, w: .99, r: .41, ax: 1.45, base: .3, top: [[-2.42, .98], [-2.3, 1.12], [0, 1.1], [1.1, 1.14], [2.05, 1.08], [2.35, .96], [2.42, .74]], roof: [[-2.33, 1.12], [-2.08, 1.68], [-1, 1.8], [.2, 1.77], [1.1, 1.13]] } };
const geoCache = {};
function grid(rows, cls) { const R = rows[0].length, pos = rows.flat(2), out = {}; const full = new THREE.BufferGeometry(); full.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); const all = []; for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < R - 1; j++) { const a = i * R + j, b = a + 1, c = a + R, d = c + 1, q = [a, b, d, a, d, c]; all.push(...q); (out[cls(i, j)] ??= []).push(...q); } full.setIndex(all); full.computeVertexNormals(); for (const k in out) { const g = full.clone(); g.setIndex(out[k]); out[k] = g; } return out; }
const bx = (w, h, d, x, y, z, ry = 0) => new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y, z);
function carGeo(type) {
  if (geoCache[type]) return geoCache[type]; const s = SPEC[type], H = s.L / 2, top = spl(s.top), roof = spl(s.roof), wid = spl([[-H, s.w * .86], [-H + .25, s.w * .96], [-s.ax, s.w], [0, s.w * .96], [s.ax, s.w * .99], [H - .3, s.w * .88], [H, s.w * .72]]);
  const bot = z => { let b = s.base + .1 * max(0, abs(z) - H + .4); for (const a of [-s.ax, s.ax]) { const R = s.r + .07, d = z - a; if (abs(d) < R) b = max(b, s.r + sqrt(R * R - d * d)); } return b; };
  const NS = 104, rows = []; for (let i = 0; i <= NS; i++) { const z = -H + s.L * i / NS, w = wid(z), t = top(z), b = min(bot(z), t - .06), half = [[w * .88, b], [w * .975, b + .03], [w, lerp(b, t, .4)], [w * .965, lerp(b, t, .62)], [w * .975, lerp(b, t, .8)], [w * .92, t - .025], [w * .78, t], [w * .4, t + .025]]; rows.push([...half.map(([x, y]) => [x, y, z]), [0, t + .03, z], ...half.slice().reverse().map(([x, y]) => [-x, y, z]), [half[0][0], b, z]]); }
  const body = grid(rows, () => 'a').a, caps = []; for (const [row, f] of [[rows[0], 1], [rows[NS], 0]]) { const p = [], z = row[0][2], cy = (row[0][1] + row[8][1]) / 2; for (let j = 0; j < row.length - 1; j++) p.push(...(f ? [0, cy, z, ...row[j + 1], ...row[j]] : [0, cy, z, ...row[j], ...row[j + 1]])); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); caps.push(g); }
  const z0 = s.roof[0][0], z1 = s.roof.at(-1)[0], gr = [], NG = 48, zs = []; for (let i = 0; i <= NG; i++) { const z = lerp(z0, z1, i / NG), b = top(z) - .03, y = max(roof(z), b + .01), wb = wid(z) * .87, k = clamp((y - b) / .4, 0, 1), wr = lerp(wb, wb * .8, k); zs.push(z); const half = [[wb, b], [lerp(wb, wr, .55), lerp(b, y, .6)], [wr, y - .05 * k], [wr * .9, y], [wr * .5, y + .02 * k]]; gr.push([...half.map(([x, y]) => [x, y, z]), [0, y + .025 * k, z], ...half.slice().reverse().map(([x, y]) => [-x, y, z])]); }
  const rA = s.roof[1][0], rB = s.roof.at(-2)[0], pB = lerp(rA, rB, type === 'suv' ? .55 : .35), cab = grid(gr, (i, j) => { const z = zs[i]; if (j >= 2 && j <= 7) return z > rA && z < rB + .08 ? 'p' : 'g'; if (abs(z - pB) < .07 || z < rA - .35) return 'p'; return 'g'; });
  const paint = mergeGeometries([body.toNonIndexed(), ...caps, cab.p.toNonIndexed(), ...(s.scoop ? [bx(.62, .09, .9, 0, top(1.2) + .05, 1.2).toNonIndexed()] : []), ...[-1, 1].map(q => bx(.2, .13, .16, q * (s.w + .04), top(.75) + .08, .72).toNonIndexed())].map(g => { g.deleteAttribute('uv'); return g; }));
  const fw = wid(H), ty = top(-H), hy = top(H), blk = [bx(s.w * 1.3, .5, s.L - .5, 0, s.base + .28, 0), bx(fw * 1.25, .17, .08, 0, hy - .27, H), bx(fw * 2.15, .05, .35, 0, s.base + .02, H - .12), bx(s.w * 1.6, .16, .12, 0, s.base + .16, -H + .01), ...[-1, 1].map(q => bx(.05, .1, s.ax * 2 - s.r * 2 - .2, q * (s.w * .955), s.base + .04, 0)), bx(.5, .13, .03, 0, ty - .22, -H - .02)];
  if (s.wing) { blk.push(bx(s.w * 1.75, .04, .34, 0, 1 + s.wing, -H + .2)); for (const q of [-1, 1]) blk.push(bx(.05, s.wing, .2, q * .55, 1 + s.wing / 2, -H + .22)); }
  for (const q of [-1, 1]) blk.push(new THREE.CylinderGeometry(.055, .055, .16, 10).rotateX(PI / 2).translate(q * .5, s.base + .12, -H - .02));
  const hd = [-1, 1].map(q => bx(.4, .085, .16, q * fw * .74, hy - .09, H - .06, q * .42)), tl = [...[-1, 1].map(q => bx(.46, .09, .06, q * s.w * .57, ty - .09, -H)), ...(type === 'super' || type === 'coupe' ? [bx(s.w * 1.2, .03, .05, 0, ty - .09, -H)] : [])];
  const tyre = new THREE.LatheGeometry([[s.r * .68, -.13], [s.r * .93, -.135], [s.r, -.1], [s.r, .1], [s.r * .93, .135], [s.r * .68, .13]].map(([x, y]) => new THREE.Vector2(x, y)), 28).rotateZ(PI / 2);
  const rim = [new THREE.CylinderGeometry(s.r * .7, s.r * .7, .2, 24, 1, true).rotateZ(PI / 2), new THREE.CylinderGeometry(.06, .06, .25, 10).rotateZ(PI / 2)]; for (const f of [-.105, .105]) for (let k = 0; k < 10; k++) rim.push(new THREE.BoxGeometry(.03, s.r * .66, .035).translate(f, s.r * .36, 0).rotateX(k * PI / 5 + (k % 2 ? .12 : 0))); const disc = new THREE.CylinderGeometry(s.r * .5, s.r * .5, .05, 20).rotateZ(PI / 2);
  return geoCache[type] = { s, paint, glass: cab.g, black: mergeGeometries(blk), head: mergeGeometries(hd), tail: mergeGeometries(tl), tyre, rim: mergeGeometries(rim), disc, wx: s.w - .15 };
}
const mGlass = new THREE.MeshPhysicalMaterial({ color: '#0a1114', roughness: .04, metalness: .3, clearcoat: 1 }), mBlk = std({ color: '#111314', roughness: .55 }), mTyre = std({ color: '#17181a', roughness: .9 }), mRim = std({ color: '#c3c8cc', roughness: .25, metalness: .95, side: THREE.DoubleSide }), mDisc = std({ color: '#777', metalness: .9, roughness: .4 }), mHead = std({ color: '#fff', emissive: '#e8f1ff', emissiveIntensity: 1 }), mTail = std({ color: '#7a0b08', emissive: '#ff1a10', emissiveIntensity: .8 });
nightMats.push([mHead, .8, 7], [mTail, .5, 3]); const paints = {};
const paintMat = c => paints[c] ??= carPaint(c);
// Detailed cars: one full-detail copy for the player, a lighter one for rivals.
const HERO = { super: { build: buildSupercar, W: SUPER_WHEEL, rim: 'rim', caliper: 'caliper', geo: {} }, gt: { build: buildGT, W: GT_WHEEL, rim: 'rimSatin', caliper: 'caliperY', geo: {} }, truck: { build: buildTruck, W: TRUCK_WHEEL, rim: 'rimB', caliper: 'black', geo: {} } }, SM = supercarMaterials(); nightMats.push([SM.drl, 2.2, 6], [SM.tail, 1.1, 2.2], [SM.tailglow, .35, 1], [SM.amber, .9, 2.4], [SM.screen, .4, 1.2]);
const blobT = tex(128, 256, (g, w, h) => { const d = g.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = max(0, abs(x / w * 2 - 1) - .52) / .48, b = max(0, abs(y / h * 2 - 1) - .72) / .28; d.data[(y * w + x) * 4 + 3] = 235 * max(0, 1 - hypot(a, b)) ** 1.5; } g.putImageData(d, 0, 0); }), blobM = new THREE.MeshBasicMaterial({ map: blobT, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6 }), blobG = new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2);
function blob(G, s) { const m = new THREE.Mesh(blobG, blobM); m.scale.set(s.w * 2.55, 1, s.L * 1.12); m.position.y = .012; m.renderOrder = -1; G.add(m); }
function makeHero(type, color, own) {
  const H = HERO[type], g = H.geo[own ? 1 : 0] ??= H.build(own ? 1 : .34), G = new THREE.Group(), B = new THREE.Group(), tm = own ? SM.tail.clone() : SM.tail; let body, tail; G.add(B); blob(G, SPEC[type]);
  for (const k in g.geos) { const m = new THREE.Mesh(g.geos[k], k === 'paint' ? paintMat(color) : k === 'tail' ? tm : SM[k]); m.castShadow = k === 'paint' || k === 'black' || k === 'glass'; m.receiveShadow = k !== 'lens'; if (k === 'paint') body = m; if (k === 'tail') tail = m; B.add(m); }
  const wheels = []; for (const e of ['front', 'rear']) for (const q of [1, -1]) { const W = H.W[e], p = g.wheels[e], h = new THREE.Group(), w = new THREE.Group(), add = (k, mat, to) => { const m = new THREE.Mesh(p[k] ?? p.extra[k], SM[mat]); m.castShadow = k === 'tyre'; m.receiveShadow = true; to.add(m); return m; }; add('tyre', 'tyre', w); add('barrel', H.rim, w); add('spokes', H.rim, w); if (own) { add('hub', H.rim, w); add('disc', 'disc', w); } for (const k in p.extra) add(k, k, w); add('caliper', H.caliper, h).rotation.x = e === 'front' ? 0 : PI; h.add(w); h.position.set(q * W.x, W.r, W.z); h.scale.x = q; G.add(h); wheels.push({ h, w, f: e === 'front' ? 1 : -1 }); }
  scene.add(G); return { G, B, body, tail, wheels, r: H.W.rear.r, type, spec: SPEC[type] };
}
function makeCar(type, color, own) {
  if (HERO[type]) return makeHero(type, color, own);
  const g = carGeo(type), G = new THREE.Group(), B = new THREE.Group(), add = (geo, mat, sh) => { const m = new THREE.Mesh(geo, mat); m.castShadow = !!sh; m.receiveShadow = !!sh; B.add(m); return m; }; G.add(B);
  const body = add(g.paint, paintMat(color), 1); blob(G, g.s); add(g.glass, mGlass, 1); add(g.black, mBlk); add(g.head, mHead); const tail = add(g.tail, own ? mTail.clone() : mTail);
  const wheels = []; for (const f of [1, -1]) for (const q of [1, -1]) { const h = new THREE.Group(), w = new THREE.Group(); w.add(new THREE.Mesh(g.tyre, mTyre), new THREE.Mesh(g.rim, mRim)); if (own) w.add(new THREE.Mesh(g.disc, mDisc)); w.children[0].castShadow = true; h.add(w); h.position.set(q * g.wx, g.s.r, f * g.s.ax); G.add(h); wheels.push({ h, w, f }); }
  scene.add(G); return { G, B, body, tail, wheels, r: g.s.r, type, spec: g.s };
}

/* ---------- player car data ---------- */
const CARS = [
  { n: 'Toro V12', type: 'super', m: 1420, P: 455e3, mu: 1.32, top: 325, F: 1.02 }, { n: 'Bronzer 427', type: 'muscle', m: 1720, P: 390e3, mu: 1.08, top: 275, F: .92 },
  { n: 'Kaido RS', type: 'gt', m: 1435, P: 386e3, mu: 1.36, top: 312, F: 1 }, { n: 'Mesa Trail', type: 'suv', m: 2250, P: 330e3, mu: 1.02, top: 235, F: .78 },
  { n: 'Summit EV', type: 'truck', m: 4103, P: 746e3, mu: 1.05, top: 171, F: .98, ev: 1 } ];
const COLORS = ['#d3200f', '#f2a30f', '#0f7f86', '#f2f0ea', '#101418', '#1c4fc4', '#e8557e', '#ff6200'];
let save = { cash: 0, car: 0, col: 7 }; try { save = { ...save, ...JSON.parse(localStorage.palmera || '{}') }; } catch { } if (save.v !== 3) { save.v = 3; save.car = 4; save.col = 3; } // first visit after the new car arrived: show it off
const store = () => { try { localStorage.palmera = JSON.stringify(save); } catch { } };
const me = { x: SIZE, z: 330, yaw: 0, vx: 0, vz: 0, w: 0, steer: 0, y: 0, vy: 0, rpm: 900, gear: 1, slip: 0, roll: 0, pitch: 0, me: true, m: 1, air: 0, shift: 0 }; let car;
function setCar() { car?.G.removeFromParent(); const c = CARS[save.car] ?? CARS[0]; car = makeCar(c.type, COLORS[save.col] ?? COLORS[0], true); me.c = c; me.spec = car.spec; }

/* ---------- input ---------- */
const K = {}; let look = 0, lookT = 0, drag = null, camMode = 0, state = 'menu', muted = false;
addEventListener('keydown', e => { if (/Arrow|Space/.test(e.code) && state === 'play') e.preventDefault(); if (!e.repeat) { K[e.code] = 1; tap(e.code); } }); addEventListener('keyup', e => K[e.code] = 0); addEventListener('blur', () => { for (const k in K) K[k] = 0; });
renderer.domElement.addEventListener('pointerdown', e => drag = e.clientX); addEventListener('pointermove', e => { if (drag != null) { look -= (e.clientX - drag) * .006; drag = e.clientX; lookT = 2; } }); addEventListener('pointerup', () => drag = null);
document.querySelectorAll('#touch button').forEach(b => { const k = b.dataset.k; if (!k) { b.onclick = () => tap(b.dataset.tap); return; } b.onpointerdown = e => { e.preventDefault(); K[k] = 1; }; b.onpointerup = b.onpointerleave = b.onpointercancel = () => K[k] = 0; });
function tap(k) {
  if (state !== 'play') return; if (k === 'KeyC') camMode = (camMode + 1) % 3; if (k === 'KeyT') { tod = [6.8, 12.5, 17.35, 21.5].find(h => h > tod + .3) ?? 6.8; setTime(); } if (k === 'KeyV') rainOn = !rainOn;
  if (k === 'KeyR') respawn(); if (k === 'KeyG' || k === 'Escape') openMenu(); if (k === 'KeyM') { muted = !muted; if (A) A.out.gain.value = muted ? 0 : .5; } if (k === 'KeyE' && nearRace >= 0 && !race) startRace(nearRace); }
function controls() { let t = K.KeyW || K.ArrowUp ? 1 : 0, b = K.KeyS || K.ArrowDown ? 1 : 0, s = (K.KeyA || K.ArrowLeft ? 1 : 0) - (K.KeyD || K.ArrowRight ? 1 : 0), h = K.Space ? 1 : 0; const p = navigator.getGamepads?.()[0]; if (p) { t = max(t, p.buttons[7]?.value || 0); b = max(b, p.buttons[6]?.value || 0); if (abs(p.axes[0]) > .12) s = -p.axes[0]; h = h || p.buttons[0]?.pressed ? 1 : 0; } return { t, b, s, h }; }

/* ---------- player physics: bicycle model with load transfer and a friction circle ---------- */
const GR = [0, .13, .22, .33, .46, .62, .82, 1.04];
function physics(dt, I) {
  const c = me.c, g = 9.81, L = me.spec.ax * 2, a = L * .5, b = L * .5, road = onRoad(me.x, me.z) || (me.x > 0 && me.x < SIZE && me.z > 0 && me.z < SIZE), mu = c.mu * (road ? 1 : .62) * lerp(1, .72, rain), fx = sin(me.yaw), fz = cos(me.yaw), lx = fz, lz = -fx;
  let vf = me.vx * fx + me.vz * fz, vl = me.vx * lx + me.vz * lz; const sp = hypot(vf, vl), beta = sp > 4 && vf > 0 ? atan2(vl, vf) : 0, mxs = lerp(.62, .085, clamp(sp / 62, 0, 1) ** .55);
  me.steer = damp(me.steer, clamp(I.s * mxs + clamp(beta, -.6, .6) * (abs(beta) > .06 ? .75 : .2), -.65, .65), I.s ? 7 : 11, dt); me.beta = beta;
  let th = I.t, br = I.b, rev = false; if (vf < 1 && I.b && !I.t) { th = I.b * .5; br = 0; rev = true; } else if (vf < -1 && I.t) { br = 1; th = 0; }
  if (me.shift > 0) { me.shift -= dt; th *= .25; }
  const ground = me.air < .02, tilt = clamp(me.ax || 0, -9, 9) * .05, NF = c.m * g * (.5 - tilt * .35) + sp * sp * .5, NR = c.m * g * (.5 + tilt * .35) + sp * sp * .7;
  if (ground) {
    const drv = th * min(c.F * c.m * g, c.P / max(abs(vf), 6)) * (rev ? -1 : 1) * (vf < -12 && rev ? 0 : 1), drag = .5 * 1.2 * (c.P * 2 / (1.2 * (c.top / 3.6) ** 3)) * sp * vf + c.m * g * ((road ? .012 : .055) + (th ? 0 : .085)) * clamp(vf, -1, 1), brk = br * mu * c.m * g * 1.02 * clamp(vf, -1, 1);
    const tire = (s, B) => sin(1.45 * Math.atan(B * s)), av = max(abs(vf), 2.5), sF = atan2(vl + me.w * a, av) - me.steer * sign(vf || 1), sR = atan2(vl - me.w * b, av);
    let rx = drv + -brk * .4 - (I.h ? mu * NR * .55 * clamp(vf, -1, 1) : 0); const rMax = mu * NR; rx = clamp(rx, -rMax, (c.ev ? mu * c.m * g : rMax) * .98); const circ = sqrt(max(.12, 1 - (rx * (c.ev ? .5 : 1) / rMax) ** 2 * .72)), FF = -mu * NF * tire(sF, 9), FR = -mu * NR * 1.06 * tire(sR, 10) * circ * (I.h ? .5 : 1);
    const FX = rx - brk * .6 - drag - FF * sin(me.steer) * .55, FY = FF * cos(me.steer) + FR; me.ax = damp(me.ax || 0, FX / c.m, 8, dt); me.ay = damp(me.ay || 0, FY / c.m, 8, dt);
    me.vx += (fx * FX + lx * FY) / c.m * dt; me.vz += (fz * FX + lz * FY) / c.m * dt; me.w += (a * FF * cos(me.steer) - b * FR) / (c.m * 1.55) * dt; me.w *= 1 - .9 * dt;
    vf = me.vx * fx + me.vz * fz; vl = me.vx * lx + me.vz * lz; if (sp < 5) { const k = clamp((5 - sp) / 4, 0, 1); me.w = lerp(me.w, vf * Math.tan(me.steer) / L, k); vl *= 1 - k * min(1, 9 * dt); if (!th && sp < .5) vf *= 1 - min(1, 6 * dt); me.vx = fx * vf + lx * vl; me.vz = fz * vf + lz * vl; }
    me.slip = max(abs(sR) * clamp(sp / 8, 0, 1), I.h && sp > 5 ? .5 : 0, br > .8 && sp > 14 ? .22 : 0, th > .9 && vf > .5 && vf < 9 && !rev && c.F > .85 ? .3 : 0);
  } else me.slip = 0;
  me.vf = vf; me.yaw += me.w * dt; const nx = me.x + me.vx * dt, nz = me.z + me.vz * dt, h = groundH(nx, nz);
  if (h - me.y > .7) { me.vx *= -.3; me.vz *= -.3; crash(sp * .6); } else { me.x = nx; me.z = nz; const onR = rampH(nx, nz) > 0; if (h >= me.y) { if (me.vy < -5) { crash(-me.vy); } me.vy = onR ? clamp((h - me.y) / dt, 0, 14) : 0; me.y = onR ? h : damp(me.y, h + .001, 22, dt); me.air = 0; } else if (me.vy > .5 || me.y - h > .22) { me.vy -= g * 1.15 * dt; me.y = max(h, me.y + me.vy * dt); me.air += dt; if (me.y <= h) { if (me.air > .5) { award(floor(me.air * 400), 'Big air'); crash(4); } me.air = 0; me.vy = 0; } } else { me.y = damp(me.y, h, 22, dt); me.vy = 0; me.air = 0; } }
  // gearbox drives the rev counter and the engine note
  const f = abs(vf) * 3.6 / c.top; if (c.ev) { me.gear = 1; me.shift = 0; me.rev = rev; me.rpm = damp(me.rpm, 300 + 7200 * min(f, 1.02), 14, dt); return; } // one gear, instant torque
  if (me.shift <= 0) { if (f > GR[me.gear] * .98 && me.gear < 7 && !rev) { me.gear++; me.shift = .16; } else if (me.gear > 1 && f < GR[me.gear - 1] * .72) me.gear--; } me.rev = rev; const tr = 950 + 6900 * clamp(f / GR[me.gear], 0, 1.02) + (sp < 6 ? th * 2600 : 0); me.rpm = damp(me.rpm, tr, 14, dt);
}
/* ---------- collisions ---------- */
function boxesNear(x, z) { const o = [], i = floor(x / P), j = floor(z / P); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = colliders[(i + a) + ',' + (j + b)]; if (l) o.push(...l); } return o; }
function hitWorld(o, spec, onHit) {
  const fx = sin(o.yaw), fz = cos(o.yaw), R = spec.w * .95, inC = o.x > -20 && o.x < SIZE + 20 && o.z > -20 && o.z < SIZE + 20;
  const push = (px, pz, nx, nz, pen, off) => { o.x += nx * pen; o.z += nz * pen; const vn = o.vx * nx + o.vz * nz; if (vn < 0) { const tx = -nz, tz = nx, vt = o.vx * tx + o.vz * tz; o.vx = tx * vt * .96 - nx * vn * .22; o.vz = tz * vt * .96 - nz * vn * .22; o.w = (o.w || 0) + clamp(off * (nx * fz - nz * fx) * -vn * .11, -3, 3); onHit?.(-vn); } };
  const bs = inC ? boxesNear(o.x, o.z) : []; for (const k of [spec.L / 2 - R, 0, R - spec.L / 2]) { const px = o.x + fx * k, pz = o.z + fz * k; for (const [x0, z0, x1, z1] of bs) { const qx = clamp(px, x0, x1), qz = clamp(pz, z0, z1), dx = px - qx, dz = pz - qz, d2 = dx * dx + dz * dz; if (d2 < R * R) { if (d2 > 1e-6) { const d = sqrt(d2); push(px, pz, dx / d, dz / d, R - d, k); } else { const m = [[px - x0, -1, 0], [x1 - px, 1, 0], [pz - z0, 0, -1], [z1 - pz, 0, 1]].sort((a, b) => a[0] - b[0])[0]; push(px, pz, m[1], m[2], m[0] + R, k); } } } if (o.me) for (const [tx, tz] of trees) { const dx = px - tx, dz = pz - tz, d2 = dx * dx + dz * dz, r = R + .22; if (d2 < r * r) { const d = sqrt(d2) || 1; push(px, pz, dx / d, dz / d, r - d, k); } } }
}
function hitCars(a, b, sa, sb) { const dx = b.x - a.x, dz = b.z - a.z; if (dx * dx + dz * dz > 30) return 0; let imp = 0; const ra = sa.w, rb = sb.w; for (const i of [1, 0, -1]) for (const j of [1, 0, -1]) { const ka = i * (sa.L / 2 - ra), kb = j * (sb.L / 2 - rb), ax = a.x + sin(a.yaw) * ka, az = a.z + cos(a.yaw) * ka, bx = b.x + sin(b.yaw) * kb, bz = b.z + cos(b.yaw) * kb, ex = bx - ax, ez = bz - az, d = hypot(ex, ez) || .01, pen = ra + rb - d; if (pen > 0) { const nx = ex / d, nz = ez / d; a.x -= nx * pen * .5; a.z -= nz * pen * .5; b.x += nx * pen * .5; b.z += nz * pen * .5; const rv = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz; if (rv < 0) { const J = -rv * .62; for (const [o, s, k] of [[a, -1, ka], [b, 1, kb]]) { o.vx += s * nx * J; o.vz += s * nz * J; if (!o.me) { o.kx += s * nx * J; o.kz += s * nz * J; } o.w = (o.w || 0) + clamp(s * J * k * (nx * cos(o.yaw) - nz * sin(o.yaw)) * .1, -2.5, 2.5); } imp = max(imp, -rv); } } } return imp; }

/* ---------- AI: traffic, police, racers ---------- */
const DX = [0, 1, 0, -1], DZ = [1, 0, -1, 0], ai = []; const okNode = (i, j) => i >= 0 && j >= 0 && i <= N && j <= N;
function newAI(kind, type, color) { const v = makeCar(type, color); const o = { kind, ...v, x: 0, z: 0, y: .03, yaw: 0, v: 0, vx: 0, vz: 0, kx: 0, kz: 0, w: 0, spec: v.spec, stun: 0, spin: 0 }; ai.push(o);
  if (kind === 'cop') { o.lr = new THREE.Mesh(bx(.5, .12, .2, .32, 1.52, -.1), std({ color: '#400', emissive: '#ff1010' })); o.lb = new THREE.Mesh(bx(.5, .12, .2, -.32, 1.52, -.1), std({ color: '#004', emissive: '#2050ff' })); o.B.add(o.lr, o.lb, new THREE.Mesh(mergeGeometries([bx(.02, .42, 1.7, .9, .68, -.1), bx(.02, .42, 1.7, -.9, .68, -.1)]), std({ color: '#f4f4f0', roughness: .4 }))); }
  if (kind === 'taxi') o.B.add(new THREE.Mesh(bx(.6, .18, .25, 0, 1.55, -.1), std({ color: '#fff3c4', emissive: '#ffcf5a', emissiveIntensity: .7 }))); return o; }
function lane(o) { const rx = -DZ[o.d], rz = DX[o.d]; o.ex = (o.i + DX[o.d]) * P - DX[o.d] * 14 + rx * o.o; o.ez = (o.j + DZ[o.d]) * P - DZ[o.d] * 14 + rz * o.o; o.sx = o.i * P + DX[o.d] * 12 + rx * o.o; o.sz = o.j * P + DZ[o.d] * 12 + rz * o.o; }
function putTraffic(o, near) { for (let t = 0; t < 40; t++) { o.i = floor(Math.random() * (N + 1)); o.j = floor(Math.random() * (N + 1)); o.d = floor(Math.random() * 4); if (!okNode(o.i + DX[o.d], o.j + DZ[o.d])) continue; o.o = Math.random() < .5 ? 2.6 : 7; lane(o); const f = Math.random(); o.x = lerp(o.sx, o.ex, f); o.z = lerp(o.sz, o.ez, f); const d = hypot(o.x - me.x, o.z - me.z); if (d < (near ? 60 : 130) || d > 420 || ai.some(q => q !== o && hypot(q.x - o.x, q.z - o.z) < 9)) continue; o.yaw = o.d * PI / 2; o.phase = 1; o.kx = o.kz = o.w = 0; o.v = 10; o.stun = 0; return; } }
function driveTo(o, tx, tz, vt, dt, acc = 8, turn = 2.2) { const e = wrap(atan2(tx - o.x, tz - o.z) - o.yaw); if (o.stun > 0) { o.stun -= dt; o.v *= 1 - 1.5 * dt; } else { o.yaw += clamp(e * 4, -turn, turn) * dt * clamp(abs(o.v) / 5, 0, 1); const t = abs(e) > .7 ? min(vt, 9) : vt; o.v += clamp(t - o.v, -13 * dt, acc * dt); } o.st = clamp(e, -.5, .5); return e; }
let clock = 0; const signal = d => { const t = clock % 20; return d % 2 === 0 ? t < 8.5 : t > 10 && t < 18.5; };
function ahead(o, range) { const fx = sin(o.yaw), fz = cos(o.yaw); let best = range; const chk = q => { const dx = q.x - o.x, dz = q.z - o.z; if (abs(dx) > range || abs(dz) > range) return; const f = dx * fx + dz * fz; if (f > 0 && f < best && abs(dx * fz - dz * fx) < 1.9) best = f; }; for (const q of ai) if (q !== o && q.on !== false) chk(q); chk(me); return best; }
function stepAI(o, dt) {
  if (o.kind === 'cop') { const d = hypot(me.x - o.x, me.z - o.z); let tx = me.x + me.vx * .4, tz = me.z + me.vz * .4; const same = abs(me.x - o.x) < 9 || abs(me.z - o.z) < 9; if (d > 45 && !same) { const i = Math.round(o.x / P), j = Math.round(o.z / P), mi = clamp(Math.round(me.x / P), 0, N), mj = clamp(Math.round(me.z / P), 0, N); const atN = hypot(o.x - i * P, o.z - j * P) < 16; let ti = i, tj = j; if (atN) { if (abs(mi - i) > abs(mj - j)) ti += sign(mi - i); else tj += sign(mj - j); o.tn = [ti, tj]; } if (o.tn && hypot(o.x - o.tn[0] * P, o.z - o.tn[1] * P) < P * 1.4) [ti, tj] = o.tn; tx = ti * P; tz = tj * P; } const vt = d < 14 ? hypot(me.vx, me.vz) + 3 : d < 60 ? hypot(me.vx, me.vz) + 14 : 40; if (o.back > 0) { o.back -= dt; o.v = damp(o.v, -7, 3, dt); o.yaw += .8 * dt; } else { driveTo(o, tx, tz, min(vt, 58), dt, 11, 2.4); if (d > 12 && hypot(o.vx, o.vz) < 1.5) { o.stk = (o.stk || 0) + dt; if (o.stk > 1.6) { o.back = 1.2; o.stk = 0; } } else o.stk = 0; } const f = clock * 5 % 2 < 1; o.lr.material.emissiveIntensity = f ? 9 : .2; o.lb.material.emissiveIntensity = f ? .2 : 9; }
  else if (o.kind === 'racer') { if (!race || race.count > 0) { o.v = 0; } else { const R = race.nodes, n = R[o.cp % R.length], p = R[(o.cp - 1 + R.length) % R.length], q = R[(o.cp + 1) % R.length], tx = n[0] * P + o.off, tz = n[1] * P + o.off, d = hypot(tx - o.x, tz - o.z), turn = (n[0] - p[0]) * (q[1] - n[1]) !== (n[1] - p[1]) * (q[0] - n[0]); const gap = prog(o) - prog(me.rs); let vt = o.sk * clamp(1 - gap * .0011, .74, 1.12); if (turn) vt = min(vt, sqrt(240 + 17 * max(0, d - 14))); const a = ahead(o, 22); let sx = 0; if (a < 22) sx = 4; driveTo(o, tx + cos(o.yaw) * sx, tz - sin(o.yaw) * sx, vt, dt, 10, 2.6); if (d < (turn ? 17 : 22)) { o.cp++; if (o.cp >= race.total && !o.done) { o.done = ++race.fin; } } if (hypot(o.vx, o.vz) < 1) { o.stk = (o.stk || 0) + dt; if (o.stk > 2) { o.x = lerp(p[0], n[0], .5) * P; o.z = lerp(p[1], n[1], .5) * P; o.yaw = atan2(n[0] - p[0], n[1] - p[1]); o.stk = 0; } } else o.stk = 0; if (o.done) o.v *= .98; } }
  else { let vt = o.phase ? 13.5 : 7.5; const g = ahead(o, 16); if (g < 16) vt = max(0, (g - 6.5) * 1.3); const tx = o.phase ? o.ex : o.sx, tz = o.phase ? o.ez : o.sz, d = hypot(tx - o.x, tz - o.z); if (o.phase && d < 26 && !signal(o.d)) vt = min(vt, max(0, (d - 2) * .8)); if (o.phase) { const rx = -DZ[o.d], rz = DX[o.d], e = (o.x - o.ex) * rx + (o.z - o.ez) * rz, k = min(d, 12); driveTo(o, o.x + DX[o.d] * k - rx * e, o.z + DZ[o.d] * k - rz * e, vt, dt, 4, 2); if ((o.ex - o.x) * DX[o.d] + (o.ez - o.z) * DZ[o.d] < 1.5) { o.i += DX[o.d]; o.j += DZ[o.d]; const op = [0, 1, 3].map(k => (o.d + k) % 4).filter(k => okNode(o.i + DX[k], o.j + DZ[k])); o.d = op[floor(Math.random() * op.length)]; lane(o); o.phase = 0; } } else { driveTo(o, tx, tz, vt, dt, 4, 2.4); if (d < 4) o.phase = 1; } if (hypot(o.x - me.x, o.z - me.z) > 440 || (o.x < -25 || o.x > SIZE + 25 || o.z < -25 || o.z > SIZE + 25)) putTraffic(o); }
  const k = Math.exp(-2.2 * dt); o.kx *= k; o.kz *= k; o.w *= k; o.yaw += o.w * dt; o.vx = sin(o.yaw) * o.v + o.kx; o.vz = cos(o.yaw) * o.v + o.kz; o.x += o.vx * dt; o.z += o.vz * dt; o.y = damp(o.y, groundH(o.x, o.z), 14, dt);
  const bvx = o.vx, bvz = o.vz; hitWorld(o, o.spec); if (o.vx !== bvx || o.vz !== bvz) { o.v *= .8; o.kx = o.vx - sin(o.yaw) * o.v; o.kz = o.vz - cos(o.yaw) * o.v; }
  const far = hypot(o.x - me.x, o.z - me.z); o.G.visible = far < 380; for (const w of o.wheels) w.h.visible = far < 110;
  o.G.position.set(o.x, o.y, o.z); o.G.rotation.y = o.yaw; o.spin += o.v * dt / o.r; for (const w of o.wheels) { w.w.rotation.x = o.spin; if (w.f > 0) w.h.rotation.y = o.st || 0; } }

/* ---------- races ---------- */
const path = (...pts) => { const o = []; for (let k = 0; k < pts.length; k++) { let [i, j] = pts[k]; const [a, b] = pts[(k + 1) % pts.length]; while (i !== a || j !== b) { o.push([i, j]); i += sign(a - i); if (i === a || pts[k][1] !== b) j += sign(b - j); } } return o; };
const RACES = [{ n: 'Ocean sprint', nodes: path([7, 1], [7, 6], [5, 6], [5, 1]), laps: 1, prize: 3000 }, { n: 'Downtown loop', nodes: path([1, 1], [1, 4], [4, 4], [4, 1]), laps: 2, prize: 4500 }, { n: 'Island tour', nodes: path([0, 0], [0, 7], [7, 7], [7, 0]), laps: 1, prize: 7000 }];
let race = null, nearRace = -1; const prog = o => o.cp * 1000 - (race ? hypot(race.nodes[o.cp % race.nodes.length][0] * P - o.x, race.nodes[o.cp % race.nodes.length][1] * P - o.z) : 0);
const cpMat = new THREE.MeshBasicMaterial({ color: '#ff6a3a', transparent: true, opacity: .35, side: THREE.DoubleSide, depthWrite: false, fog: false }), cpM = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 9.5, 7, 40, 1, true).translate(0, 3.5, 0), cpMat), arrow = new THREE.Mesh(new THREE.ConeGeometry(1.6, 4, 4).rotateX(PI / 2).scale(1, .3, 1), new THREE.MeshBasicMaterial({ color: '#ffd34d', fog: false })); cpM.visible = arrow.visible = false; scene.add(cpM, arrow);
const fadeT = tex(4, 128, (g, w, h) => { const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, '#000'); l.addColorStop(1, '#fff'); g.fillStyle = l; g.fillRect(0, 0, w, h); }, false);
const markers = RACES.map(r => { const n = r.nodes[0], q = r.nodes[1], m = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 16, 24, 1, true).translate(0, 8, 0), new THREE.MeshBasicMaterial({ color: '#ffd34d', alphaMap: fadeT, transparent: true, opacity: .22, side: THREE.DoubleSide, depthWrite: false, fog: false })); r.mx = lerp(n[0], q[0], .5) * P; r.mz = lerp(n[1], q[1], .5) * P; m.position.set(r.mx, 0, r.mz); scene.add(m); return m; });
function endRace() { for (let i = ai.length; i--;) if (ai[i].kind === 'racer') { ai[i].G.removeFromParent(); ai.splice(i, 1); } race = null; cpM.visible = arrow.visible = false; $('race').innerHTML = ''; }
function startRace(k) {
  if (race) endRace(); clearCops(); const r = RACES[k], a = r.nodes[0], b = r.nodes[1], dx = b[0] - a[0], dz = b[1] - a[1], yaw = atan2(dx, dz); race = { ...r, k, count: 3.99, t: 0, fin: 0, total: r.nodes.length * r.laps + 1 };
  const slot = n => { const f = 52 - floor(n / 2) * 9, s = n % 2 ? 4 : -4; return { x: a[0] * P + dx * f + dz * s, z: a[1] * P + dz * f - dx * s, yaw }; };
  const T = ['super', 'gt', 'truck', 'super', 'gt'], CL = ['#f2a30f', '#1c4fc4', '#101418', '#f2f0ea', '#e8557e']; T.forEach((t, i) => { const o = newAI('racer', t, CL[i]); Object.assign(o, slot(i), { cp: 1, off: rr(-4, 4), sk: 47 - i * 2.2 }); });
  Object.assign(me, slot(5), { vx: 0, vz: 0, w: 0, cp: 1 }); me.rs = me; me.fin = 0; for (const o of ai) if (o.kind !== 'racer' && hypot(o.x - me.x, o.z - me.z) < 90) putTraffic(o); say(r.n, 1.4); camSnap(); }
function stepRace(dt) {
  if (!race) { nearRace = RACES.findIndex(r => hypot(r.mx - me.x, r.mz - me.z) < 9); markers.forEach(m => { m.visible = true; m.material.opacity = .42 + .12 * sin(clock * 3); }); if (nearRace >= 0) hint(`Press E to start ${RACES[nearRace].n}, prize $${RACES[nearRace].prize}`); return; }
  markers.forEach(m => m.visible = false); if (race.count > 0) { const b = floor(race.count); race.count -= dt; const n = floor(race.count); if (n !== b) { if (race.count > 0) { if (n > 0) say(n, .8); else say('Go!', .9); beep(n > 0 ? 440 : 880); } } if (race.count < 1) race.count = 0; me.vx *= .9; me.vz *= .9; }
  else race.t += dt; const R = race.nodes, n = R[me.cp % R.length], q = R[(me.cp + 1) % R.length]; cpM.visible = arrow.visible = true; cpM.position.set(n[0] * P, 0, n[1] * P); cpM.scale.setScalar(1 + .04 * sin(clock * 5)); arrow.position.set(n[0] * P, 9.5, n[1] * P); arrow.rotation.y = atan2(q[0] - n[0], q[1] - n[1]);
  if (hypot(n[0] * P - me.x, n[1] * P - me.z) < 14) { me.cp++; beep(660); if (me.cp >= race.total) { const pos = race.fin + 1, win = pos === 1 ? race.prize : pos === 2 ? race.prize * .5 : pos === 3 ? race.prize * .25 : 100; say(pos === 1 ? 'You win!' : 'Finished ' + ord(pos), 4); award(floor(win), 'Prize'); endRace(); return; } }
  const pos = 1 + ai.filter(o => o.kind === 'racer' && (o.done || prog(o) > prog(me))).length, m = floor(race.t / 60); $('race').innerHTML = `<div><b>${ord(pos)}</b>of 6</div><div><b>${m}:${(race.t % 60).toFixed(1).padStart(4, '0')}</b>time</div><div><b>${me.cp}/${race.total}</b>checkpoint</div>`; }
const ord = n => n + (['th', 'st', 'nd', 'rd'][n] || 'th');

/* ---------- police and cash ---------- */
let heat = 0, cool = 0, bust = 0, driftP = 0;
function clearCops() { heat = bust = 0; for (let i = ai.length; i--;) if (ai[i].kind === 'cop') { ai[i].G.removeFromParent(); ai.splice(i, 1); } }
function stepCops(dt) { const cops = ai.filter(o => o.kind === 'cop'), st = min(5, floor(heat)); if (race) return; if (cops.length < st) { const o = newAI('cop', 'sedan', '#0d0f12'); let best = null; for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const d = abs(hypot(i * P - me.x, j * P - me.z) - 150) + Math.random() * 60; if (!best || d < best[0]) best = [d, i, j]; } o.x = best[1] * P; o.z = best[2] * P; o.yaw = atan2(me.x - o.x, me.z - o.z); }
  if (!cops.length) return; const near = min(...cops.map(o => hypot(o.x - me.x, o.z - me.z))); if (near > 130) { cool += dt; if (cool > 7) { heat -= 1; cool = 3; if (heat < 1) { clearCops(); award(500, 'Escaped'); say('Lost them', 1.6); } } } else cool = 0;
  if (near < 9 && hypot(me.vx, me.vz) < 2.5) { bust += dt; hint('Get moving! They have you boxed in'); if (bust > 3) { say('Busted', 3); save.cash = max(0, save.cash - 500); store(); clearCops(); respawn(); } } else bust = max(0, bust - dt * 2); }
function award(n, why) { save.cash += n; store(); hint(`${why} +$${n}`, 1.8); }
let msgT = 0, tipT = 0; const say = (t, s) => { $('msg').textContent = t; $('msg').style.opacity = 1; msgT = s; }, hint = (t, s = .3) => { $('tip').textContent = t; $('tip').style.opacity = 1; tipT = s; };
function respawn() { if (race) { const R = race.nodes, p = R[(me.cp - 1) % R.length], n = R[me.cp % R.length]; me.x = p[0] * P; me.z = p[1] * P; me.yaw = atan2(n[0] - p[0], n[1] - p[1]); } else { let i = clamp(Math.round(me.x / P), 0, N), j = clamp(floor(me.z / P), 0, N - 1); me.x = i * P - 4; me.z = j * P + 60; me.yaw = 0; } me.vx = me.vz = me.w = me.vy = 0; me.y = .1; me.steer = 0; camSnap(); }

/* ---------- effects ---------- */
const PN = 260, pp = new Float32Array(PN * 3), pa = new Float32Array(PN * 2), parts = Array.from({ length: PN }, () => ({ l: 0 })); let pi = 0;
const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pg.setAttribute('a', new THREE.BufferAttribute(pa, 2));
const pm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { c: { value: new THREE.Color() } }, vertexShader: 'attribute vec2 a;varying float o;void main(){o=a.y;vec4 m=modelViewMatrix*vec4(position,1.);gl_PointSize=min(a.x*620./-m.z,420.);gl_Position=projectionMatrix*m;}', fragmentShader: 'varying float o;uniform vec3 c;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(c,o*smoothstep(1.,.0,r));}' }); const pts = new THREE.Points(pg, pm); pts.frustumCulled = false; scene.add(pts);
const puff = (x, y, z, s, o) => { parts[pi = (pi + 1) % PN] = { x, y, z, s, o, l: 1, vx: rr(-.6, .6), vz: rr(-.6, .6) }; };
const SK = 900, sp = new Float32Array(SK * 18), sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); const skid = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: '#0c0c0d', transparent: true, opacity: .42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, side: THREE.DoubleSide })); skid.frustumCulled = false; scene.add(skid); let si = 0; const last = [null, null];
function skids(dt) { const on = me.slip > .2 && me.air === 0 && hypot(me.vx, me.vz) > 2; for (const q of [0, 1]) { const s = q ? -1 : 1, x = me.x - sin(me.yaw) * me.spec.ax + cos(me.yaw) * s * (me.spec.track ?? .82), z = me.z - cos(me.yaw) * me.spec.ax - sin(me.yaw) * s * (me.spec.track ?? .82), y = me.y + .025; if (!on) { last[q] = null; continue; } const l = last[q]; if (l && hypot(l[0] - x, l[2] - z) < .25) continue; if (l && hypot(l[0] - x, l[2] - z) < 4) { const dx = x - l[0], dz = z - l[2], d = hypot(dx, dz), nx = -dz / d * .12, nz = dx / d * .12, o = si * 18; sp.set([l[0] - nx, l[1], l[2] - nz, l[0] + nx, l[1], l[2] + nz, x + nx, y, z + nz, l[0] - nx, l[1], l[2] - nz, x + nx, y, z + nz, x - nx, y, z - nz], o); si = (si + 1) % SK; sg.attributes.position.needsUpdate = true; } last[q] = [x, y, z]; if (Math.random() < clamp(me.slip * 2.2, 0, 1)) puff(x, y + .2, z, .7, rain > .5 ? .12 : .3); }
  parts.forEach((p, i) => { if (p.l > 0) { p.l -= dt * .8; p.x += p.vx * dt; p.z += p.vz * dt; p.y += dt * .9; p.s += dt * 2.6; pp[i * 3] = p.x; pp[i * 3 + 1] = p.y; pp[i * 3 + 2] = p.z; } pa[i * 2] = p.s || 0; pa[i * 2 + 1] = max(0, p.l) * (p.o || 0); }); pg.attributes.position.needsUpdate = pg.attributes.a.needsUpdate = true; pm.uniforms.c.value.copy(skyU.hor.value).lerp(C('#fff'), .4).multiplyScalar(lerp(.9, .25, night)); }
const RN = 2200, rp = new Float32Array(RN * 6), rg = new THREE.BufferGeometry(); for (let i = 0; i < RN; i++) { const x = rr(-30, 30), y = rr(-12, 18), z = rr(-30, 30); rp.set([x, y, z, x + .03, y + .7, z], i * 6); } rg.setAttribute('position', new THREE.BufferAttribute(rp, 3)); const rainM = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: '#cfdde2', transparent: true, opacity: .35 })); rainM.frustumCulled = false; rainM.visible = false; scene.add(rainM);
const beam = new THREE.SpotLight('#fff0d8', 0, 110, .62, 1, .75); scene.add(beam, beam.target);

/* ---------- sound (all synthesised) ---------- */
let A = null; function audio() { if (A) { A.x.resume(); return; } try { const x = new (window.AudioContext || webkitAudioContext)(), out = x.createGain(); out.gain.value = muted ? 0 : .5; out.connect(x.destination); const G = (v, to = out) => { const g = x.createGain(); g.gain.value = v; g.connect(to); return g; }, F = (t, f, to, q = 1) => { const b = x.createBiquadFilter(); b.type = t; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; }, O = (t, to) => { const o = x.createOscillator(); o.type = t; o.connect(to); o.start(); return o; }; const nb = x.createBuffer(1, x.sampleRate * 2, x.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const NZ = to => { const s = x.createBufferSource(); s.buffer = nb; s.loop = true; s.connect(to); s.start(); };
  const eg = G(0), lp = F('lowpass', 600, eg, 2), ws = x.createWaveShaper(); ws.curve = Float32Array.from({ length: 256 }, (_, i) => Math.tanh((i / 128 - 1) * 2.6)); ws.connect(lp); const mix = G(.4, ws), o1 = O('sawtooth', mix), o2 = O('square', G(.5, mix)), o3 = O('sawtooth', G(.6, mix)), sk = G(0), wd = G(0), sr = G(0), hn = G(0); NZ(F('bandpass', 1250, sk, 5)); NZ(F('lowpass', 500, wd)); const so = O('triangle', sr), h1 = O('square', F('lowpass', 1500, hn)), h2 = O('square', F('lowpass', 1500, hn)); h1.frequency.value = 370; h2.frequency.value = 466; A = { x, out, eg, lp, o1, o2, o3, sk, wd, sr, so, hn, nb, G, F }; } catch { A = null; } }
function sounds(I) { if (!A) return; const ev = me.c.ev, t = A.x.currentTime, s = (p, v) => p.setTargetAtTime(v, t, .04), on = state === 'play' ? 1 : 0, f = ev ? 70 + me.rpm * .085 : me.rpm / 60 * (me.c.type === 'muscle' ? 1.35 : me.c.type === 'super' ? 2.3 : me.c.type === 'gt' ? 2.05 : 1.8); s(A.o1.frequency, f); s(A.o2.frequency, f / 2); s(A.o3.frequency, f * (ev ? 2.01 : 1.5) + 2); s(A.lp.frequency, ev ? 180 + me.rpm * .1 : 300 + me.rpm * .28 * (.5 + I.t * .7)); s(A.eg.gain, on * (ev ? .03 + I.t * .09 + me.rpm * 4e-6 : .13 + I.t * .13)); s(A.sk.gain, on * clamp(me.slip - .16, 0, .5) * 1.1 * (1 - rain * .6)); s(A.wd.gain, on * (clamp(hypot(me.vx, me.vz) / 70, 0, 1) * .4 + rain * .12)); const c = ai.filter(o => o.kind === 'cop').reduce((a, o) => min(a, hypot(o.x - me.x, o.z - me.z)), 999); s(A.sr.gain, on * clamp(1 - c / 220, 0, 1) * .16); s(A.so.frequency, 800 + 350 * sin(clock * 5)); s(A.hn.gain, on * (K.KeyH ? .16 : 0)); }
function crash(v) { shake = min(1, v * .05); if (!A || v < 2.5) return; const s = A.x.createBufferSource(), t = A.x.currentTime, g = A.G(min(1, v * .06)); s.buffer = A.nb; s.connect(A.F('lowpass', 900 + v * 60, g)); g.gain.exponentialRampToValueAtTime(.001, t + .45); s.start(t, Math.random()); s.stop(t + .5); }
function beep(f) { if (!A) return; const o = A.x.createOscillator(), t = A.x.currentTime, g = A.G(.25); o.frequency.value = f; o.connect(g); g.gain.exponentialRampToValueAtTime(.001, t + .3); o.start(); o.stop(t + .3); }

/* ---------- camera ---------- */
const photo = new THREE.DirectionalLight('#fff3e0', 2); scene.add(photo, photo.target); let shake = 0, cy = 0; const cp = V(0, 5, 0); const camSnap = () => { cy = me.yaw; cp.set(me.x - sin(cy) * 7, me.y + 2.6, me.z - cos(cy) * 7); look = 0; };
function cam(dt) { const s = hypot(me.vx, me.vz); photo.visible = state !== 'play'; if (state !== 'play') { const a = clock * .1 + .55; photo.position.set(me.x + sin(a + .5) * 8, 6, me.z + cos(a + .5) * 8); photo.target.position.set(me.x, 0, me.z); const T = me.spec.tall ?? 0, D = 6.2 + T * 2.6; camera.position.set(me.x + sin(a) * D, me.y + 1.2 + T * .8 + sin(clock * .2) * .25, me.z + cos(a) * D); const w = innerWidth > 700 ? 1.5 : 0; camera.lookAt(me.x + cos(a) * -w, me.y + .75 + T * .4, me.z + sin(a) * w); camera.fov = 48; camera.updateProjectionMatrix(); return; }
  lookT -= dt; if (lookT < 0 && drag == null) look = damp(look, 0, 3, dt); const va = s > 4 && me.vf > 0 ? me.yaw + clamp(me.beta || 0, -.7, .7) * .55 : me.yaw; cy += wrap(va - cy) * (1 - Math.exp(-6 * dt)); const a = cy + look, T = me.spec.tall ?? 0, back = (camMode === 1 ? 10.5 : 5.7 + s * .014) + T * 1.7, h = (camMode === 1 ? 4.6 : 1.85) + T * 1.1; shake = damp(shake, 0, 5, dt); const q = shake * .35 + max(0, s - 45) * .0007, jx = (Math.random() - .5) * q, jy = (Math.random() - .5) * q;
  if (camMode === 2) { camera.position.set(me.x + sin(me.yaw) * .55 + jx, me.y + (me.spec.tall ? 1.95 : me.spec.w > .985 && me.c.type === 'suv' ? 1.55 : 1.22), me.z + cos(me.yaw) * .55); camera.lookAt(me.x + sin(me.yaw + look) * 20, me.y + 1 + jy, me.z + cos(me.yaw + look) * 20); }
  else { const bs = boxesNear(me.x, me.z); let d = back; for (let k = 2; k <= back; k += .5) { const x = me.x - sin(a) * k, z = me.z - cos(a) * k; if (bs.some(b => x > b[0] - .4 && x < b[2] + .4 && z > b[1] - .4 && z < b[3] + .4)) { d = max(2, k - .6); break; } } cp.set(me.x - sin(a) * d, damp(cp.y, me.y + h, 8, dt), me.z - cos(a) * d); camera.position.set(cp.x + jx, cp.y + jy, cp.z); camera.lookAt(me.x + sin(a) * 4, me.y + 1.05 + T * .7, me.z + cos(a) * 4); }
  camera.fov = damp(camera.fov, 60 + s * .32, 4, dt); camera.updateProjectionMatrix(); }

/* ---------- HUD ---------- */
const mc = $('map').getContext('2d'), dc = $('dash').getContext('2d');
function hud() {
  const g = mc, S = 380, z = 1.05, sy = sin(me.yaw), cyw = cos(me.yaw), T = (x, y) => { const dx = x - me.x, dz = y - me.z; return [190 + (-dx * cyw + dz * sy) * z, 230 - (dx * sy + dz * cyw) * z]; }; g.clearRect(0, 0, S, S); g.save(); g.beginPath(); g.arc(190, 190, 188, 0, 7); g.clip(); g.fillStyle = '#1c7280'; g.fillRect(0, 0, S, S);
  const quad = (a, b, c, d, f) => { g.fillStyle = f; g.beginPath(); for (const [x, y] of [[a, b], [c, b], [c, d], [a, d]]) g.lineTo(...T(x, y)); g.fill(); }; quad(-EDGE, -EDGE, SIZE + EDGE, SIZE + EDGE, '#cdb98f'); quad(-10, -10, SIZE + 10, SIZE + 10, '#31474c'); g.strokeStyle = '#f0e9dc'; g.lineWidth = 17; g.lineCap = 'round'; for (let i = 0; i <= N; i++) { g.beginPath(); g.moveTo(...T(i * P, 0)); g.lineTo(...T(i * P, SIZE)); g.moveTo(...T(0, i * P)); g.lineTo(...T(SIZE, i * P)); g.stroke(); }
  const dot = (x, y, c, r) => { let [a, b] = T(x, y); const d = hypot(a - 190, b - 190); if (r > 8 && d > 172) { a = 190 + (a - 190) / d * 172; b = 190 + (b - 190) / d * 172; } g.fillStyle = c; g.beginPath(); g.arc(a, b, r, 0, 7); g.fill(); };
  if (race) { g.strokeStyle = '#ff5b3a'; g.lineWidth = 9; g.beginPath(); for (let k = 0; k < 5 && me.cp + k - 1 < race.total; k++) { const n = race.nodes[(me.cp + k - 1) % race.nodes.length]; g.lineTo(...T(n[0] * P, n[1] * P)); } g.stroke(); const n = race.nodes[me.cp % race.nodes.length]; dot(n[0] * P, n[1] * P, '#ff5b3a', 13); } else RACES.forEach(r => dot(r.mx, r.mz, '#ffb400', 11));
  for (const o of ai) dot(o.x, o.z, o.kind === 'cop' ? (clock * 4 % 2 < 1 ? '#ff2a1a' : '#2a5bff') : o.kind === 'racer' ? '#ff5b3a' : '#7d8f94', o.kind === 'cop' ? 9 : o.kind === 'racer' ? 8 : 5); g.fillStyle = '#0d2b30'; g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.moveTo(190, 212); g.lineTo(204, 246); g.lineTo(190, 238); g.lineTo(176, 246); g.closePath(); g.stroke(); g.fill(); g.restore();
  const d = dc, a0 = PI * .85, a1 = PI * 2.05, r = clamp(me.rpm / 8000, 0, 1); d.clearRect(0, 0, 500, 380); d.lineCap = 'butt'; d.lineWidth = 22; d.strokeStyle = '#0d2b3099'; d.beginPath(); d.arc(290, 220, 170, a0, a1); d.stroke(); d.strokeStyle = '#ff5b3a55'; d.beginPath(); d.arc(290, 220, 170, lerp(a0, a1, .88), a1); d.stroke(); d.strokeStyle = r > .88 ? '#ff5b3a' : '#fff6ea'; d.beginPath(); d.arc(290, 220, 170, a0, lerp(a0, a1, r)); d.stroke(); d.shadowColor = '#000a'; d.shadowBlur = 10; d.fillStyle = '#fff6ea'; d.textAlign = 'center'; d.font = '700 132px "Palmera Condensed",sans-serif'; d.fillText(floor(hypot(me.vx, me.vz) * 3.6), 290, 262); d.font = '500 34px "Palmera Condensed",sans-serif'; d.fillText('km/h', 290, 304); d.fillStyle = '#ffd34d'; d.font = '700 54px "Palmera Condensed",sans-serif'; d.fillText(me.rev && me.vf < 0 ? 'R' : (me.c.ev ? 'D' : me.gear), 290, 148); d.shadowBlur = 0;
  $('cash').textContent = '$' + save.cash.toLocaleString('en-US'); const st = floor(heat); if ($('stars').dataset.s != st) { $('stars').dataset.s = st; $('stars').innerHTML = '<b>' + '★'.repeat(st) + '</b>' + '★'.repeat(5 - st); }
  const i = me.x / P, zone = me.x > SIZE + 10 ? 'Playa Larga' : i > 6 ? 'Ocean Avenue' : hypot(i - 3.1, me.z / P - 3.5) < 2 ? 'Downtown' : me.z < 300 ? 'North Shore' : me.z > 560 ? 'Little Harbor' : 'Westgate'; $('where').children[0].textContent = zone; const hh = floor(tod), mm = floor(tod % 1 * 60); $('where').children[1].textContent = `${hh % 12 || 12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'am' : 'pm'}`; }

/* ---------- menu ---------- */
function menuUI() { $('cars').innerHTML = CARS.map((c, i) => `<button aria-pressed="${i === save.car}" data-i="${i}">${c.n}</button>`).join(''); $('paint').innerHTML = COLORS.map((c, i) => `<button aria-label="Paint ${i + 1}" aria-pressed="${i === save.col}" data-i="${i}" style="background:${c};width:46px;padding:0"></button>`).join(''); const c = CARS[save.car]; $('stats').textContent = `${floor(c.P / 745.7)} hp, ${c.m} kg, top speed ${c.top} km/h`; }
$('cars').onclick = e => { const i = e.target.dataset.i; if (i) { save.car = +i; store(); setCar(); menuUI(); } }; $('paint').onclick = e => { const i = e.target.dataset.i; if (i) { save.col = +i; store(); setCar(); menuUI(); } };
function openMenu() { state = 'menu'; $('menu').classList.remove('off'); $('touch').classList.remove('on'); document.querySelectorAll('.hud').forEach(h => h.style.visibility = 'hidden'); }
function play() { audio(); state = 'play'; $('menu').classList.add('off'); $('touch').classList.add('on'); document.querySelectorAll('.hud').forEach(h => h.style.visibility = ''); document.activeElement?.blur(); camSnap(); }
$('free').onclick = play; [0, 1, 2].forEach(k => $('r' + k).onclick = () => { play(); startRace(k); });

/* ---------- main loop ---------- */
function update(dt) {
  clock += dt; skyU.t.value = clock; const I = state === 'play' ? controls() : { t: 0, b: 0, s: 0, h: 0 }; if (race?.count > 0) I.t = 0;
  if (state === 'play') {
    const n = max(1, Math.ceil(dt * 120)); for (let k = 0; k < n; k++) { physics(dt / n, I); hitWorld(me, me.spec, v => { crash(v); if (driftP) driftP = 0; }); }
    for (const o of ai) { stepAI(o, dt); const v = hitCars(me, o, me.spec, o.spec); if (v > 3) { crash(v); o.stun = min(2, v * .12); if (!race && o.kind !== 'racer') { heat = min(5, heat + (o.kind === 'cop' ? .35 : v > 9 ? .8 : .4)); if (heat >= 1 && heat < 1.8) hint('Police are on their way', 2); } } }
    for (let i = 0; i < ai.length; i++) for (let j = i + 1; j < ai.length; j++) if (abs(ai[i].x - ai[j].x) < 6 && abs(ai[i].z - ai[j].z) < 6) hitCars(ai[i], ai[j], ai[i].spec, ai[j].spec);
    stepRace(dt); stepCops(dt); if (abs(me.beta || 0) > .22 && hypot(me.vx, me.vz) > 9 && me.air === 0) { driftP += abs(me.beta) * hypot(me.vx, me.vz) * dt * 9; if (driftP > 30) hint('Drift ' + floor(driftP), .5); } else if (driftP) { if (driftP > 60) award(floor(driftP), 'Drift'); driftP = 0; }
    if (me.x < -EDGE - 4 || me.z < -EDGE - 4 || me.x > SIZE + EDGE + 4 || me.z > SIZE + EDGE + 4) { say('Splash!', 1.5); respawn(); }
    tod = (tod + dt / 60) % 24; rain = damp(rain, rainOn ? 1 : 0, 1.2, dt); if (rain < .002) rain = 0; setTime(); }
  const g = signal(0), e = signal(1); sig[0].emissive.set(g ? '#18ff6a' : '#ff2010'); sig[1].emissive.set(e ? '#18ff6a' : '#ff2010'); poolMat.opacity = night * .75;
  const fx = sin(me.yaw), fz = cos(me.yaw), hf = groundH(me.x + fx * 1.3, me.z + fz * 1.3), hb = groundH(me.x - fx * 1.3, me.z - fz * 1.3); me.pitch = damp(me.pitch, me.air > .05 ? clamp(-me.vy * .025, -.25, .25) : atan2(hb - hf, 2.6), 9, dt); car.G.position.set(me.x, me.y, me.z); car.G.rotation.set(me.pitch, me.yaw, 0, 'YXZ'); car.B.rotation.x = damp(car.B.rotation.x, clamp(-(me.ax || 0) * .0042, -.045, .045), 8, dt); car.B.rotation.z = damp(car.B.rotation.z, clamp((me.ay || 0) * .0058, -.07, .07), 8, dt);
  me.spin = (me.spin || 0) + (me.vf || 0) * dt / car.r; for (const w of car.wheels) { w.w.rotation.x = w.f < 0 && I.h ? w.w.rotation.x : me.spin; if (w.f > 0) w.h.rotation.y = me.steer; } car.tail.material.emissiveIntensity = I.b || I.h ? 5 : lerp(1, 2, night);
  skids(dt); beam.intensity = night * 75; beam.position.set(me.x + fx * 2, me.y + .8, me.z + fz * 2); beam.target.position.set(me.x + fx * 25, me.y + .1, me.z + fz * 25);
  sun.target.position.set(me.x + fx * 25, 0, me.z + fz * 25); sun.position.copy(sun.target.position).addScaledVector(sunDir, 260); water.normalMap.offset.set(clock * .02, clock * .013);
  rainM.visible = rain > .05; if (rainM.visible) { rainM.material.opacity = rain * .35; for (let i = 0; i < RN; i++) { let y = rp[i * 6 + 1] - 26 * dt; if (y < -12) y += 30; rp[i * 6 + 1] = y; rp[i * 6 + 4] = y + .7; } rg.attributes.position.needsUpdate = true; }
  cam(dt); dome.position.copy(camera.position); rainM.position.copy(camera.position); if (state === 'play') hud(); sounds(I); msgT -= dt; tipT -= dt; if (msgT < 0) $('msg').style.opacity = 0; if (tipT < 0) $('tip').style.opacity = 0; }
const PR = pr; let lt = 0, slow = 0, fast = 0, avg = .016, trial = null, hold = 0;
function frame(t) {
  requestAnimationFrame(frame); const raw = (t - lt) / 1000, dt = min(raw, .05); lt = t; update(dt || .016); composer.render(); if (raw > .2) return;
  avg = lerp(avg, raw, .04); hold -= raw;
  // A step down is a trial: if frames do not get at least 10% quicker, something outside the game is the limit, so put the sharpness back.
  if (trial) { if (++trial.n > 90) { if (avg > trial.avg * .9) { pr = trial.pr; bloom.enabled = trial.bloom; resize(); hold = 45; } trial = null; slow = 0; } return; }
  if (raw > .021) { slow++; fast = 0; } else { slow = max(0, slow - .5); fast++; }
  if (slow > 60 && hold < 0) { slow = 0; if (pr > .75 || bloom.enabled) { trial = { avg, pr, bloom: bloom.enabled, n: 0 }; if (pr > .75) { pr *= .8; resize(); } else bloom.enabled = false; } }
  if (fast > 400 && (pr < PR || !bloom.enabled)) { fast = -1200; if (!bloom.enabled) bloom.enabled = true; else { pr = min(PR, pr * 1.25); resize(); } }
}

buildCity(); setCar(); menuUI();
const TC = ['#e9e6df', '#23282c', '#8d9498', '#8f1d17', '#1f4a7a', '#c9b48a', '#3d5a4c']; for (let i = 0; i < 30; i++) { const taxi = i % 7 === 0, o = newAI(taxi ? 'taxi' : 'car', taxi ? 'sedan' : i === 10 || i === 23 ? 'truck' : pick(['sedan', 'sedan', 'suv', 'coupe', 'muscle']), taxi ? '#f0b01c' : pick(TC)); putTraffic(o, true); o.G.position.set(o.x, .03, o.z); o.G.rotation.y = o.yaw; }
me.x = SIZE - 4; me.z = 330; setTime(); openMenu(); $('load').remove(); requestAnimationFrame(frame);
window.game = { me, ai, K, update, startRace, play, renderer, composer, get race() { return race; }, get heat() { return heat; }, set heat(v) { heat = v; }, set tod(v) { tod = v; setTime(); }, info: () => renderer.info.render };
