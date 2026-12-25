// Profil sahnesini üretir: node scripts/build.mjs
// Tek bir büyük sahne çizilir, sonra her biri ayrı linke giden parçalara bölünür.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const at = (path) => new URL(path, import.meta.url);
const json = (path) => JSON.parse(readFileSync(at(path), "utf8"));
const FONT = json("harfler.json");
const PLACE = json("adalar/konum.json");

const W = 1280;
// GitHub profilinde README 846 px geniş; satır yükseklikleri orada tam piksele denk gelir.
const PIXEL = W / 846;
const HERO = 291 * PIXEL;
const ROW = 331 * PIXEL;
const H = HERO + ROW * 3;
const MARGIN = 64;
const CORNER = 28;
const BLEED = 4; // gökyüzü parçanın dışına taşar, komşu parçalarla arada çizgi kalmaz
const FRAME = 1100; // adaların çizildiği karenin kenarı
const LIGHT = "#ffffff";
const INK = "#240b36";

const SKY = [[0, "#050a16"], [0.16, "#0b1440"], [0.36, "#1a2270"], [0.54, "#40318c"], [0.68, "#8a3d9b"], [0.8, "#cf5b8c"], [0.92, "#ff956c"], [1, "#ffc48e"]];

// tip: adanın alt ucu, frame içindeki y. at: sahnedeki hücre (sütun, satır). lift: ada ne kadar yukarı kayar.
const PROJECTS = [
  { file: "kor-kalesi", title: "Kor Kalesi", note: "3B kule savunma oyunu", at: [0, 0], scale: 0.5, tip: 1000, ink: LIGHT },
  { file: "karayel", title: "Karayel", note: "Hikâyeli korku oyunu", at: [1, 0], scale: 0.58, tip: 1015, lift: 48, ink: LIGHT },
  { file: "ricam-var", title: "Ricam Var", note: "Oteller için QR ile oda istekleri", at: [0, 1], scale: 0.465, tip: 960, ink: LIGHT },
  { file: "dokum", title: "Döküm", note: "Excel dosyana Türkçe soru sor", at: [1, 1], scale: 0.51, tip: 1002, ink: LIGHT },
  { file: "kahve-ortami", title: "Kahve Ortamı", note: "Kafeler için QR ile sipariş", at: [0, 2], scale: 0.49, tip: 980, ink: INK },
  { file: "cv-olusturucu", title: "CV Oluşturucu", note: "Canlı A4 önizleme, tek tıkla PDF", at: [1, 2], scale: 0.51, tip: 925, ink: INK },
];

const n = (value) => Number(value.toFixed(1));
const exact = (value) => Number(value.toFixed(3));
const random = (seed) => {
  let value = seed;
  return () => (value = (value * 16807) % 2147483647) / 2147483647;
};

function text(string, x, y, size, fill, style = "display") {
  const { glyphs, kern } = FONT[style];
  const letters = [...string];
  const k = size / 1000;
  let pen = 0;
  const paths = letters.map((letter, i) => {
    const [advance, d] = glyphs[letter];
    const path = d && `<path transform="translate(${pen})" d="${d}"/>`;
    pen += advance + (kern[letter + letters[i + 1]] ?? 0);
    return path;
  });
  return `<g fill="${fill}" transform="translate(${x} ${y}) scale(${k})">${paths.join("")}</g>`;
}

const picture = (file) => `data:image/webp;base64,${readFileSync(at(`adalar/${file}.webp`)).toString("base64")}`;

/** Adanın karesini sahneye taşıyan dönüşüm: kare pikseli → sahne birimi. */
function mount({ at: [column, row], scale, tip, lift = 0 }) {
  const left = column * (W / 2) + 338 - (FRAME / 2) * scale;
  const top = HERO + row * ROW + 398 - lift - tip * scale;
  return { scale, point: (x, y) => [n(left + x * scale), n(top + y * scale)] };
}

function island(file, spot, attributes = "") {
  const [x, y, w, h] = PLACE[file];
  const [left, top] = spot.point(x, y);
  return `<image href="${picture(file)}" x="${left}" y="${top}" width="${n(w * spot.scale)}" height="${n(h * spot.scale)}" ${attributes}/>`;
}

const glow = (x, y, r, id, css = "") => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#${id})" ${css}/>`;

