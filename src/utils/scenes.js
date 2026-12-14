export const scenes = [
  ['Aurora', '#061749', '#3759bb', '#55ffe1'],
  ['Alpine dusk', '#241957', '#ec8493', '#ffeda2'],
  ['Tidal blue', '#062d60', '#08a7bd', '#adffed'],
  ['Cherry bloom', '#672755', '#e996ac', '#fff1ed'],
  ['Starfield', '#090d2a', '#433584', '#c6eaff'],
  ['Fireflies', '#072d34', '#147159', '#e2ff79'],
  ['Silk', '#391478', '#9556cb', '#ffbef4'],
  ['Rain', '#102641', '#547390', '#cbf4ff'],
  ['Golden hour', '#7e3345', '#ef9949', '#fff6b1'],
  ['Snowfall', '#17355b', '#87bde2', '#ffffff']
];

const { sin, cos, PI } = Math;
const fraction = n => n - Math.floor(n);
const random = i => fraction(sin(i * 42.31 + 18.22) * 4576);

// All previews and full-size scenes share the same drawing coordinates.
export function drawScene(ctx, index, time) {
  const { width: w, height: h } = ctx.canvas;
  const [, dark, middle, light] = scenes[index];
  const unit = Math.min(w, h);
  const sky = ctx.createLinearGradient(0, 0, w * .25, h);
  sky.addColorStop(0, dark);
  sky.addColorStop(1, middle);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  function disk(x, y, radius, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 2 * PI);
    ctx.fill();
  }

  function glow(x, y, radius, color) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, light + '00');
    ctx.fillStyle = gradient;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  const sunX = w * .36;
  if ([1, 8, 9].includes(index)) {
    const y = h * (.36 + .018 * sin(time * .32));
    glow(sunX, y, unit * .4, light + 'bb');
    disk(sunX, y, unit * .088, light);
  }
  if (index === 4) {
    glow(w * .32, h * .36, unit * .55, '#9b6cff88');
    const progress = fraction(time / 8);
    const x = (.8 - progress * 1.5) * w;
    const y = progress * h;
    const trail = ctx.createLinearGradient(x, y, x + w * .14, y - h * .09);
    trail.addColorStop(0, light);
    trail.addColorStop(1, light + '00');
    ctx.strokeStyle = trail;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w * .14, y - h * .09);
    ctx.stroke();
  }
  if ([0, 2, 6].includes(index)) {
    for (let i = 0; i < 7; i++) {
      const y = h * (.12 + i * .125);
      const color = index === 0 && i % 2 ? '#af85ff' : light;
      const fill = ctx.createLinearGradient(0, y - h * .32, 0, y + h * .32);
      fill.addColorStop(0, color + '00');
      fill.addColorStop(.5, color + (index === 2 ? '44' : '84'));
      fill.addColorStop(1, color + '00');
      ctx.fillStyle = fill;
      ctx.beginPath();
      const phase = time * .48 + i * .78;
      for (let k = 0; k <= 120; k++) {
        const x = k / 120;
        const wave = index === 2 ? .05 * sin(9 * x + phase)
          : index === 6 ? .24 * sin(x * 5 + phase) : .14 * cos(6 * x + phase) - .23 * (x - .4);
        ctx.lineTo(x * w, y + h * (wave + .032 * cos(12 * x - phase)));
      }
      ctx.lineTo(w, index === 2 ? h : 0);
      ctx.lineTo(0, index === 2 ? h : 0);
      ctx.fill();
    }
  } else if (index !== 4) {
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      for (let k = 0; k <= 160; k++) {
        const x = k / 160 + .04 * sin(.15 * time + i);
        const ridge = .095 * sin(7 * x + i * 4) + .043 * cos(17 * x + i);
        const detail = [1, 9].includes(index) ? .02 * sin(x * 57) + .018 * random(k) : 0;
        ctx.lineTo(w * k / 160, h * (.49 + i * .113 + ridge + detail));
      }
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.fillStyle = dark + '70';
      ctx.fill();
    }
  }
  const count = index === 4 ? 310 : 88;
  for (let i = 0; i < count; i++) {
    const seed = random(i);
    const speed = .02 + seed * .055;
    const size = Math.max(.65, unit * (.001 + seed * .002));
    const angle = i + time * (.45 + seed);
    const fall = [3, 7, 9].includes(index);
    const drift = fall ? -.02 : index === 4 ? .002 : .012;
    const x = w * fraction(random(i + 501) + time * drift + (index === 4 ? 0 : .01 * sin(angle)));
    const y = h * fraction(random(i + 935) + time * speed * (index === 7 ? 7 : fall ? 1 : -.28));
    ctx.globalAlpha = .52 + .36 * sin(angle);
    if (index === 7) {
      ctx.strokeStyle = light;
      ctx.lineWidth = size * .6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - size, y + size * 10);
      ctx.stroke();
    } else if (index === 3) {
      ctx.fillStyle = light;
      ctx.beginPath();
      ctx.ellipse(x, y, size * 4, size * (1.2 + sin(angle)), angle, 0, PI * 2);
      ctx.fill();
    } else {
      if (index === 5) glow(x, y, size * 9, light + '99');
      disk(x, y, size * (index === 9 ? 1.65 : 1), index === 5 ? light : '#ffffff');
    }
  }
  ctx.globalAlpha = 1;
}
