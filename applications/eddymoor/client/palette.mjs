// The moor's own light. Three palettes, changed at the world's dawn and dusk.
export const DAY = 7200;
export const PAL = {
  day: { paper: '#d0e0cf', desk: '#aec5b4', ink: '#15302a', iso: '#4a8069', stiff: '#2f7a5c', water: '#98c5c6', shore: '#2b6970', mag: '#ad0f59', rust: '#9a3d14', glow: '#fff3b8', body: '#eef5ea', panel: '#e3eedf', line: '#15302a33', dark: false },
  dusk: { paper: '#a3b7ae', desk: '#7f998f', ink: '#10231f', iso: '#36655a', stiff: '#1f5b48', water: '#6d9ea6', shore: '#1f525b', mag: '#8f0a49', rust: '#80300f', glow: '#ffe09a', body: '#dbe6dd', panel: '#c6d5cb', line: '#10231f38', dark: false },
  night: { paper: '#17332d', desk: '#0e211d', ink: '#d5eadb', iso: '#4f967d', stiff: '#6fc79f', water: '#0b2226', shore: '#5fa6a8', mag: '#ff78b1', rust: '#ea8a58', glow: '#ffe79a', body: '#24473e', panel: '#1f3f37', line: '#d5eadb2e', dark: true },
};
export const partOfDay = t => { const d = t % DAY; return d < 4000 ? 'day' : d < 4600 ? 'dusk' : d < 6600 ? 'night' : 'dusk'; };
export const hourName = t => { const d = t % DAY; return d < 700 ? 'early' : d < 2600 ? 'forenoon' : d < 4000 ? 'afternoon' : d < 4600 ? 'dusk' : d < 5600 ? 'night' : d < 6600 ? 'small hours' : 'first light'; };