// ---------- gökyüzü ----------

function starField() {
  const next = random(41);
  return Array.from({ length: 460 }, () => {
    const y = next() ** 1.5 * 1080;
    return { x: next() * W, y, r: 0.6 + next() ** 3 * 1.7, power: (0.35 + next() * 0.6) * (1 - y / 1250), twinkle: next() < 0.28, delay: next() * 6 };
  }).filter(({ x, y }) => !(x > MARGIN - 14 && x < 610 && y > 60 && y < 400));
}
const STARS = starField();

const drawStars = ([x0, y0, w, h]) =>
  STARS.filter(({ x, y }) => x > x0 - 3 && x < x0 + w + 3 && y > y0 - 3 && y < y0 + h + 3)
    .map(({ x, y, r, power, twinkle, delay }) =>
      `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="#fff" opacity="${power.toFixed(2)}"${twinkle ? ` class="tw" style="animation-delay:-${n(delay)}s"` : ""}/>`)
    .join("");

// ---------- dönen fener ışığı ----------

// Görsellerin saati ayrı işler; ışık iki parçaya bölünürse sınırda kırılır. Bu yüzden lamba
// gökyüzü parçasının içinde durur ve ışık hiçbir zaman altındaki parçaya inmez.
const spots = Object.fromEntries(PROJECTS.map((project) => [project.file, mount(project)]));
const LAMP = spots.karayel.point(516, 318);
const LAMP_GLOW = 52;
const SECRET = { center: [832, 178], width: 384, unit: 4.3 };
const TURN = 16; // fenerin bir turu, saniye
const FIRST_HIT = 4.5; // sayfa açılınca ışığın yıldızlara ilk vardığı an
const REACH = 600; // ışığın boyu
const TILT = (35 * Math.PI) / 180; // hem ışığın yukarı eğimi hem kameranın bakışı: öne dönünce boyu sıfırlanır
const BEAM_STEPS = 48;

/** Işığın turun bir anındaki (0-1) ekran yönü ve boyu. 0.75'te arkaya, 0.25'te bize bakar. */
function beamAt(turn) {
  const around = turn * 2 * Math.PI;
  const x = Math.cos(TILT) * Math.cos(around);
  const up = Math.sin(TILT) * Math.cos(TILT) * (1 - Math.sin(around));
  return { angle: (-Math.atan2(up, x) * 180) / Math.PI, length: Math.hypot(x, up) * REACH };
}
const beamPose = (turn) => {
  const { angle, length } = beamAt(turn);
  return `rotate(${n(angle)}deg) scale(${exact(length / PLACE.huzme[2])})`;
};

const BACK_HALF = Array.from({ length: 2001 }, (_, i) => 0.5 + i / 4000).map((turn) => [turn, beamAt(turn).angle]);
/** Işığın arkadan geçerken bir noktanın üstüne geldiği an, turun oranı olarak. */
function turnOver([x, y]) {
  const angle = (Math.atan2(y - LAMP[1], x - LAMP[0]) * 180) / Math.PI;
  return BACK_HALF.reduce((best, step) => (Math.abs(step[1] - angle) < Math.abs(best[1] - angle) ? step : best))[0];
}
const BEAM_GOAL = turnOver(SECRET.center);
const BEAM_DELAY = exact(FIRST_HIT - BEAM_GOAL * TURN);
const beamFrames = Array.from({ length: BEAM_STEPS + 1 }, (_, i) => `${exact((i / BEAM_STEPS) * 100)}%{transform:${beamPose(i / BEAM_STEPS)}}`).join("");

function beam() {
  const [x, y, w, h] = PLACE.huzme;
  return `<g mask="url(#side)"><g transform="translate(${LAMP.join(" ")})"><g class="beam"><image href="${picture("huzme")}" x="${x}" y="${y}" width="${w}" height="${h}"/></g></g></g>`;
}

// ---------- gizli nesne: ışık geldiğinde dağınık yıldızlar YT olur ----------

const HIT = 0.4; // yt animasyonunda ışığın değdiği an
const lit = (point) => `animation-delay:${exact(BEAM_DELAY + (turnOver(point) - HIT) * TURN)}s`;

