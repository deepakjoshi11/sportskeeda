export const duration = { screen: .4, reveal: .6 };
export const easing = 'cubic-bezier(.22,1,.36,1)';
export const stagger = .07;
const pair = (old: string, incoming: string) => ({
  old: { name: old, duration: `${duration.screen}s`, easing, fillMode: 'both' as const },
  new: { name: incoming, duration: `${duration.screen}s`, easing, fillMode: 'both' as const },
});
export const screenTransition = {
  forwards: pair('sk-exit-left', 'sk-enter-right'),
  backwards: pair('sk-exit-right', 'sk-enter-left'),
};
