import '@fontsource-variable/unbounded';
import '@fontsource-variable/onest';
import './style.css';
import './mobile.css';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';
import { createGlass } from './glass.js';
import { createLoader } from './loader.js';

gsap.registerPlugin(ScrollTrigger, SplitText);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

let lenis;
if (!calm) {
  lenis = new Lenis({ lerp: 0.045, wheelMultiplier: 0.48, syncTouch: true, syncTouchLerp: 0.05, touchMultiplier: 0.64 });
  // один темп листания: как ни крути колесо или смахивай, страница не убегает дальше полуэкрана вперёд
  const go = lenis.scrollTo.bind(lenis);
  lenis.scrollTo = (target, options) => {
    if (options?.programmatic === false) {
      const lead = innerHeight * 0.55;
      target = Math.min(lenis.animatedScroll + lead, Math.max(lenis.animatedScroll - lead, target));
      if (options.lerp === 1) options = { ...options, lerp: 0.09 };
    }
    go(target, options);
  };
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add(t => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}

const canvas = document.querySelector('#gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
let ratio = Math.min(devicePixelRatio, innerWidth <= 760 ? 1.25 : 1.5);
renderer.setPixelRatio(ratio);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
// своя фотостудия: длинные софтбоксы дают блики вдоль кузова
const studio = new THREE.Scene();
studio.background = new THREE.Color(0.22, 0.23, 0.25);
const softbox = (w, h, x, y, z, power) => {
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(power), side: THREE.DoubleSide }));
  panel.position.set(x, y, z);
  panel.lookAt(0, 0, 0);
  studio.add(panel);
};
softbox(12, 3, 0, 6, 0, 4);
softbox(14, 0.7, 0, 2, 6, 5);
softbox(14, 0.7, 0, 2, -6, 5);
softbox(3, 5, 8, 2, 0, 2);
softbox(1, 5, -8, 2, 3, 6);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(studio, 0.02).texture;
const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
const sun = new THREE.DirectionalLight(0xffffff, 1.4);
sun.position.set(3, 6, 4);
scene.add(sun);

// мягкая тень под машиной
const sc = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
const g = sc.getContext('2d');
const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
grad.addColorStop(0, 'rgba(0,0,0,.6)');
grad.addColorStop(0.6, 'rgba(0,0,0,.35)');
grad.addColorStop(1, 'rgba(0,0,0,0)');
g.fillStyle = grad;
g.fillRect(0, 0, 256, 256);
const shadow = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }));
shadow.rotation.x = -Math.PI / 2;
const vehicle = new THREE.Group();
vehicle.add(shadow);
scene.add(vehicle);

// световые полосы заезда
const COUNT = 90;
const streaks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.008, 0.008), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 }), COUNT);
const seeds = Array.from({ length: COUNT }, () => ({
  x: Math.random() * 30 - 15, y: Math.random() * 3, z: (Math.random() < 0.5 ? -1 : 1) * (1.5 + Math.random() * 6), l: 0.4 + Math.random() * 2,
}));
streaks.frustumCulled = false;
streaks.visible = false;
const hot = new THREE.Color('#ff5a0a'), white = new THREE.Color('#ffffff');
for (let i = 0; i < COUNT; i++) streaks.setColorAt(i, i % 6 ? white : hot);
scene.add(streaks);

// состояние, которое пишет скролл и читает рендер. az: 0 = нос, PI/2 = бок
const s = { word: 1, prog: 0, az: 0.75, el: 0.16, dist: 11.5, sx: 0, sy: -0.06, tx: 0, ty: 0.55, tz: 0, fit: 1, speed: 0, night: 0, intro: calm ? 0 : 1 };
const drag = { on: false, x: 0, offset: 0, v: 0 };
let radius = 0.36, lastX = 0, lastKey = '', slow = 0, frames = 0;
const wheels = [];