// yusuftunc.com.tr'nin logosundaki harfler; yıldızken karışmasın diye araları biraz açık
const LOGO = [
  [[5, 14], [15.2, 14], [20.5, 25.5], [25.8, 14], [36, 14], [25.2, 33.5], [25.2, 46], [15.8, 46], [15.8, 33.5]],
  [[40, 14], [64.4, 14], [64.4, 22.3], [57, 22.3], [57, 46], [47.6, 46], [47.6, 22.3], [40, 22.3]],
];
const inside = (polygon, x, y) =>
  polygon.reduce((hit, [xi, yi], i) => {
    const [xj, yj] = polygon.at(i - 1);
    return yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi ? !hit : hit;
  }, false);
const inSky = ([x, y]) => [SECRET.center[0] + (x - 34.7) * SECRET.unit, SECRET.center[1] + (y - 30) * SECRET.unit];

function secret() {
  const next = random(97);
  const step = 3.05;
  const homes = [];
  for (let y = 14 + step / 2; y < 46; y += step) for (let x = 5 + step / 2; x < 65; x += step) if (LOGO.some((letter) => inside(letter, x, y))) homes.push(inSky([x, y]));
  const letters = LOGO.map((letter) => {
    const points = letter.map(inSky);
    const middle = [0, 1].map((axis) => points.reduce((sum, point) => sum + point[axis], 0) / points.length);
    return `<path class="letter" style="${lit(middle)}" d="M${points.map((point) => point.map(n).join(" ")).join("L")}Z"/>`;
  });
  const stars = homes.map(([x, y]) => {
    const fromX = W / 2 + 16 + next() * (SECRET.width - 32) - x;
    const fromY = 16 + next() * (HERO - 60) - y;
    return `<circle class="yt" cx="${n(x)}" cy="${n(y)}" r="${n(1.7 + next() * 1.3)}" style="--x:${n(fromX)}px;--y:${n(fromY)}px;--o:${(0.25 + next() * 0.45).toFixed(2)};${lit([x, y])}"/>`;
  });
  return letters.join("") + stars.join("");
}

// ---------- adalara özel hareketler ----------

// Ejderhanın adanın çevresindeki uçuşu: kareler tek tabloda durur, yol ayrı yürür.
// Kulenin arkasında kalan yerleri karelerde zaten kesiktir, bu yüzden hep adanın üstüne çizilir.
const FLIGHT = 12; // saniye
const DRAGON = PLACE.ejder;
const DRAGON_ROWS = DRAGON.frames / DRAGON.columns;
const [CELL_W, CELL_H] = DRAGON.cell;
const dragonSize = DRAGON.size.map((side) => side * spots["kor-kalesi"].scale);
const dragonAt = (frame) => {
  const [x, y] = spots["kor-kalesi"].point(...DRAGON.path[frame % DRAGON.frames]);
  return [n(x - dragonSize[0] / 2), n(y - dragonSize[1] / 2)];
};
const flightFrames = Array.from({ length: DRAGON.frames / 2 + 1 }, (_, i) => `${exact(((i * 2) / DRAGON.frames) * 100)}%{transform:translate(${dragonAt(i * 2).map((value) => `${value}px`).join()})}`).join("");

function dragon() {
  const [w, h] = dragonSize;
  const sheet = `<image class="column" href="${picture("ejder")}" width="${CELL_W * DRAGON.columns}" height="${CELL_H * DRAGON_ROWS}" preserveAspectRatio="none"/>`;
  return `<g class="fly" transform="translate(${dragonAt(0).join(" ")})"><svg width="${w}" height="${h}" viewBox="0 0 ${CELL_W} ${CELL_H}" preserveAspectRatio="none"><g class="row">${sheet}</g></svg></g>`;
}

