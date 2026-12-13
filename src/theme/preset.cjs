/** Tailwind preset for Labeling Hub — maps theme tokens (src/theme/tokens.css) to utilities. */
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;
const scale = (prefix, steps) => Object.fromEntries(steps.map((s) => [s, v(`${prefix}-${s}`)]));

module.exports = {
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        brand: { ...scale('brand', [50, 100, 200, 300, 400, 500, 600, 700, 800, 900]), DEFAULT: v('brand-500') },
        ink: scale('ink', [600, 700, 800, 900]),
        bg: v('bg'),
        surface: { DEFAULT: v('surface'), 2: v('surface-2'), 3: v('surface-3') },
        line: { DEFAULT: v('border'), strong: v('border-strong') },
        fg: { DEFAULT: v('text'), muted: v('text-muted'), subtle: v('text-subtle') },
        sidebar: { DEFAULT: v('sidebar'), text: v('sidebar-text'), active: v('sidebar-active') },
        danger: { DEFAULT: v('danger'), bg: v('danger-bg'), fg: v('danger-fg') },
        success: v('success'),
        warning: v('warning'),
        st: Object.fromEntries(
          ['green', 'pink', 'orange', 'blue', 'yellow', 'violet', 'slate', 'coral'].flatMap((t) => [
            [`${t}`, v(`st-${t}-raw`)],
            [`${t}-bg`, v(`st-${t}-bg`)],
            [`${t}-fg`, v(`st-${t}-fg`)],
          ]),
        ),
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      borderRadius: { xl: '0.875rem', '2xl': '1rem' },
      boxShadow: {
        soft: '0 1px 2px rgb(var(--shadow-color) / 0.04), 0 2px 8px rgb(var(--shadow-color) / 0.05)',
        card: '0 1px 2px rgb(var(--shadow-color) / 0.05), 0 8px 24px rgb(var(--shadow-color) / 0.06)',
        pop: '0 4px 12px rgb(var(--shadow-color) / 0.10), 0 24px 48px rgb(var(--shadow-color) / 0.14)',
      },
      transitionDuration: { DEFAULT: '170ms' },
      keyframes: {
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        'fade-in': { from: { opacity: 0 }, to: { opacity: 1 } },
        'pop-in': { from: { opacity: 0, transform: 'scale(.96)' }, to: { opacity: 1, transform: 'scale(1)' } },
        pulseRing: { '0%': { boxShadow: '0 0 0 0 rgb(var(--brand-500) / .45)' }, '100%': { boxShadow: '0 0 0 10px rgb(var(--brand-500) / 0)' } },
      },
      animation: {
        shimmer: 'shimmer 1.4s infinite',
        'fade-in': 'fade-in 180ms ease-out',
        'pop-in': 'pop-in 180ms ease-out',
        'pulse-ring': 'pulseRing 900ms ease-out',
      },
      screens: { xs: '400px' },
    },
  },
};
