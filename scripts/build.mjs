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

// tip: adanın alt ucu, frame içindeki y. at: sahnedeki hücre (sütun, satır).
const PROJECTS = [
  { file: "kor-kalesi", title: "Kor Kalesi", note: "3B kule savunma oyunu", at: [0, 0], scale: 0.5, tip: 1000, ink: LIGHT },
  { file: "karayel", title: "Karayel", note: "Hikâyeli korku oyunu", at: [1, 0], scale: 0.5, tip: 1015, ink: LIGHT },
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
function mount({ at: [column, row], scale, tip }) {
  const left = column * (W / 2) + 338 - (FRAME / 2) * scale;
  const top = HERO + row * ROW + 398 - tip * scale;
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

/** Fenerin ışığı gizli yıldızlara doğru uzanır. Parçaların sınırını geçtiği için hareketsizdir. */
function beam() {
  const [x, y, w, h] = PLACE.huzme;
  return `<image href="${picture("huzme")}" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
}

// ---------- gizli nesne: dağınık yıldızlar toplanıp YT olur ----------

const SECRET = { center: [832, 178], tile: [640, 0, 384, HERO], unit: 4.3 };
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

function secret() {
  const next = random(97);
  const [cx, cy] = SECRET.center;
  const [left, top, width, height] = SECRET.tile;
  const step = 3.05;
  const homes = [];
  for (let y = 14 + step / 2; y < 46; y += step) for (let x = 5 + step / 2; x < 65; x += step) if (LOGO.some((letter) => inside(letter, x, y))) homes.push([cx + (x - 34.7) * SECRET.unit, cy + (y - 30) * SECRET.unit]);
  return homes
    .map(([x, y]) => {
      const fromX = left + 16 + next() * (width - 32) - x;
      const fromY = top + 16 + next() * (height - 60) - y;
      const delay = next() * 0.9;
      return `<circle class="yt" cx="${n(x)}" cy="${n(y)}" r="${n(1.7 + next() * 1.3)}" style="--x:${n(fromX)}px;--y:${n(fromY)}px;--o:${(0.25 + next() * 0.45).toFixed(2)};animation-delay:${delay.toFixed(2)}s"/>`;
    })
    .join("");
}

// ---------- adalara özel hareketler ----------

const spots = Object.fromEntries(PROJECTS.map((project) => [project.file, mount(project)]));
const LAMP = spots.karayel.point(516, 318);

const effects = {
  "kor-kalesi": (spot) => {
    const next = random(7);
    const embers = Array.from({ length: 16 }, () => {
      const [x, y] = spot.point(260 + next() * 560, 420 + next() * 380);
      return `<circle class="ember" cx="${x}" cy="${y}" r="${n(1.2 + next() * 1.6)}" style="--d:${n((next() - 0.5) * 50)}px;animation-duration:${n(3.5 + next() * 3)}s;animation-delay:-${n(next() * 6)}s"/>`;
    });
    const [gx, gy] = spot.point(550, 700);
    return { behind: glow(gx, gy, 236, "lava", 'class="pulse"'), body: island("kor-kalesi", spot, 'mask="url(#fall)"'), front: embers.join("") };
  },
  karayel: (spot) => {
    const next = random(19);
    const snow = Array.from({ length: 46 }, () => {
      const [x, y] = spot.point(60 + next() * 980, 200 + next() * 620);
      return `<circle class="snow" cx="${x}" cy="${y}" r="${n(0.9 + next() * 1.3)}" style="--d:${n(-14 - next() * 26)}px;animation-duration:${n(4 + next() * 4)}s;animation-delay:-${n(next() * 8)}s"/>`;
    });
    const [hx, hy] = spot.point(550, 640);
    return { behind: glow(hx, hy, 204, "mist"), body: island("karayel", spot), front: glow(...LAMP, 54, "lamp", 'class="pulse"') + snow.join(""), still: true };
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
.yt{fill:#fff;transform-box:fill-box;transform-origin:center;transform:translate(var(--x),var(--y)) scale(.62);opacity:var(--o);animation:yt 17s cubic-bezier(.6,0,.2,1) infinite}@keyframes yt{0%,16%{transform:translate(var(--x),var(--y)) scale(.62);opacity:var(--o)}32%,64%{transform:none;opacity:1}82%,100%{transform:translate(var(--x),var(--y)) scale(.62);opacity:var(--o)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}.yt{transform:none}}`;

const radial = (id, color, power) =>
  `<radialGradient id="${id}"><stop stop-color="${color}" stop-opacity="${power}"/><stop offset=".45" stop-color="${color}" stop-opacity="${n(power * 0.38 * 10) / 10}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`;

function defs() {
  const [fx, fy] = spots["kor-kalesi"].point(0, 960);
  const fallEnd = spots["kor-kalesi"].point(0, 1085)[1];
  return `<defs>
<linearGradient id="sky" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${exact(H)}">${SKY.map(([stop, color]) => `<stop offset="${stop}" stop-color="${color}"/>`).join("")}</linearGradient>
<linearGradient id="fade" gradientUnits="userSpaceOnUse" x1="0" y1="${fy}" x2="0" y2="${fallEnd}"><stop stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient>
<mask id="fall" maskUnits="userSpaceOnUse" x="${fx}" y="${n(HERO)}" width="${W / 2}" height="${n(ROW)}"><rect x="${fx}" y="${n(HERO)}" width="${W / 2}" height="${n(ROW)}" fill="url(#fade)"/></mask>
<radialGradient id="moon" cx=".38" cy=".36" r=".75"><stop stop-color="#fffdf2"/><stop offset=".6" stop-color="#f1ead2"/><stop offset="1" stop-color="#bdb9c9"/></radialGradient>
${radial("lava", "#ff6a2a", 0.4)}${radial("mist", "#6f9dff", 0.3)}${radial("warm", "#ffc169", 0.3)}${radial("mint", "#8ff0c0", 0.25)}${radial("lamp", "#ffd58a", 0.95)}${radial("halo", "#dfe6ff", 0.42)}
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

save("yildizlar", "Gece gökyüzünde yıldızlar", SECRET.tile, beam() + secret());

save("ay", "Dolunay", [1024, 0, 256, HERO],
  glow(1150, 128, 124, "halo") + `<circle cx="1150" cy="128" r="42" fill="url(#moon)"/><g fill="#a9a6ba" opacity=".32"><circle cx="1138" cy="116" r="8"/><circle cx="1163" cy="136" r="11"/><circle cx="1143" cy="147" r="5"/><circle cx="1166" cy="110" r="4"/></g>`);

PROJECTS.forEach(({ file, title, note, at: [column, row], ink }) => {
  const box = [column * (W / 2), HERO + row * ROW, W / 2, ROW];
  const { behind, body, front, still, free = "" } = effects[file](spots[file]);
  const label = text(title, box[0] + MARGIN, n(box[1] + 440), 42, ink) + text(note, box[0] + MARGIN, n(box[1] + 474), 25, ink, "text");
  save(file, `${title}: ${note}`, box, (file === "karayel" ? beam() : "") + drawClouds(box) + behind + `<g${still ? "" : ' class="float"'}>${body}${front}</g>` + free + label);
});
