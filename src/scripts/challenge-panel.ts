type Challenge = {
  id: string; type: string; sport: string; question: string;
  clues: (number | string)[] | null; options: string[]; answerIndex: number; fact: string;
};

const icons: Record<string, string> = {
  football: '⚽', cricket: '🏏', basketball: '🏀', tennis: '🎾', f1: '🏎️',
  olympics: '🏅', india: '🇮🇳', legends: '🏆', rules: '📋',
};
function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
}
function shuffle<T>(values: T[]) {
  const copy = [...values];
  for (let index = copy.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
}

class ChallengePanel extends HTMLElement {
  private timer = 0;
  private feedbackTimer = 0;
  private observer?: IntersectionObserver;
  private lifetime?: AbortController;
  private bank: Challenge[] = [];
  private seen = new Set<string>();
  private question?: Challenge;
  private state = { xp: 0, streak: 0, best: 0 };
  private round = 0;
  private score = 0;
  private roundBest = 0;
  private roundStreak = 0;
  private locked = true;
  private ready = false;

  private get stage() { return this.querySelector<HTMLElement>('[data-stage]')!; }
  private reduced = matchMedia('(prefers-reduced-motion: reduce)');

  connectedCallback() {
    this.lifetime = new AbortController();
    const { signal } = this.lifetime;
    this.ready = false;
    try {
      const saved = JSON.parse(localStorage.getItem('sk-hero-challenge-v1') || '{}');
      this.seen = new Set(Array.isArray(saved.seen) ? saved.seen : []);
      for (const key of ['xp', 'streak', 'best'] as const) {
        if (Number.isSafeInteger(saved[key]) && saved[key] >= 0) this.state[key] = saved[key];
      }
    } catch {}
    const start = this.querySelector<HTMLButtonElement>('[data-start]');
    const activate = () => { void this.start(); };
    start?.addEventListener('click', activate, { signal });
    this.addEventListener('keydown', event => {
      const key = (event as KeyboardEvent).key;
      if (this.locked || (event.target instanceof HTMLInputElement) || !/^[1-9]$/.test(key)) return;
      const option = this.stage.querySelectorAll<HTMLButtonElement>('[data-choice]')[Number(key) - 1];
      if (option) { event.preventDefault(); option.click(); }
    }, { signal });
    this.observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        this.observer?.disconnect();
        activate();
      }
    }, { threshold: .25 });
    this.observer.observe(this);
  }

  disconnectedCallback() {
    this.lifetime?.abort();
    this.observer?.disconnect();
    clearTimeout(this.timer);
    clearTimeout(this.feedbackTimer);
    this.locked = true;
  }

  private persist() {
    try { localStorage.setItem('sk-hero-challenge-v1', JSON.stringify({ ...this.state, seen: [...this.seen] })); } catch {}
    this.querySelector('[data-score]')!.textContent = `${this.state.xp} XP`;
    this.querySelector('[data-streak]')!.textContent = `🔥 ${this.state.streak}`;
  }

  private async start() {
    if (this.ready) return;
    this.ready = true;
    const signal = this.lifetime?.signal;
    try {
      const { default: bank } = await import('../data/challenges.json');
      if (signal?.aborted) return;
      this.bank = bank as Challenge[];
      this.show();
    } catch {
      if (signal?.aborted) return;
      this.ready = false;
      const start = this.querySelector('[data-start]');
      if (start) start.textContent = 'Retry loading challenge';
    }
  }

  private animate(node: Element, frames: Keyframe[], duration: number) {
    return node.animate(this.reduced.matches ? [{ opacity: .8 }, { opacity: 1 }] : frames, {
      duration: this.reduced.matches ? 120 : duration, easing: 'cubic-bezier(.22,1,.36,1)',
    });
  }

  private show() {
    this.persist();
    if (this.round === 5) { this.summary(); return; }
    let available = this.bank.filter(question => !this.seen.has(question.id));
    if (!available.length) { this.seen.clear(); available = this.bank; }
    const different = available.filter(question => question.type !== this.question?.type);
    const question = this.question = !this.round && !this.seen.size
      ? available.find(item => item.id === 'hero-0') ?? available[0]
      : shuffle(different.length ? different : available)[0];
    this.locked = false;
    this.dataset.kind = question.type;
    this.querySelector('[data-sport-icon]')!.textContent = icons[question.sport] ?? '🏅';
    const dots = this.querySelector('[data-dots]')!;
    dots.textContent = '●'.repeat(this.round + 1) + '○'.repeat(4 - this.round);
    dots.setAttribute('aria-label', `Challenge ${this.round + 1} of 5`);
    const heading = element('h2', question.question);
    heading.tabIndex = -1;
    const keepFocus = this.contains(document.activeElement);
    const clue = element('div', '', 'sk-game-clues');
    if (question.type === 'emoji') {
      for (const [index, symbol] of (question.clues ?? []).entries()) {
        if (index) clue.append(element('small', '+'));
        clue.append(element('span', String(symbol)));
      }
      clue.append(element('small', '='), element('span', '?', 'sk-game-mark'));
    } else if (question.type === 'higher') clue.textContent = '⚡  VS  ⚡';
    else if (question.type === 'truefalse') clue.textContent = '← False  /  True →';
    else clue.textContent = icons[question.sport] ?? '🏆';
    const bar = this.makeBar(12000);
    const controls = element('div', '', 'sk-game-options');
    if (question.type === 'number' && question.clues) {
      const [minimum, maximum, step] = question.clues.map(Number);
      const input = element('input');
      input.type = 'range'; input.min = String(minimum); input.max = String(maximum); input.step = String(step);
      input.value = String(minimum);
      input.setAttribute('aria-label', 'Your numeric answer');
      const output = element('output', input.value);
      input.addEventListener('input', () => { output.value = input.value; });
      const submit = element('button', 'Lock in →');
      submit.type = 'button';
      submit.addEventListener('click', () => this.answer(input.value === question.options[question.answerIndex]));
      controls.append(input, output, submit);
    } else {
      const choices = shuffle(question.options.map((text, index) => ({ text, index })));
      for (const [order, choice] of choices.entries()) {
        const button = element('button');
        button.type = 'button';
        button.dataset.choice = '';
        if (question.type === 'odd') button.append(element('span', String(question.clues?.[choice.index] ?? '')));
        button.append(element('span', choice.text), element('kbd', String(order + 1)));
        button.addEventListener('click', () => this.answer(choice.index === question.answerIndex));
        controls.append(button);
      }
      if (question.type === 'truefalse') {
        let startX = 0;
        clue.addEventListener('pointerdown', event => { startX = event.clientX; clue.setPointerCapture(event.pointerId); });
        clue.addEventListener('pointerup', event => {
          const distance = event.clientX - startX;
          if (Math.abs(distance) > 35) this.answer((distance > 0 ? 'true' : 'false') === question.options[question.answerIndex].toLowerCase());
        });
      }
    }
    this.stage.replaceChildren(heading, clue, bar, controls);
    this.animate(this.stage, [{ transform: 'translateX(16px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 320);
    if (keepFocus) heading.focus({ preventScroll: true });
    this.timer = window.setTimeout(() => this.answer(false, true), 12000);
  }

  private makeBar(ms: number) {
    const bar = element('div', '', 'sk-game-timer');
    bar.setAttribute('aria-hidden', 'true');
    const fill = element('span');
    bar.append(fill);
    requestAnimationFrame(() => {
      fill.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: ms, fill: 'forwards' });
    });
    return bar;
  }

  private answer(won: boolean, timeout = false) {
    if (this.locked || !this.question) return;
    this.locked = true;
    clearTimeout(this.timer);
    const question = this.question;
    const keepFocus = this.contains(document.activeElement);
    this.seen.add(question.id);
    this.round++;
    this.roundStreak = won ? this.roundStreak + 1 : 0;
    this.roundBest = Math.max(this.roundBest, this.roundStreak);
    this.state.streak = won ? this.state.streak + 1 : 0;
    this.state.best = Math.max(this.state.best, this.state.streak);
    if (won) { this.score += 10; this.state.xp += 10; }
    this.persist();
    this.dataset.kind = won ? 'win' : 'lose';
    const title = element('h2', won ? 'You nailed it!' : timeout ? 'Time’s up!' : shuffle(['So close!', 'Not this time', 'Next one is yours'])[0]);
    title.tabIndex = -1;
    const result = element('div', '', 'sk-game-result');
    result.setAttribute('aria-live', 'polite');
    const answer = element('strong', (won ? '🏆 ' : 'Answer: ') + question.options[question.answerIndex]);
    const reward = element('p', won ? `+10 XP · 🔥 ×${this.state.streak}` : 'Keep going');
    result.append(title, reward, answer, element('p', question.fact));
    if (won) this.countUp(reward, 10, value => `+${value} XP · 🔥 ×${this.state.streak}`);
    if (!timeout && !this.reduced.matches) navigator.vibrate?.(won ? 25 : 45);
    if (question.type === 'higher') {
      for (const [index, number] of (question.clues ?? []).entries()) {
        const stat = element('small', `${question.options[index]}: ${number}`);
        result.append(stat);
        this.countUp(stat, Number(number), value => `${question.options[index]}: ${value}`);
      }
    }
    result.append(this.makeBar(2000));
    this.stage.replaceChildren(result);
    if (keepFocus) title.focus({ preventScroll: true });
    this.animate(result, won
      ? [{ transform: 'scale(.92)', opacity: 0 }, { transform: 'scale(1.03)' }, { transform: 'scale(1)', opacity: 1 }]
      : [{ transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'none' }], 380);
    if (won && !this.reduced.matches) {
      const canvas = element('canvas', '', 'sk-game-confetti');
      canvas.setAttribute('aria-hidden', 'true');
      result.append(canvas);
      void import('canvas-confetti').then(({ default: confetti }) => {
        if (canvas.isConnected) void confetti.create(canvas, { resize: true })({
          particleCount: 28, spread: 74, ticks: 40, startVelocity: 14, disableForReducedMotion: true,
        });
      }).catch(() => {});
    }
    this.feedbackTimer = window.setTimeout(() => this.show(), 2000);
  }

  private countUp(node: HTMLElement, total: number, label: (value: number) => string) {
    if (this.reduced.matches) return;
    const started = performance.now();
    const tick = (now: number) => {
      if (!node.isConnected) return;
      const progress = Math.min(1, (now - started) / 380);
      node.textContent = label(Math.round(total * progress));
      if (progress < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  private summary() {
    this.dataset.kind = 'summary';
    const title = element('h2', this.score >= 40 ? 'Hall of Famer' : this.score >= 20 ? 'Pro' : 'Rookie');
    const button = element('button', 'Play again ↻');
    button.type = 'button';
    button.addEventListener('click', () => {
      this.round = this.score = this.roundBest = this.roundStreak = 0;
      this.show();
    });
    const keepFocus = this.contains(document.activeElement);
    this.stage.replaceChildren(title, element('p', `${this.score} / 50 XP · Best streak this round: ${this.roundBest}`), button);
    if (keepFocus) button.focus({ preventScroll: true });
  }
}
if (!customElements.get('sk-challenge')) customElements.define('sk-challenge', ChallengePanel);