const loader = createLoader(calm);
history.scrollRestoration = 'manual';
scrollTo(0, 0);
lenis?.stop();
new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load('./agera.glb', async ({ scene: car }) => {
  const rig = new THREE.Group();
  rig.add(car);
  const centerOf = o => new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());

  // нос всегда смотрит в +X, длина 4.3, колёса на полу
  let size = new THREE.Box3().setFromObject(rig).getSize(new THREE.Vector3());
  if (size.z > size.x) car.rotation.y = Math.PI / 2;
  rig.updateMatrixWorld(true);
  const light = car.getObjectByName('Headlight');
  if (light && centerOf(light).x < centerOf(car).x) car.rotation.y += Math.PI;
  rig.updateMatrixWorld(true);
  size = new THREE.Box3().setFromObject(rig).getSize(new THREE.Vector3());
  rig.scale.setScalar(4.3 / size.x);
  rig.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rig);
  const c = box.getCenter(new THREE.Vector3());
  rig.position.set(-c.x, -box.min.y, -c.z);
  vehicle.add(rig);
  rig.updateMatrixWorld(true);

  // отражение на полу, гаснет с глубиной
  const mirror = rig.clone();
  mirror.scale.y *= -1;
  mirror.position.y *= -1;
  mirror.traverse(o => {
    if (!o.isMesh) return;
    o.material = o.material.clone();
    o.material.transparent = true;
    o.material.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vDepth;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvDepth = (modelMatrix * vec4(transformed, 1.0)).y;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vDepth;')
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a *= 0.28 * smoothstep(-0.7, 0.0, vDepth);');
    };
  });
  if (innerWidth > 760) vehicle.add(mirror);

  // пара колёс на одной оси крутится вокруг общей поперечной оси
  for (const axle of ['Front', 'Back']) {
    const tire = car.getObjectByName(`${axle}_Tire`);
    if (!tire) continue;
    const pivot = new THREE.Group();
    pivot.position.copy(centerOf(tire));
    vehicle.add(pivot);
    for (const part of ['Tire', 'Rim']) {
      const o = car.getObjectByName(`${axle}_${part}`);
      if (o) pivot.attach(o);
    }
    wheels.push(pivot);
  }
  const front = wheels[0]?.position ?? new THREE.Vector3(1.4, 0.36, 0);

  radius = front.y;
  // шейдеры и текстуры готовим заранее, чтобы первый скролл не дёргался
  await renderer.compileAsync(scene, camera);
  await document.fonts.ready;
  if (innerWidth <= 760) {
    await document.fonts.load("800 100px 'Unbounded Variable'");
    glass = createGlass(renderer);
    document.body.classList.add('gl-glass');
    lastKey = '';
  }
  await loader.done();
  lenis?.start();
  if (!calm) {
    gsap.to(s, { intro: 0, duration: 2.6, ease: 'expo.out' });
    gsap.from(vehicle.position, { x: -11, duration: 2.2, ease: 'power4.out' });
  }
  story(front);
  loop();
}, e => { if (e.total) loader.set(Math.min(1, e.loaded / e.total)); },
() => loader.fail("Модель не загрузилась. Обновите страницу."));

// в самом низу: первый рывок вниз разгоняет машину, следующий возвращает в начало
function loop() {
  const hint = document.querySelector('#again');
  const curtain = document.querySelector('#curtain');
  let p = 0, since = 0, idle, busy = false, touchY = 0;
  const atEnd = () => innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
  const show = () => {
    hint.style.setProperty('--p', p);
    if (!calm) gsap.to(vehicle.position, { x: p * p * 2.2, duration: 0.7, ease: 'power3.out', overwrite: true });
  };
  const release = () => gsap.to({ v: p }, { v: 0, duration: 0.6, onUpdate() { if (!busy) { p = this.targets()[0].v; show(); } } });
  const restart = () => {
    if (busy) return;
    busy = true;
    clearTimeout(idle);
    lenis?.stop();
    const jump = () => {
      if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
      else scrollTo(0, 0);
      drag.offset = drag.v = 0;
      snap = true;
      ScrollTrigger.update();
    };
    const done = () => { busy = false; p = 0; show(); lenis?.start(); };
    if (calm) { jump(); done(); return; }
    gsap.timeline({ onComplete: done })
      .to(vehicle.position, { x: 14, duration: 0.9, ease: 'power3.in', overwrite: true })
      .fromTo(curtain, { clipPath: 'inset(100% 0 0 0)', visibility: 'visible' }, { clipPath: 'inset(0% 0 0 0)', duration: 0.8, ease: 'expo.inOut' }, 0.35)
      .add(jump)
      .set(vehicle.position, { x: -11 })
      .to(curtain, { clipPath: 'inset(0 0 100% 0)', duration: 1, ease: 'expo.inOut' }, '+=1.4')
      .set(curtain, { visibility: 'hidden' })
      .to(vehicle.position, { x: 0, duration: 2, ease: 'power4.out' }, '<0.2')
      .fromTo('#word span', { yPercent: 70, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 1.4, stagger: 0.09, ease: 'expo.out' }, '<');
  };
  const pull = d => {
    if (busy || d <= 0 || !since || performance.now() - since < 500) return;
    p = Math.min(1, p + Math.min(d, 120) / 480);
    show();
    clearTimeout(idle);
    if (p >= 1) restart();
    else idle = setTimeout(release, 900);
  };
  gsap.ticker.add(() => {
    const end = atEnd();
    if (end && !since) since = performance.now();
    if (!end) since = 0;
    hint.classList.toggle('on', end && !busy);
  });
  addEventListener('wheel', e => pull(e.deltaY), { passive: true });
  addEventListener('touchstart', e => { touchY = e.touches[0].clientY; }, { passive: true });
  addEventListener('touchmove', e => { const y = e.touches[0].clientY; pull((touchY - y) * 2); touchY = y; }, { passive: true });
  hint.addEventListener('click', restart);
}

