const indiaClock = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
});

document.addEventListener('astro:page-load', () => {
  const clock = document.querySelector<HTMLTimeElement>('[data-dispatch-clock]');
  const replay = document.querySelector<HTMLButtonElement>('#sk-replay');
  const mark = document.querySelector('.masthead .sk-mark');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let cancelFlight: (() => void) | undefined;
  let reachedBottom = false;

  function updateClock() {
    if (!clock) return;
    const now = new Date();
    clock.dateTime = now.toISOString();
    clock.textContent = indiaClock.format(now) + ' IST';
  }
  updateClock();
  const clockTimer = window.setInterval(updateClock, 1000);

  function playIntro() {
    if (!mark || motion.matches || cancelFlight || !mark.isConnected) return;
    const kickoff = document.createElement('div');
    kickoff.className = 'sk-kickoff';
    kickoff.setAttribute('aria-hidden', 'true');
    const player = document.createElement('span');
    player.className = 'sk-kick-player';
    player.append(document.createElement('i'));
    const ball = document.createElement('span');
    ball.className = 'sk-kick-ball';
    ball.textContent = '⚽';
    kickoff.append(player, ball);
    document.body.append(kickoff);
    const target = mark.getBoundingClientRect();
    const origin = ball.getBoundingClientRect();
    const flight = ball.animate([
      { transform: 'translate(0,0) scale(1) rotate(0deg)' },
      { transform: 'translate(20vw,-38vh) scale(.85) rotate(330deg)', offset: .55 },
      { transform: `translate(${target.left - origin.left}px,${target.top - origin.top}px) scale(.65) rotate(720deg)` },
    ], { delay: 360, duration: 1120, easing: 'cubic-bezier(.35,.12,.38,1)', fill: 'forwards' });
    cancelFlight = () => { flight.cancel(); kickoff.remove(); };
    void flight.finished.then(() => {
      document.querySelector('.masthead .sk-wordmark')?.animate([
        { opacity: .65, transform: 'translateX(-4px)' },
        { opacity: 1, transform: 'translateX(0)' },
      ], { duration: 420, easing: 'ease-out' });
    }, () => {}).finally(() => { kickoff.remove(); cancelFlight = undefined; });
  }

  function onScroll() {
    const root = document.scrollingElement;
    if (!root) return;
    const scrollRange = root.scrollHeight - innerHeight;
    if (scrollRange > 128 && root.scrollTop >= scrollRange - 32) reachedBottom = true;
    if (reachedBottom && root.scrollTop <= 16) {
      reachedBottom = false;
      playIntro();
    }
  }
  function onKey(event: KeyboardEvent) { if (event.key === 'Escape') cancelFlight?.(); }
  replay?.addEventListener('click', playIntro);
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('keydown', onKey);
  requestAnimationFrame(playIntro);
  document.addEventListener('astro:before-swap', () => {
    window.clearInterval(clockTimer);
    cancelFlight?.();
    replay?.removeEventListener('click', playIntro);
    removeEventListener('scroll', onScroll);
    removeEventListener('keydown', onKey);
  }, { once: true });
});
