// Тахометр на время загрузки: стрелка идёт за настоящим прогрессом, в конце шторка открывает машину.
import gsap from 'gsap';

export function createLoader(calm) {
  const root = document.querySelector('#load');
  const num = root.querySelector('output');
  const started = performance.now();
  const view = { p: 0 };
  let target = 0.05;

  const tick = () => {
    target = Math.min(0.9, target + 0.0006); // не замирает, даже если сервер не сообщил размер
    view.p += (target - view.p) * 0.07;
    root.style.setProperty('--p', view.p.toFixed(4));
    num.textContent = Math.round(view.p * 100);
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
        onUpdate() { root.style.setProperty('--p', view.p); num.textContent = Math.round(view.p * 100); },
      });
      if (calm) { root.remove(); return; }
      root.classList.add('redline');
      return new Promise(resolve => {
        gsap.timeline({ delay: 0.25, onComplete: () => root.remove() })
          .to(root.children, { y: -40, opacity: 0, duration: 0.55, stagger: 0.05, ease: 'power3.in' })
          .add(resolve, '-=0.05')
          .to(root, { clipPath: 'ellipse(150% 0% at 50% 0%)', duration: 1.25, ease: 'expo.inOut' }, '-=0.1');
      });
    },
  };
}