const effects = {
  "kor-kalesi": (spot) => {
    const next = random(7);
    const embers = Array.from({ length: 16 }, () => {
      const [x, y] = spot.point(260 + next() * 560, 420 + next() * 380);
      return `<circle class="ember" cx="${x}" cy="${y}" r="${n(1.2 + next() * 1.6)}" style="--d:${n((next() - 0.5) * 50)}px;animation-duration:${n(3.5 + next() * 3)}s;animation-delay:-${n(next() * 6)}s"/>`;
    });
    const [gx, gy] = spot.point(550, 700);
    return { behind: glow(gx, gy, 236, "lava", 'class="pulse"'), body: island("kor-kalesi", spot, 'mask="url(#fall)"') + dragon(), front: embers.join("") };
  },
  // Fenerin tepesi üstteki gökyüzü parçasında kalır; ikisi de aynı duran adayı çizer.
  karayel: (spot) => {
    const next = random(19);
    const snow = Array.from({ length: 46 }, () => {
      const [x, y] = spot.point(60 + next() * 980, 330 + next() * 500);
      return `<circle class="snow" cx="${x}" cy="${y}" r="${n(0.9 + next() * 1.3)}" style="--d:${n(-14 - next() * 26)}px;animation-duration:${n(4 + next() * 4)}s;animation-delay:-${n(next() * 8)}s"/>`;
    });
    const [hx, hy] = spot.point(550, 640);
    return { behind: glow(hx, hy, 236, "mist"), body: island("karayel", spot), front: snow.join(""), still: true };
  },
  "ricam-var": (spot) => {
    const [bx, by] = spot.point(369, 560);
    const rings = [26, 38, 50].map((r, i) => {
      const [dx, dy] = [r * Math.sin(0.62), r * Math.cos(0.62)];
      return `<path class="ring" style="animation-delay:${i * 0.16}s" d="M${n(bx - dx)} ${n(by - dy + 12)}A${r} ${r} 0 0 1 ${n(bx + dx)} ${n(by - dy + 12)}"/>`;
    });
    const [gx, gy] = spot.point(550, 560);
    return { behind: glow(gx, gy, 206, "warm"), body: island("ricam-var", spot) + island("ricam-var-2", spot, 'class="swap"'), front: rings.join("") };
  },
  dokum: (spot) => {
    const [gx, gy] = spot.point(550, 560);
    return { behind: glow(gx, gy, 206, "mint"), body: island("dokum", spot, 'class="under"') + island("dokum-2", spot, 'class="swap"'), front: "" };
  },
  "kahve-ortami": (spot) => {
    const steam = [0, 1, 2].map((i) => {
      const [x, y] = spot.point(462 + i * 28, 385);
      return `<path class="steam" style="animation-delay:-${n(i * 1.3)}s" d="M${x} ${y}q-7 -9 0 -18t0 -18t0 -16"/>`;
    });
    return { behind: "", body: island("kahve-ortami", spot) + island("kahve-ortami-2", spot, 'class="swap"'), front: steam.join("") };
  },
  "cv-olusturucu": (spot) => ({ behind: "", body: island("cv-olusturucu", spot), front: "", free: `<g class="paper">${island("cv-kagit", spot)}</g>` }),
};

// ---------- şafak bulutları ----------

const CLOUDS = [["bulut1-safak-400", 505, 1660, 270, 0.92], ["bulut2-safak-400", -70, 1560, 250, 0.8], ["bulut3-safak-400", 1110, 1590, 250, 0.85]];
const CLOUD_RATIO = 0.62;
const drawClouds = ([x0, y0, w, h]) =>
  CLOUDS.filter(([, x, y, size]) => x < x0 + w && x + size > x0 && y < y0 + h && y + size * CLOUD_RATIO > y0)
    .map(([file, x, y, size, power]) => `<image href="${picture(file)}" x="${x}" y="${y}" width="${size}" opacity="${power}"/>`)
    .join("");

// ---------- parçalar ----------

