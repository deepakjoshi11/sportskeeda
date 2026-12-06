import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { duration, stagger } from '../lib/motion';

let dispose: (() => void) | undefined;
let previousPath = location.pathname;
const motion = matchMedia('(prefers-reduced-motion: reduce)');

async function initialize() {
  dispose?.();
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const header = document.querySelector<HTMLElement>('.masthead');
  const progress = header?.querySelector<HTMLElement>('.sk-progress');
  const nativeProgress = CSS.supports('animation-timeline: scroll()');
  // Phones and tablets keep native scrolling: smooth-scroll emulation stutters next to ad iframes.
  const lenis = !motion.matches && matchMedia('(hover: hover) and (pointer: fine)').matches ? new Lenis({
    autoRaf: true, anchors: { offset: -(header?.offsetHeight ?? 0) }, stopInertiaOnNavigate: true,
    prevent: element => Boolean(element.closest('[popover], table, pre')),
  }) : undefined;
  let revert: (() => void) | undefined;
  let previousY = scrollY;
  function updateScroll() {
    const y = scrollY;
    header?.toggleAttribute('data-scrolled', y > 12);
    if (Math.abs(y - previousY) > 2) {
      header?.toggleAttribute('data-scrolling-down', y > 80 && y > previousY && !header.matches(':focus-within'));
    }
    previousY = y;
    if (progress && !nativeProgress) {
      const distance = document.documentElement.scrollHeight - innerHeight;
      progress.style.transform = `scaleX(${distance > 0 ? y / distance : 0})`;
    }
  }
  addEventListener('scroll', updateScroll, { passive: true, signal });
  updateScroll();
  function updateVisibility() {
    if (document.hidden) lenis?.stop();
    else lenis?.start();
  }
  document.addEventListener('visibilitychange', updateVisibility, { signal });
  dispose = () => { lifetime.abort(); lenis?.destroy(); revert?.(); };
  const sportPath = /^\/desk\/(football|cricket|basketball)\/?$/;
  if (!motion.matches && previousPath !== location.pathname && sportPath.test(previousPath) && sportPath.test(location.pathname)) {
    const ball = document.createElement('span');
    ball.className = 'sk-sport-wipe';
    ball.setAttribute('aria-hidden', 'true');
    ball.textContent = '⚽';
    document.body.append(ball);
    const animation = ball.animate([
      { transform: 'translateX(-3rem) rotate(0deg)', opacity: 0 },
      { opacity: 1, offset: .25 },
      { transform: 'translateX(102vw) rotate(480deg)', opacity: 0 },
    ], { duration: 400, easing: 'ease-out' });
    animation.finished.then(() => ball.remove(), () => ball.remove());
    signal.addEventListener('abort', () => animation.cancel(), { once: true });
  }
  previousPath = location.pathname;

  const scope = document.querySelector<HTMLElement>('#content');
  // Scroll-triggered reveal effects are desktop-only; phones show content immediately.
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  if (motion.matches || !scope?.querySelector('[data-reveal], [data-stagger], [data-parallax], [data-count], [data-accent]')) return;
  const [{ gsap }, { ScrollTrigger }] = await Promise.all([import('gsap'), import('gsap/ScrollTrigger')]);
  if (signal.aborted) return;
  gsap.registerPlugin(ScrollTrigger);
  const context = gsap.context(() => {
    const reveal = (targets: Element | Element[], trigger: Element, delay = 0) => {
      if (trigger.getBoundingClientRect().top < innerHeight) return;
      gsap.from(targets, { y: 30, scale: .96, opacity: 0, duration: duration.reveal, stagger: delay,
        ease: 'power3.out', scrollTrigger: { trigger, start: 'top 92%', once: true } });
    };
    scope.querySelectorAll('[data-reveal]').forEach(target => reveal(target, target));
    scope.querySelectorAll('[data-stagger]').forEach(target => reveal([...target.children], target, stagger));
    scope.querySelectorAll<HTMLElement>('[data-parallax]').forEach(target => {
      const strength = Number(target.dataset.parallax);
      if (!Number.isFinite(strength)) return;
      gsap.to(target, { yPercent: -Math.max(0, Math.min(strength, .5)) * 100, ease: 'none',
        scrollTrigger: { trigger: target.parentElement ?? target, scrub: true } });
    });
    scope.querySelectorAll<HTMLElement>('[data-count]').forEach(target => {
      const total = Number(target.dataset.count);
      if (!Number.isFinite(total)) return;
      const value = { count: 0 };
      const original = target.textContent;
      gsap.to(value, { count: total, duration: duration.reveal,
        scrollTrigger: { trigger: target, start: 'top 90%', once: true },
        onUpdate: () => { target.textContent = String(Math.round(value.count)); },
      });
      signal.addEventListener('abort', () => { target.textContent = original; }, { once: true });
    });
    scope.querySelectorAll<HTMLElement>('[data-accent]').forEach(target => {
      const set = () => document.documentElement.style.setProperty('--accent', target.dataset.accent ?? '#22c3a6');
      ScrollTrigger.create({ trigger: target, start: 'top 65%', end: 'bottom 35%', onEnter: set, onEnterBack: set });
    });
  }, scope);
  revert = () => { context.revert(); document.documentElement.style.removeProperty('--accent'); };
}
document.addEventListener('astro:page-load', () => { void initialize().catch(console.error); });
document.addEventListener('astro:before-swap', () => dispose?.());
motion.addEventListener('change', () => { void initialize().catch(console.error); });
