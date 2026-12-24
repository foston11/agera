// Тахометр на время загрузки: стрелка идёт за настоящим прогрессом, в конце шторка открывает машину.
import gsap from 'gsap';

export function createLoader(calm) {
  const root = document.querySelector('#load');
  const num = root.querySelector('output');
  const started = performance.now();
  const view = { p: 0 };
  let target = 0.05;

  // деления тахометра: загораются по очереди от янтарного к красному и выдвигаются наружу
  const svg = root.querySelector('svg');
  const ticks = Array.from({ length: 55 }, (_, i) => {
    const a = (135 + i * 5) * Math.PI / 180, x = Math.cos(a), y = Math.sin(a), inner = i % 9 ? 86 : 80;
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    for (const [k, v] of Object.entries({ x1: 100 + x * inner, y1: 100 + y * inner, x2: 100 + x * 95, y2: 100 + y * 95 })) line.setAttribute(k, v.toFixed(2));
    line.style.cssText = `--c:hsl(${36 - i / 54 * 34} 100% 52%);--x:${(x * 4).toFixed(2)}px;--y:${(y * 4).toFixed(2)}px`;
    svg.append(line);
    return line;
  });
  const draw = () => {
    root.style.setProperty('--p', view.p.toFixed(4));
    num.textContent = Math.round(view.p * 447);
    ticks.forEach((t, i) => t.classList.toggle('on', i / 54 <= view.p));
  };

  const tick = () => {
    target = Math.min(0.9, target + 0.0006); // не замирает, даже если сервер не сообщил размер
    view.p += (target - view.p) * 0.07;
    draw();
  };
  gsap.ticker.add(tick);

  return {
    set(share) { target = Math.max(target, share * 0.9); },
    fail(text) { gsap.ticker.remove(tick); const p = root.querySelector('p'); p.textContent = text; p.style.cssText = 'font-size:14px;letter-spacing:0;text-indent:0;color:#0f1418;background:none'; },
    // вернёт управление в момент, когда шторка начинает открываться
    async done() {
      const wait = 1700 - (performance.now() - started);
      if (wait > 0) await new Promise(r => setTimeout(r, wait));
      gsap.ticker.remove(tick);
      await gsap.to(view, {
        p: 1, duration: calm ? 0 : 0.7, ease: 'power2.inOut',
        onUpdate: draw,
      });
      if (calm) { root.remove(); return; }
      root.classList.add('redline');
      await new Promise(r => setTimeout(r, 360));
      root.querySelectorAll('.dial, p span').forEach(el => { el.style.animation = 'none'; });
      const sweep = Object.assign(document.createElement('div'), { id: 'sweep' });
      root.before(sweep);
      const open = { clipPath: 'ellipse(150% 0% at 50% 0%)', duration: 1.15, ease: 'expo.inOut' };
      return new Promise(resolve => {
        gsap.timeline({ delay: 0.35, onComplete: () => { root.remove(); sweep.remove(); } })
          .to(root.querySelectorAll('p span'), { yPercent: -130, duration: 0.45, stagger: 0.05, ease: 'power3.in' })
          .to(root.querySelector('.dial'), { scale: 1.35, opacity: 0, duration: 0.6, ease: 'power3.in' }, 0.05)
          .add(resolve, '-=0.05')
          .to(root, open, '<')
          .to(sweep, open, '<0.14');
      });
    },
  };
}
