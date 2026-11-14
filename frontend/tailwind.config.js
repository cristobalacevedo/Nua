/** @type {import('tailwindcss').Config} */
export default {
  // Los tests no se escanean: sus textos ("dark:dark") generaban clases inválidas.
  content: [
    "./index.html",
    // Consola de plataforma (vite.consola.config.js): su entrada y su código en src/backoffice.
    "./consola/index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
    "!./src/**/*.test.{ts,tsx}",
    "!./src/test/**",
  ],
  darkMode: "class",
  theme: {
    extend: {
      // Tipografía del "Libro": Reddit Sans para el texto y Reddit Mono solo para números puros
      // (montos, fechas en tablas, RUT, conteos). Se cargan autoalojadas desde src/main.tsx.
      fontFamily: {
        sans: ['"Reddit Sans Variable"', "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
        mono: ['"Reddit Mono Variable"', "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      // Tokens del "Libro" (anexos/mockup/libro/). Los valores viven como canales RGB en
      // src/index.css; el modo oscuro solo redefine las variables, sin clases dark: por color.
      colors: {
        papel: "rgb(var(--papel) / <alpha-value>)",
        hoja: "rgb(var(--hoja) / <alpha-value>)",
        tinta: {
          DEFAULT: "rgb(var(--tinta) / <alpha-value>)",
          2: "rgb(var(--tinta-2) / <alpha-value>)",
          3: "rgb(var(--tinta-3) / <alpha-value>)",
        },
        linea: {
          DEFAULT: "rgb(var(--linea) / <alpha-value>)",
          2: "rgb(var(--linea-2) / <alpha-value>)",
        },
        ladrillo: "rgb(var(--ladrillo) / <alpha-value>)",
        // Color secundario: azul de libro en claro, tinta dorada en oscuro. `acento` para texto,
        // foco y casillas; `acento-vivo` para rayas, subrayados de lo elegido y rellenos.
        acento: {
          DEFAULT: "rgb(var(--acento) / <alpha-value>)",
          vivo: "rgb(var(--acento-vivo) / <alpha-value>)",
        },
      },
      maxWidth: {
        libro: "1160px",
      },
      keyframes: {
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        "scale-in": {
          from: { opacity: "0", transform: "translateY(8px) scale(0.98)" },
          to: { opacity: "1", transform: "translateY(0) scale(1)" },
        },
        "slide-up": {
          from: { opacity: "0", transform: "translateY(12px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        // Panel lateral del Libro (SidePanel).
        "slide-in-right": {
          from: { transform: "translateX(100%)" },
          to: { transform: "translateX(0)" },
        },
        indeterminate: {
          from: { left: "-35%" },
          to: { left: "100%" },
        },
      },
      animation: {
        "fade-in": "fade-in 150ms ease-out",
        "scale-in": "scale-in 180ms cubic-bezier(0.16, 1, 0.3, 1)",
        "slide-up": "slide-up 350ms cubic-bezier(0.16, 1, 0.3, 1)",
        "slide-in-right": "slide-in-right 200ms ease-out",
        indeterminate: "indeterminate 1.2s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
