// One-shot helper: convert the old app's oklch theme values to hex for Tailwind v3.
function oklchToHex(L, C, H) {
  const rad = (H * Math.PI) / 180;
  const a = C * Math.cos(rad);
  const b = C * Math.sin(rad);

  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055633458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;

  let r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  let g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  let bb = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  const gam = (v) => {
    v = Math.min(1, Math.max(0, v));
    return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
  };

  const toHex = (v) => Math.round(gam(v) * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(bb)}`.toUpperCase();
}

const colors = {
  background: [0.9821, 0, 0],
  foreground: [0.2435, 0, 0],
  card: [0.9911, 0, 0],
  cardForeground: [0.2435, 0, 0],
  popover: [0.9911, 0, 0],
  popoverForeground: [0.2435, 0, 0],
  primary: [0.4341, 0.0392, 41.9938],
  primaryForeground: [1, 0, 0],
  secondary: [0.92, 0.0651, 74.3695],
  secondaryForeground: [0.3499, 0.0685, 40.8288],
  muted: [0.9521, 0, 0],
  mutedForeground: [0.5032, 0, 0],
  accent: [0.931, 0, 0],
  accentForeground: [0.2435, 0, 0],
  destructive: [0.6271, 0.1936, 33.339],
  destructiveForeground: [1, 0, 0],
  border: [0.8822, 0, 0],
  input: [0.8822, 0, 0],
  ring: [0.4341, 0.0392, 41.9938],
};

for (const [name, [L, C, H]] of Object.entries(colors)) {
  console.log(`${name}: '${oklchToHex(L, C, H)}'`);
}