const CSS = `
.tw{animation:tw 5s ease-in-out infinite}@keyframes tw{50%{opacity:.12}}
.float{animation:float 5s ease-in-out infinite alternate}@keyframes float{from{transform:translateY(-4px)}to{transform:translateY(5px)}}
.pulse{animation:pulse 3.4s ease-in-out infinite}@keyframes pulse{50%{opacity:.6}}
.swap{animation:swap 11s ease-in-out infinite}@keyframes swap{0%,44%{opacity:0}50%,94%{opacity:1}100%{opacity:0}}
.under{animation:under 11s step-end infinite}@keyframes under{0%{opacity:1}50%{opacity:0}94%{opacity:1}}
.ember{fill:#ffb35c;opacity:0;animation:ember 5s linear infinite}@keyframes ember{0%{opacity:0;transform:none}15%{opacity:.95}100%{opacity:0;transform:translate(var(--d),-120px)}}
.snow{fill:#eaf3ff;opacity:0;animation:snow 6s linear infinite}@keyframes snow{0%{opacity:0;transform:none}20%,75%{opacity:.85}100%{opacity:0;transform:translate(var(--d),78px)}}
.ring{fill:none;stroke:#ffe1a0;stroke-width:3;stroke-linecap:round;opacity:0;animation:ring 5.5s ease-out infinite}@keyframes ring{0%,8%{opacity:0}14%{opacity:.95}34%,100%{opacity:0}}
.steam{fill:none;stroke:#fff;stroke-width:4;stroke-linecap:round;opacity:0;animation:steam 4s ease-in-out infinite}@keyframes steam{0%{opacity:0;transform:translateY(8px)}45%{opacity:.6}100%{opacity:0;transform:translateY(-16px)}}
.paper{animation:paper 6.5s ease-in-out infinite alternate}@keyframes paper{from{transform:translate(-5px,7px)}to{transform:translate(6px,-9px)}}
.yt{fill:#fff;transform-box:fill-box;transform-origin:center;animation:yt ${TURN}s infinite}@keyframes yt{0%,6%{transform:translate(var(--x),var(--y)) scale(.62);opacity:var(--o);animation-timing-function:cubic-bezier(.6,0,.2,1)}25%,37%{transform:scale(.7);opacity:.34}41%{transform:scale(1.5);opacity:1}47%,67%{transform:none;opacity:1;animation-timing-function:cubic-bezier(.6,0,.2,1)}88%,100%{transform:translate(var(--x),var(--y)) scale(.62);opacity:var(--o)}}
.letter{fill:#ffdf9a;fill-opacity:.2;stroke:#ffe7b3;stroke-width:3;stroke-linejoin:round;animation:letter ${TURN}s infinite}@keyframes letter{0%,37%{opacity:0}42%{opacity:1}50%,64%{opacity:.8}75%,100%{opacity:0}}
.beam{transform:${beamPose(BEAM_GOAL)};animation:beam ${TURN}s linear ${BEAM_DELAY}s infinite}@keyframes beam{${beamFrames}}
.flash{opacity:0;animation:flash ${TURN}s linear ${BEAM_DELAY}s infinite}@keyframes flash{0%,8%{opacity:0}25%{opacity:1}42%,100%{opacity:0}}
.fly{animation:fly ${FLIGHT}s linear -${exact(FLIGHT - FLIGHT / DRAGON.frames / 2)}s infinite}@keyframes fly{${flightFrames}}
.column{animation:column ${FLIGHT / DRAGON_ROWS}s steps(${DRAGON.columns}) infinite}@keyframes column{to{transform:translateX(-${CELL_W * DRAGON.columns}px)}}
.row{animation:row ${FLIGHT}s steps(${DRAGON_ROWS}) infinite}@keyframes row{to{transform:translateY(-${CELL_H * DRAGON_ROWS}px)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}`;

const radial = (id, color, power) =>
  `<radialGradient id="${id}"><stop stop-color="${color}" stop-opacity="${power}"/><stop offset=".45" stop-color="${color}" stop-opacity="${n(power * 0.38 * 10) / 10}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`;

function defs() {
  const [fx, fy] = spots["kor-kalesi"].point(0, 960);
  const fallEnd = spots["kor-kalesi"].point(0, 1085)[1];
  return `<defs>
<linearGradient id="sky" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${exact(H)}">${SKY.map(([stop, color]) => `<stop offset="${stop}" stop-color="${color}"/>`).join("")}</linearGradient>
<linearGradient id="fade" gradientUnits="userSpaceOnUse" x1="0" y1="${fy}" x2="0" y2="${fallEnd}"><stop stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient>
<mask id="fall" maskUnits="userSpaceOnUse" x="${fx}" y="${n(HERO)}" width="${W / 2}" height="${n(ROW)}"><rect x="${fx}" y="${n(HERO)}" width="${W / 2}" height="${n(ROW)}" fill="url(#fade)"/></mask>
<mask id="side" maskUnits="userSpaceOnUse" x="${W / 2}" y="0" width="${W / 2}" height="${n(HERO)}"><linearGradient id="edge" gradientUnits="userSpaceOnUse" x1="${W / 2}" y1="0" x2="${W / 2 + 110}" y2="0"><stop stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient><rect x="${W / 2}" y="0" width="${W / 2}" height="${n(HERO)}" fill="url(#edge)"/></mask>
<radialGradient id="moon" cx=".38" cy=".36" r=".75"><stop stop-color="#fffdf2"/><stop offset=".6" stop-color="#f1ead2"/><stop offset="1" stop-color="#bdb9c9"/></radialGradient>
${radial("lava", "#ff6a2a", 0.4)}${radial("mist", "#6f9dff", 0.3)}${radial("warm", "#ffc169", 0.3)}${radial("mint", "#8ff0c0", 0.25)}${radial("lamp", "#ffd58a", 0.95)}${radial("flash", "#fff4d6", 1)}${radial("halo", "#dfe6ff", 0.42)}
<clipPath id="card"><rect width="${W}" height="${exact(H)}" rx="${CORNER}"/></clipPath>
</defs>`;
}