// Движение не из набора твинов, а из одной функции от позиции скролла плюс одно сглаживание:
// на быстрой прокрутке нечему спорить и прыгать.
let glass = null, frameAt = null, goal = null, snap = false, lag = 0;
const spots = [];

function story(front) {
  const mobile = () => innerWidth <= 760;
  const side = v => (mobile() ? { sx: 0, sy: -0.2 } : { sx: v, sy: 0 });
  const whole = { tx: 0, ty: 0.55, tz: 0, fit: 1, night: 0, word: 0 };
  let keys = [], max = 1, run;
  const measure = () => {
    const vh = innerHeight;
    max = Math.max(1, document.documentElement.scrollHeight - vh);
    const key = (sel, state) => {
      const el = document.querySelector(sel);
      return { el, at: el.offsetTop, hold: el.offsetTop + Math.max(0, el.offsetHeight - vh), state };
    };
    keys = [
      key('.hero', { ...whole, az: 0.75, el: 0.16, dist: 11.5, sx: 0, sy: -0.06, word: 1 }),
      key('#side', { ...whole, az: Math.PI / 2, el: 0.06, dist: 11, ...side(0.19) }),
      key('#wheel', { ...whole, az: Math.PI * 0.36, el: 0.05, dist: 4.6, tx: front.x, ty: front.y + 0.05, tz: 0.85, fit: 0.25, ...side(-0.2) }),
      key('#engine', { ...whole, az: Math.PI * 1.22, el: 0.3, dist: 10, ...side(0.19) }),
      key('#wing', { ...whole, az: Math.PI * 1.12, el: 0.26, dist: 5.6, tx: -1.7, ty: 0.85, fit: 0.6, ...side(-0.2) }),
      key('.run', { ...whole, az: Math.PI / 2, el: 0.04, dist: 12, sx: 0, sy: 0.02, night: 1 }),
      key('.end', { ...whole, az: Math.PI * 2.2, el: 0.42, dist: 14, sx: 0, sy: 0.11 }),
    ];
    if (mobile()) {
      // в портрете машина крупнее в три четверти, чем строго сбоку
      const phone = [
        { az: 0.55, el: 0.2, dist: 9.6, sy: -0.04 },
        { az: Math.PI * 0.36, el: 0.1, dist: 9.6, sy: -0.17 },
        { dist: 5.2, sy: -0.17 },
        { az: Math.PI * 1.26, el: 0.34, dist: 8.8, sy: -0.17 },
        { az: Math.PI * 1.14, el: 0.3, dist: 5.4, sy: -0.17 },
        { az: Math.PI * 0.4, el: 0.08, dist: 9.4, sy: 0 },
        { dist: 11.5, sy: 0.08 },
      ];
      keys.forEach((k, n) => Object.assign(k.state, phone[n]));
    }
    run = keys[5];
  };
  frameAt = y => {
    let n = 0;
    while (n < keys.length - 1 && y >= keys[n + 1].at) n++;
    const a = keys[n], b = keys[n + 1];
    const k = b ? THREE.MathUtils.smootherstep(y, a.hold, b.at) : 0;
    const out = {};
    for (const name in a.state) out[name] = a.state[name] + ((b ?? a).state[name] - a.state[name]) * k;
    const r = THREE.MathUtils.clamp((y - run.at) / (run.el.offsetHeight - innerHeight * 1.3), 0, 1);
    out.speed = y > run.hold ? Math.max(0, 1 - (y - run.hold) / (innerHeight * 0.6)) : Math.pow(r, 1.5);
    out.prog = Math.min(1, y / max);
    if (innerWidth <= 760) out.night = 0;
    return out;
  };
  if (matchMedia('(pointer: coarse)').matches) {
    document.querySelector('#again').firstChild.textContent = 'Смахните ещё раз вверх, чтобы вернуться в начало';
  }
  measure();
  new ResizeObserver(measure).observe(document.querySelector('main'));
  addEventListener('resize', measure);

  // точки на деталях машины
  const addSpot = (section, text, pos) => {
    const el = Object.assign(document.createElement('div'), { className: 'spot', innerHTML: `<b>${text}</b>` });
    document.body.append(el);
    spots.push({ el, pos, key: () => keys.find(k => k.el.id === section) });
  };
  addSpot('wheel', 'Карбоновый диск', new THREE.Vector3(front.x, front.y, 0.98));
  addSpot('engine', 'V8 здесь', new THREE.Vector3(-0.9, 0.98, 0));
  addSpot('wing', 'Активное крыло', new THREE.Vector3(-1.85, 1.08, 0));

  // боковая навигация
  const nav = document.querySelector('#dots');
  const names = ['Начало', 'Форма', 'Колёса', 'Двигатель', 'Крыло', 'Рекорд', 'Финал'];
  const dots = keys.map((k, n) => {
    const b = Object.assign(document.createElement('button'), { type: 'button' });
    b.innerHTML = `<span>${names[n]}</span>`;
    b.addEventListener('click', () => {
      const y = keys[n].el.classList.contains('run') ? keys[n].hold : keys[n].at;
      if (lenis) lenis.scrollTo(y, { duration: 2.2 }); else scrollTo(0, y);
    });
    nav.append(b);
    return b;
  });
  const mark = () => {
    let n = 0;
    while (n < keys.length - 1 && scrollY >= keys[n + 1].at - innerHeight / 2) n++;
    dots.forEach((d, i) => d.toggleAttribute('aria-current', i === n));
    canvas.ownerDocument.body.classList.toggle('turn', n === keys.length - 1);
  };
  addEventListener('scroll', mark, { passive: true });
  mark();

  if (!calm) {
    gsap.from('#word span', { yPercent: 70, rotationX: -80, opacity: 0, transformPerspective: 700, duration: 1.6, stagger: 0.09, delay: 0.3, ease: 'expo.out' });
    gsap.from('.hero > *', { y: 30, opacity: 0, duration: 1.2, stagger: 0.12, delay: 0.8, ease: 'expo.out' });
    gsap.utils.toArray('section:not(.hero):not(.run)').forEach(el => {
      const title = new SplitText(el.querySelector('h2'), { type: 'words', mask: 'words' });
      const tl = gsap.timeline({ defaults: { ease: 'expo.out', duration: 1.2 }, scrollTrigger: { trigger: el, start: 'top 55%', toggleActions: 'play none none reverse' } })
        .from(title.words, { yPercent: 110, stagger: 0.07 })
        .from(el.querySelectorAll('p, dl > div'), { y: 28, opacity: 0, stagger: 0.09 }, 0.15);
      const rows = el.querySelectorAll('dl > div');
      if (rows.length) tl.fromTo(rows, { '--l': 0 }, { '--l': 1, stagger: 0.12, duration: 1.4 }, 0.2);
      el.querySelectorAll('dd').forEach(dd => {
        const [, num, unit] = dd.textContent.match(/^(\d+)(.*)$/);
        const c = { n: 0 };
        tl.to(c, { n: +num, duration: 1.3, ease: 'power3.out', onUpdate: () => { dd.textContent = Math.round(c.n) + unit; } }, 0.2);
      });
    });
  }
}

