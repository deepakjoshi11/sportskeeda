let currentArticle: Element | null = null;

function send(kind: 'view' | 'game', path: string) {
  if (!path || location.protocol !== 'https:') return;
  void fetch('/cms/metrics', {
    method: 'POST', credentials: 'omit', keepalive: true,
    body: new URLSearchParams({ kind, path }),
  }).catch(() => {});
}

document.addEventListener('astro:page-load', () => {
  const article = document.querySelector('[data-reading]');
  if (article && article !== currentArticle) send('view', location.pathname);
  currentArticle = article;
});

document.addEventListener('click', event => {
  if (!(event.target instanceof Element)) return;
  const target = event.target.closest('sk-challenge [data-start], [data-quiz-start], [data-quiz-option], .sk-stats-toggle, .sk-reading-play a');
  if (!target) return;
  if (target.matches('[data-quiz-option]') && document.querySelector('[data-quiz-start]:not([hidden])')) return;
  const key = target.matches('.sk-stats-toggle') ? '/game/dare-to-play/'
    : target.matches('sk-challenge [data-start], .sk-reading-play a') ? '/game/quick-play/' : location.pathname;
  const panel = target.closest('[data-article-quiz]');
  if (panel) {
    if (panel.hasAttribute('data-analytics-started')) return;
    panel.setAttribute('data-analytics-started', '');
  }
  send('game', key);
}, { capture: true });
