import { fileURLToPath } from 'node:url';

/** Every colour is a CSS variable so Dark/Light switch with one attribute on <html>. */
export default {
  content: [fileURLToPath(new URL('./src/renderer/**/*.{html,js,jsx}', import.meta.url))],
  theme: {
    extend: {
      colors: {
        ground: 'var(--ground)',
        surface: 'var(--surface)',
        raised: 'var(--raised)',
        raised2: 'var(--raised-2)',
        line: 'var(--border)',
        rule: 'var(--rule)',
        control: 'var(--control)',
        ink: 'var(--text)',
        muted: 'var(--muted)',
        faint: 'var(--faint)',
        accent: 'var(--accent)',
        'accent-ink': 'var(--accent-ink)',
        'accent-on': 'var(--accent-on)',
        danger: 'var(--negative)',
        warn: 'var(--warning)',
        hover: 'var(--hover)',
        active: 'var(--active)',
      },
      fontFamily: {
        sans: ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Text"', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        small: ['12px', '16px'],
        body: ['14px', '20px'],
        section: ['16px', '22px'],
        title: ['20px', '26px'],
        read: ['16px', '27px'],
      },
      borderRadius: {
        card: '16px',
      },
    },
  },
  plugins: [],
};