// тонкий поворотный круг с делениями под машиной
const ticks = [];
for (let i = 0; i < 180; i++) {
  const a = i / 180 * Math.PI * 2, r = i % 15 ? 2.85 : 2.75;
  ticks.push(Math.cos(a) * r, 0.002, Math.sin(a) * r, Math.cos(a) * 2.92, 0.002, Math.sin(a) * 2.92);
}
const ring = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(ticks, 3)), new THREE.LineBasicMaterial({ color: 0x66737c, transparent: true, opacity: 0.35, depthWrite: false }));
scene.add(ring);
const kmh = document.querySelector('#kmh'), scale = document.querySelector('#scale'), bar = document.querySelector('#bar');
const point = new THREE.Vector3();
const cards = document.querySelectorAll('section[id] > div');
const hero = document.querySelector('.hero');

const look = { x: 0, y: 0, cx: 0, cy: 0 };
addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !calm) { look.x = e.clientX / innerWidth - 0.5; look.y = e.clientY / innerHeight - 0.5; } });
addEventListener('pointerdown', e => { drag.on = e.pointerType === 'mouse' && innerWidth > 760; drag.x = e.clientX; });
addEventListener('pointerup', () => { drag.on = false; });
addEventListener('pointercancel', () => { drag.on = false; });
addEventListener('pointermove', e => {
  if (!drag.on) return;
  drag.v = -(e.clientX - drag.x) * 0.008;
  drag.offset += drag.v;
  drag.x = e.clientX;
});