/** Sahnenin bir parçası. viewBox büyük sahneyi gösterdiği için komşu parçalar birbirini tamamlar. */
function save(file, label, box, content) {
  const [x, y, w, h] = box;
  const used = content + drawStars(box);
  const style = CSS.split("\n").filter((line) => { const name = line.match(/^\.(\w+)/)?.[1]; return !name || new RegExp(`class="${name}"`).test(used); }).join("");
  const needed = defs().split("\n").map((line) => (line.startsWith("<radialGradient") || line.startsWith("<mask") || line.startsWith('<linearGradient id="fade"')
    ? line.replace(/<(radialGradient|mask|linearGradient) id="(\w+)".*?<\/\1>/g, (all, _, id) => (used.includes(`url(#${id})`) || (id === "fade" && used.includes("url(#fall)")) ? all : ""))
    : line)).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.map(exact).join(" ")}" width="${exact(w)}" height="${exact(h)}" preserveAspectRatio="none" role="img" aria-label="${label}"><style>${style}</style>${needed}<g clip-path="url(#card)"><rect x="${x - BLEED}" y="${n(y - BLEED)}" width="${w + 2 * BLEED}" height="${n(h + 2 * BLEED)}" fill="url(#sky)"/>${drawStars(box)}${content}</g></svg>\n`;
  writeFileSync(at(`../assets/${file}.svg`), svg);
  console.log(`${file}.svg`.padEnd(20), `${Math.round(svg.length / 1024)} KB`);
}

mkdirSync(at("../assets"), { recursive: true });

save("isim", "Yusuf Tunç, front-end geliştirici", [0, 0, 640, HERO],
  text("Yusuf", MARGIN - 4, 186, 156, LIGHT) + text("Tunç", MARGIN - 4, 326, 156, LIGHT) + text("Front-end geliştirici", MARGIN, 404, 33, "#c9d4ff", "text"));

// Işık ayın önünden de geçer; ay, yıldızlar ve lamba bu yüzden tek parçadır.
const sky = effects.karayel(spots.karayel);
save("yildizlar", "Gece gökyüzünde yıldızlar ve dolunay", [W / 2, 0, W / 2, HERO],
  glow(1150, 128, 124, "halo") + `<circle cx="1150" cy="128" r="42" fill="url(#moon)"/><g fill="#a9a6ba" opacity=".32"><circle cx="1138" cy="116" r="8"/><circle cx="1163" cy="136" r="11"/><circle cx="1143" cy="147" r="5"/><circle cx="1166" cy="110" r="4"/></g>` + sky.behind + beam() + sky.body + glow(...LAMP, LAMP_GLOW, "lamp") + glow(...LAMP, LAMP_GLOW, "flash", 'class="flash"') + secret());

PROJECTS.forEach(({ file, title, note, at: [column, row], ink }) => {
  const box = [column * (W / 2), HERO + row * ROW, W / 2, ROW];
  const { behind, body, front, still, free = "" } = effects[file](spots[file]);
  const label = text(title, box[0] + MARGIN, n(box[1] + 440), 42, ink) + text(note, box[0] + MARGIN, n(box[1] + 474), 25, ink, "text");
  save(file, `${title}: ${note}`, box, drawClouds(box) + behind + `<g${still ? "" : ' class="float"'}>${body}${front}</g>` + free + label);
});
