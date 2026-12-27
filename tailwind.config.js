// As variáveis guardam a cor inteira; o color-mix é o que faz bg-primary/10, border-x/25 etc. funcionarem.
const v = (name) => `color-mix(in srgb, var(--${name}) calc(<alpha-value> * 100%), transparent)`;
const pair = (name) => ({ DEFAULT: v(name), foreground: v(`${name}-foreground`) });

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx,js,jsx}"],
  theme: {
    extend: {
      borderRadius: { lg: 'var(--radius)', md: 'calc(var(--radius) - 2px)', sm: 'calc(var(--radius) - 4px)' },
      colors: {
        background: v('background'),
        foreground: v('foreground'),
        card: pair('card'),
        popover: pair('popover'),
        primary: { ...pair('primary'), hover: v('primary-hover') },
        secondary: pair('secondary'),
        muted: pair('muted'),
        accent: pair('accent'),
        destructive: pair('destructive'),
        success: v('success'),
        warning: v('warning'),
        info: v('info'),
        border: v('border'),
        input: v('input'),
        ring: v('ring'),
        chart: { 1: v('chart-1'), 2: v('chart-2'), 3: v('chart-3'), 4: v('chart-4'), 5: v('chart-5') },
        sidebar: {
          DEFAULT: v('sidebar'), foreground: v('sidebar-foreground'), primary: v('sidebar-primary'), 'primary-foreground': v('sidebar-primary-foreground'),
          accent: v('sidebar-accent'), 'accent-foreground': v('sidebar-accent-foreground'), border: v('sidebar-border'), ring: v('sidebar-ring'),
        },
      },
      // o rubro de preenchimento não tem contraste para texto no escuro: texto usa um tom próprio
      textColor: { primary: { DEFAULT: v('primary-text'), foreground: v('primary-foreground') } },
      boxShadow: { sm: 'var(--shadow-sm)', DEFAULT: 'var(--shadow-sm)', md: 'var(--shadow-md)', lg: 'var(--shadow-lg)', xl: 'var(--shadow-lg)' },
      fontFamily: { heading: ['var(--font-heading)'], body: ['var(--font-body)'], display: ['var(--font-display)'], mono: ['var(--font-mono)'] },
      keyframes: {
        'accordion-down': { from: { height: '0' }, to: { height: 'var(--radix-accordion-content-height)' } },
        'accordion-up': { from: { height: 'var(--radix-accordion-content-height)' }, to: { height: '0' } },
      },
      animation: { 'accordion-down': 'accordion-down 0.2s ease-out', 'accordion-up': 'accordion-up 0.2s ease-out' },
    },
  },
  plugins: [require("tailwindcss-animate")],
};
