// Жидкое стекло: после отрисовки сцены копируем кадр и рисуем под каждой карточкой линзу,
// которая преломляет его. Работает везде, где есть WebGL, в том числе на iPhone.
import * as THREE from 'three';

// крупные буквы за машиной, чтобы стеклу было что искажать
function backdrop() {
  const c = Object.assign(document.createElement('canvas'), { width: 750, height: 1624 });
  const g = c.getContext('2d');
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  [['AGERA', 'rgba(15,20,24,.08)'], ['RS 447', 'rgba(255,90,10,.5)'], ['AGERA', 'rgba(15,20,24,.55)']].forEach(([word, color], i) => {
    g.fillStyle = color;
    g.font = "800 100px 'Unbounded Variable', sans-serif";
    g.font = `800 ${Math.floor(100 * 520 / g.measureText(word).width)}px 'Unbounded Variable', sans-serif`;
    g.fillText(word, 375, 930 + i * 135);
  });
  const map = new THREE.CanvasTexture(c);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, alpha: { value: 0 }, shift: { value: 0 } },
    vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D map; uniform float alpha, shift; varying vec2 v; void main() { vec4 t = texture2D(map, vec2(v.x + shift, v.y)); gl_FragColor = vec4(t.rgb, t.a * alpha); }',
    blending: THREE.CustomBlending, depthTest: false, depthWrite: false,
  }));
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}

export function createGlass(renderer, scene) {
  const back = backdrop();
  scene.add(back);
  const uniforms = {
    frame: { value: null }, res: { value: new THREE.Vector2() }, center: { value: new THREE.Vector2() },
    halfSize: { value: new THREE.Vector2() }, radius: { value: 0 }, px: { value: 1 }, bg: { value: new THREE.Vector3() },
  };
  const lens = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms, transparent: true, depthTest: false, depthWrite: false,
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */`
      uniform sampler2D frame; uniform vec2 res, center, halfSize; uniform float radius, px; uniform vec3 bg;
      float box(vec2 p) { vec2 q = abs(p) - halfSize + radius; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius; }
      vec3 at(vec2 p) { vec4 t = texture2D(frame, p / res); return t.rgb + bg * (1.0 - t.a); }
      void main() {
        vec2 p = gl_FragCoord.xy - center;
        float d = box(p);
        if (d > 0.5) discard;
        vec2 n = normalize(vec2(box(p + vec2(1, 0)) - box(p - vec2(1, 0)), box(p + vec2(0, 1)) - box(p - vec2(0, 1))) + 1e-5);
        float bevel = 34.0 * px;
        float edge = clamp(1.0 + d / bevel, 0.0, 1.0);
        // у кромки толстое выпуклое стекло тянет картинку из глубины
        vec2 bend = -n * pow(edge, 2.2) * bevel * 2.1;
        vec2 from = gl_FragCoord.xy + bend;
        vec3 col = vec3(0.0);
        for (int i = 0; i < 16; i++) {
          float a = float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 16.0) * 3.5 * px * (1.0 - edge * 0.8);
          vec2 o = from + vec2(cos(a), sin(a)) * r;
          col += vec3(at(o + bend * 0.12).r, at(o).g, at(o - bend * 0.12).b);
        }
        col /= 16.0;
        col = mix(col, vec3(1.0), 0.42 * (1.0 - edge));
        float light = dot(n, normalize(vec2(-0.55, 0.83)));
        col += pow(edge, 7.0) * (0.25 + 0.75 * pow(abs(light), 3.0));
        col *= 1.0 - 0.07 * smoothstep(0.45, 0.8, edge) * (1.0 - smoothstep(0.8, 1.0, edge));
        gl_FragColor = vec4(col, clamp(0.5 - d, 0.0, 1.0));
      }`,
  }));
  lens.frustumCulled = false;
  const pass = new THREE.Scene().add(lens);
  const flat = new THREE.OrthographicCamera();
  const size = new THREE.Vector2();
  let frame;

  return {
    back,
    render(cards, bg) {
      renderer.getDrawingBufferSize(size);
      const px = renderer.getPixelRatio();
      const rects = [...cards].map(c => c.getBoundingClientRect()).filter(r => r.bottom > 0 && r.top < innerHeight);
      if (!rects.length) return;
      if (!frame || frame.image.width !== size.x || frame.image.height !== size.y) {
        frame?.dispose();
        frame = new THREE.FramebufferTexture(size.x, size.y);
        frame.minFilter = frame.magFilter = THREE.LinearFilter;
      }
      renderer.copyFramebufferToTexture(frame);
      uniforms.frame.value = frame;
      uniforms.res.value.copy(size);
      uniforms.px.value = px;
      const rgb = bg.getRGB({}, THREE.SRGBColorSpace);
      uniforms.bg.value.set(rgb.r, rgb.g, rgb.b);
      renderer.autoClear = false;
      for (const r of rects) {
        uniforms.center.value.set((r.left + r.width / 2) * px, size.y - (r.top + r.height / 2) * px);
        uniforms.halfSize.value.set(r.width / 2 * px, r.height / 2 * px);
        uniforms.radius.value = 30 * px;
        renderer.render(pass, flat);
      }
      renderer.autoClear = true;
    },
  };
}
