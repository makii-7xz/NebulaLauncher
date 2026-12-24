module.exports = {
  plugins: {
    tailwindcss: {
      content: ['./apps/desktop/src/renderer/**/*.{ts,tsx}'],
      corePlugins: { preflight: false },
    },
    autoprefixer: {},
  },
};
