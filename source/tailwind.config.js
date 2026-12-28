/** Design tokens follow the mobile design playbook: one font family, four type sizes, two weights, 4/8 spacing, one accent. */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    fontFamily: { sans: ['"Nunito Variable"', 'system-ui', '-apple-system', 'sans-serif'] },
    fontSize: {
      cap: ['12px', { lineHeight: '16px', letterSpacing: '0.06em' }],
      body: ['15px', { lineHeight: '22px' }],
      title: ['20px', { lineHeight: '26px' }],
      display: ['36px', { lineHeight: '40px' }],
    },
    fontWeight: { normal: '600', bold: '800' },
    extend: {
      colors: {
        base: '#0a1120', surface: '#121b2d', raised: '#1b2740',
        ink: 'rgb(236 241 248 / <alpha-value>)',
        accent: 'rgb(255 138 61 / <alpha-value>)',
        good: 'rgb(47 191 113 / <alpha-value>)', warn: 'rgb(245 165 36 / <alpha-value>)', bad: 'rgb(239 90 90 / <alpha-value>)',
      },
      boxShadow: {
        cta: 'inset 0 1px 0 rgb(255 255 255 / 0.35), 0 10px 24px -10px rgb(255 138 61 / 0.65)',
        card: '0 12px 32px -16px rgb(2 8 24 / 0.9)',
        sheet: '0 -16px 40px -12px rgb(2 8 24 / 0.85)',
      },
      keyframes: {
        pop: { '0%': { transform: 'scale(.6)', opacity: '0' }, '60%': { transform: 'scale(1.12)' }, '100%': { transform: 'scale(1)', opacity: '1' } },
        rise: { '0%': { transform: 'translateY(16px)', opacity: '0' }, '100%': { transform: 'translateY(0)', opacity: '1' } },
        confetti: { '0%': { transform: 'translate(0,0) rotate(0deg)', opacity: '1' }, '100%': { transform: 'translate(var(--dx), var(--dy)) rotate(var(--rot))', opacity: '0' } },
      },
      animation: { pop: 'pop .45s cubic-bezier(.2,.9,.3,1.2) both', rise: 'rise .3s ease-out both', confetti: 'confetti 1.1s ease-out both' },
    },
  },
  plugins: [],
};