let w = 0, h = 0;
const resize = () => {
  w = innerWidth; h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  lastKey = '';
};
addEventListener('resize', resize);
resize();

const day = new THREE.Color('#dfe3e6'), night = new THREE.Color('#05070a'), bg = new THREE.Color(), tint = new THREE.Color();
const dayWord = new THREE.Color('#ffffff'), word = document.querySelector('#word');
const m = new THREE.Matrix4();

gsap.ticker.add((_, dt) => {
  const sec = Math.min(dt / 1000, 0.05);
  const ease = 1 - Math.exp(-sec * 4);
  look.cx += (look.x - look.cx) * ease;
  look.cy += (look.y - look.cy) * ease;
  if (!drag.on) {
    drag.offset += drag.v;
    drag.v *= Math.exp(-sec * 5);
    if (Math.abs(drag.v) < 0.0002) drag.v = 0;
  }
  // одно сглаживание для всего, что зависит от скролла
  if (frameAt) {
    goal = frameAt(scrollY);
    const k = calm || snap ? 1 : 1 - Math.exp(-sec * 3.2);
    snap = false;
    for (const name in goal) {
      // фон и крупная надпись догоняют быстрее камеры: не зависают серыми на быстрой прокрутке
      const q = (name === 'night' || name === 'word') && k < 1 ? 1 - Math.exp(-sec * 9) : k;
      s[name] = (s[name] ?? goal[name]) + (goal[name] - (s[name] ?? goal[name])) * q;
      if (Math.abs(goal[name] - s[name]) < 0.0004) s[name] = goal[name];
    }
  }
  const speed = calm ? 0 : s.speed;
  for (const card of cards) {
    const top = card.getBoundingClientRect().top;
    const stick = parseFloat(getComputedStyle(card).top) || 0;
    const o = THREE.MathUtils.clamp(top < stick ? 1 - (stick - top) / 90 : 1 - (top - stick) / (innerHeight * 0.28), 0, 1).toFixed(3);
    if (card.style.opacity !== o) card.style.opacity = o;
  }
  // заголовок первого экрана гаснет, пока не наехал на машину
  const fade = THREE.MathUtils.clamp(1 - scrollY / (innerHeight * 0.3), 0, 1).toFixed(3);
  if (hero.style.opacity !== fade) hero.style.opacity = fade;
  // на быстрой прокрутке камера отъезжает, чтобы машина оставалась в кадре целиком
  const behind = goal && !calm ? Math.min(1, Math.abs(goal.az - s.az) * 0.6 + Math.abs(goal.dist - s.dist) * 0.08) : 0;
  lag += (behind - lag) * (1 - Math.exp(-sec * 5));
  if (lag < 0.002) lag = 0;
  const x = vehicle.position.x;

  // ничего не изменилось: не тратим GPU и батарею
  const key = [s.az, s.el, s.dist, s.sx, s.sy, s.tx, s.ty, s.tz, s.night, s.intro, s.speed, s.word ?? 1, s.prog ?? 0, drag.offset, look.cx, look.cy, x, lag, glass ? scrollY : 0].map(n => n.toFixed(4)).join();
  if (speed < 0.001 && key === lastKey) return;
  lastKey = key;

  // слабое устройство: один раз за раз снижаем разрешение
  slow += dt > 24 ? 1 : 0;
  if (++frames === 90) {
    if (slow > 45 && ratio > 1) { ratio = Math.max(1, ratio - 0.25); renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); }
    frames = slow = 0;
  }

  bg.lerpColors(day, night, s.night);
  const css = bg.getStyle();
  if (css !== document.documentElement.style.backgroundColor) {
    document.documentElement.style.backgroundColor = css;
    word.style.color = tint.copy(bg).lerp(dayWord, 1 - s.night).getStyle();
    document.body.classList.toggle('night', s.night > 0.5);
  }
  const az = s.az + s.intro * 1.2 + drag.offset + look.cx * 0.14;
  const el = Math.max(0.03, s.el + look.cy * 0.06);
  // на узком экране камера отъезжает, чтобы машина помещалась
  const dist = (s.dist + s.intro * 6) * (1 + (Math.max(1, 1.1 / camera.aspect) - 1) * s.fit) + lag * 4;
  camera.position.set(s.tx + Math.cos(az) * Math.cos(el) * dist, s.ty + Math.sin(el) * dist, s.tz + Math.sin(az) * Math.cos(el) * dist);
  // на разгоне камера дрожит и расширяет угол обзора
  const shake = speed * speed * 0.012;
  camera.position.y += (Math.random() - 0.5) * shake;
  camera.lookAt(s.tx, s.ty, s.tz);
  camera.fov = 28 + speed * speed * 9;
  camera.far = dist + 40;
  camera.setViewOffset(w, h, -s.sx * w, -s.sy * h, w, h);

  // колёса катятся от проезда и от разгона
  const roll = (x - lastX) / radius + speed * 40 * sec;
  lastX = x;
  for (const p of wheels) p.rotation.z -= roll;
  streaks.visible = speed > 0.01 && s.night > 0.05;
  if (streaks.visible) {
    streaks.material.opacity = Math.min(1, speed * 2) * s.night * 0.75;
    seeds.forEach((p, i) => {
      p.x -= speed * 45 * sec;
      if (p.x < -15) p.x += 30;
      m.makeScale(p.l * (0.2 + speed * 2.5), 1, 1).setPosition(p.x, p.y, p.z);
      streaks.setMatrixAt(i, m);
    });
    streaks.instanceMatrix.needsUpdate = true;
  }
  bar.style.transform = `scaleX(${s.prog ?? 0})`;
  word.style.opacity = s.word ?? 1;
  word.style.transform = `translateY(${((s.word ?? 1) - 1) * 30}%)`;
  kmh.textContent = Math.round(447 * s.speed);
  scale.style.setProperty('--v', s.speed);
  ring.rotation.y = -s.az * 0.35 - drag.offset;
  ring.material.opacity = 0.35 * (1 - s.night);
  if (glass) {
    const u = glass.uniforms;
    u.alpha.value = (1 - (s.word ?? 1)) * (1 - s.night);
    u.shift.value = Math.sin((s.prog ?? 0) * 14) * 0.02;
  }
  renderer.render(scene, camera);
  if (glass && innerWidth <= 760) glass.render(cards, bg);

  for (const spot of spots) {
    const key = spot.key();
    // точка видна, только когда камера почти доехала до своего ракурса
    const off = key && goal ? Math.abs(s.az - key.state.az) + Math.abs(s.dist - key.state.dist) * 0.2 : 9;
    point.copy(spot.pos).project(camera);
    spot.el.style.opacity = Math.max(0, 1 - off * 4) * (vehicle.position.x > -0.05 ? 1 : 0);
    spot.el.style.translate = `${(point.x + 1) / 2 * w}px ${(1 - point.y) / 2 * h}px`;
  }
});
