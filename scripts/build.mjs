// Builds the SVG cards in assets/ from live GitHub data. No dependencies (Node 20+).
// Run: node scripts/build.mjs   (GITHUB_TOKEN is optional, used for the REST API)
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const USER = "jimmy6199";
const OUT = fileURLToPath(new URL("../assets/", import.meta.url));
const FIRST_YEAR = 2018;

// Palette: warm dark, taken from muhammadjamshaid.dev dark mode.
const C = {
  bg: "#161512",
  card: "#1b1916",
  line: "#3b362f",
  dim: "#8f8678",
  text: "#d9d2c5",
  ink: "#f0ebe2",
  green: "#9fbf7f",
  levels: ["#25221e", "#3d4a31", "#5a7343", "#7d9a5f", "#9fbf7f"],
};
const SANS = "-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);
const fmt = (n) => n.toLocaleString("en-US");
const r1 = (n) => Math.round(n * 10) / 10;

async function get(url, json = false) {
  const headers = { "User-Agent": "profile-readme-build" };
  if (json && process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return json ? res.json() : res.text();
}

// ---------- data ----------
const attr = (tag, name) => tag.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1];

async function calendar(from, to) {
  const q = from ? `?from=${from}&to=${to}` : "";
  const html = await get(`https://github.com/users/${USER}/contributions${q}`);
  const tips = new Map(
    [...html.matchAll(/<tool-tip\b([^>]+)>\s*(No|[\d,]+) contributions?\b[^<]*<\/tool-tip>/g)].map(([, tag, n]) => [
      attr(tag, "for"),
      Number(n.replaceAll(",", "")) || 0,
    ]),
  );
  const days = [...html.matchAll(/<td\b([^>]*\bdata-date="[^"]+"[^>]*)>/g)]
    .map(([, tag]) => ({
      date: attr(tag, "data-date"),
      level: Number(attr(tag, "data-level")),
      count: tips.get(attr(tag, "id")),
    }))
    .filter((d) => /^\d{4}-\d\d-\d\d$/.test(d.date) && d.level >= 0 && d.level <= 4)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (days.length < 350 || days.some((d) => d.count === undefined))
    throw new Error("GitHub calendar incomplete; keeping the old cards.");
  return days;
}

const thisYear = new Date().getUTCFullYear();
const yearList = Array.from({ length: thisYear - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i);
const [account, last, ...perYear] = await Promise.all([
  get(`https://api.github.com/users/${USER}`, true),
  calendar(),
  ...yearList.map((y) => calendar(`${y}-01-01`, `${y}-12-31`)),
]);

const total = last.reduce((n, d) => n + d.count, 0);
const activeDays = last.filter((d) => d.count).length;
const best = last.reduce((a, d) => (d.count > a.count ? d : a), last[0]);

const years = yearList
  .map((y, i) => ({ year: y, total: perYear[i].filter((d) => d.date.startsWith(`${y}-`)).reduce((n, d) => n + d.count, 0) }))
  .filter((y, i, all) => y.total > 0 || all.slice(0, i).some((p) => p.total > 0));
const allTime = years.reduce((n, y) => n + y.total, 0);


// weeks (Sunday start) for the calendar and the weekly line
const weeks = [];
for (const d of last) {
  const day = new Date(`${d.date}T00:00:00Z`).getUTCDay();
  if (!weeks.length || day === 0) weeks.push([]);
  weeks.at(-1).push({ ...d, day });
}

// ---------- svg helpers ----------
const svg = (w, h, title, body, defs = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title>` +
  (defs ? `<defs>${defs}</defs>` : "") +
  `<rect width="${w}" height="${h}" rx="14" fill="${C.card}" stroke="${C.line}"/>${body}</svg>\n`;
const text = (x, y, s, { size = 13, fill = C.text, font = SANS, weight = 400, anchor = "start", ls = 0 } = {}) =>
  `<text x="${x}" y="${y}" fill="${fill}" font-family="${font}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}"${ls ? ` letter-spacing="${ls}"` : ""}>${esc(s)}</text>`;
const eyebrow = (x, y, s) => text(x, y, s.toUpperCase(), { size: 11, fill: C.dim, font: MONO, ls: 1.4 });
const range = `${last[0].date} to ${last.at(-1).date}`;

// halftone dot field, darker toward one side (nod to the portfolio reel)
function halftone(x0, y0, w, h, pitch, fromRight = true) {
  let out = "";
  for (let y = y0 + pitch / 2; y < y0 + h; y += pitch)
    for (let x = x0 + pitch / 2; x < x0 + w; x += pitch) {
      const t = fromRight ? (x - x0) / w : 1 - (x - x0) / w;
      const wave = 0.5 + 0.5 * Math.sin((x + y * 1.7) / 38);
      const r = pitch * 0.5 * Math.max(0, t * t * (0.55 + 0.45 * wave));
      if (r > 0.35) out += `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}"/>`;
    }
  return out;
}

const MARK = (x, y, s) =>
  `<g transform="translate(${x} ${y}) scale(${s / 64})"><rect width="64" height="64" rx="14" fill="#2b2722" stroke="${C.line}"/>` +
  `<path d="M13 45V20l9.5 14L32 20v25" fill="none" stroke="#f7f5ee" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"/>` +
  `<path d="M46 20v17.5a7.5 7.5 0 0 1-12.5 5.6" fill="none" stroke="#f7f5ee" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"/>` +
  `<circle cx="51.5" cy="45" r="3" fill="${C.green}"><animate attributeName="r" values="3;4.6;3" dur="2.4s" repeatCount="indefinite"/></circle></g>`;

const files = {};

// ---------- header ----------
files["header.svg"] = svg(
  960,
  230,
  "Muhammad Jamshaid, AI Engineer and Full-Stack Developer",
  `<g fill="${C.line}" opacity=".9">${halftone(520, 0, 440, 230, 13)}</g>` +
    MARK(48, 52, 64) +
    text(48, 160, "Muhammad Jamshaid", { size: 44, fill: C.ink, weight: 700 }) +
    text(48, 190, "AI ENGINEER  ·  FULL-STACK DEVELOPER", { size: 14, fill: C.green, font: MONO, ls: 2 }) +
    text(912, 60, "Lahore · Islamabad · Remote worldwide", { size: 13, fill: C.dim, font: MONO, anchor: "end" }) +
    text(912, 196, "muhammadjamshaid.dev", { size: 14, fill: C.text, font: MONO, anchor: "end" }) +
    `<rect x="912" y="202" width="0" height="2" fill="${C.green}" transform="scale(-1 1) translate(-1824 0)"><animate attributeName="width" values="0;170;170" keyTimes="0;.35;1" dur="5s" repeatCount="indefinite"/></rect>`,
);

// ---------- stats row ----------
{
  const tiles = [
    [fmt(total), "contributions", "last 12 months"],
    [fmt(allTime), "all time", `since ${years[0]?.year ?? thisYear}`],
    [fmt(activeDays), "active days", `of ${last.length}`],
    [fmt(best.count), "busiest day", best.date],
  ];
  const w = 960 / tiles.length;
  let body = "";
  tiles.forEach(([v, l, s], i) => {
    const x = i * w + 32;
    if (i) body += `<line x1="${i * w}" y1="28" x2="${i * w}" y2="112" stroke="${C.line}"/>`;
    body += text(x, 66, v, { size: 34, fill: i === 0 ? C.green : C.ink, weight: 700 });
    body += text(x, 90, l, { size: 13, fill: C.text });
    body += text(x, 108, s, { size: 11, fill: C.dim, font: MONO });
  });
  files["stats.svg"] = svg(960, 140, `GitHub stats: ${fmt(total)} contributions in the last 12 months`, body);
}

// ---------- focus ----------
{
  const items = [
    ["AI agents", "LangGraph, multi-agent, human approval"],
    ["MCP and tool calling", "typed tools that act on real systems"],
    ["RAG", "answers from documents, with citations"],
    ["Evals and tracing", "LangSmith datasets before shipping"],
    ["Full-stack SaaS", "Next.js, NestJS, Node, AWS"],
  ];
  let body = eyebrow(28, 40, "What I build") + text(28, 62, "Applied AI, shipped as real products", { size: 12, fill: C.dim });
  items.forEach(([t, d], i) => {
    const y = 96 + i * 28;
    body += `<circle cx="33" cy="${y - 4}" r="4" fill="${C.levels[4 - (i % 2)]}"/>`;
    body += text(48, y, t, { size: 13, fill: C.ink, weight: 600 });
    body += text(442, y, d, { size: 11, fill: C.dim, font: MONO, anchor: "end" });
  });
  files["focus.svg"] = svg(470, 240, "What I build: AI agents, MCP tools, RAG, evals and full-stack SaaS", body);
}

// ---------- contributions by year ----------
{
  const max = Math.max(1, ...years.map((y) => y.total));
  const n = Math.max(1, years.length);
  const gap = 14;
  const bw = Math.min(56, (414 - gap * (n - 1)) / n);
  const x0 = 28 + (414 - (bw * n + gap * (n - 1))) / 2;
  let body = eyebrow(28, 40, "By year") + text(28, 62, `${fmt(allTime)} contributions in total`, { size: 12, fill: C.dim });
  years.forEach((y, i) => {
    const h = Math.max(2, (120 * y.total) / max);
    const x = x0 + i * (bw + gap);
    const top = 206 - h;
    const fill = y.year === thisYear ? C.green : C.levels[3];
    body += `<rect x="${r1(x)}" y="${r1(top)}" width="${r1(bw)}" height="${r1(h)}" rx="4" fill="${fill}"/>`;
    body += text(r1(x + bw / 2), r1(top - 8), fmt(y.total), { size: 11, fill: C.text, font: MONO, anchor: "middle" });
    body += text(r1(x + bw / 2), 226, y.year, { size: 11, fill: C.dim, font: MONO, anchor: "middle" });
  });
  files["years.svg"] = svg(470, 240, "Contributions per year", body);
}

// ---------- calendar ----------
{
  const cell = 13;
  const step = 16;
  const x0 = 60;
  const y0 = 92;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  let body =
    eyebrow(28, 40, "Contribution calendar") +
    text(28, 62, range, { size: 12, fill: C.dim, font: MONO }) +
    text(932, 62, `busiest day ${best.date} · ${best.count}`, { size: 12, fill: C.dim, font: MONO, anchor: "end" });
  ["Mon", "Wed", "Fri"].forEach((d, i) => (body += text(28, y0 + (1 + i * 2) * step + 10, d, { size: 10, fill: C.dim, font: MONO })));
  let lastMonth = -1;
  weeks.forEach((w, wi) => {
    const m = Number(w[0].date.slice(5, 7)) - 1;
    if (m !== lastMonth && w[0].date.slice(8) <= "07" && wi < weeks.length - 2) {
      body += text(x0 + wi * step, y0 - 10, months[m], { size: 10, fill: C.dim, font: MONO });
      lastMonth = m;
    }
    for (const d of w)
      body += `<rect x="${x0 + wi * step}" y="${y0 + d.day * step}" width="${cell}" height="${cell}" rx="3" fill="${C.levels[d.level]}"><title>${d.date}: ${d.count}</title></rect>`;
  });
  const gw = weeks.length * step;
  // a soft scan line that sweeps the calendar
  body += `<g clip-path="url(#grid)"><rect x="${x0 - 40}" y="${y0 - 4}" width="40" height="${7 * step + 4}" fill="url(#scan)"><animate attributeName="x" values="${x0 - 40};${x0 + gw}" dur="7s" repeatCount="indefinite"/></rect></g>`;
  const ly = y0 + 7 * step + 22;
  body += text(x0, ly + 10, `${fmt(total)} contributions in the last year`, { size: 12, fill: C.text });
  body += text(x0 + gw - 6 * step - 40, ly + 10, "Less", { size: 10, fill: C.dim, font: MONO, anchor: "end" });
  C.levels.forEach((c, i) => (body += `<rect x="${x0 + gw - 6 * step - 32 + i * step}" y="${ly}" width="${cell}" height="${cell}" rx="3" fill="${c}"/>`));
  body += text(x0 + gw - 6 * step - 32 + 5 * step + 4, ly + 10, "More", { size: 10, fill: C.dim, font: MONO });
  files["calendar.svg"] = svg(
    960,
    ly + 40,
    `Contribution calendar: ${fmt(total)} contributions in the last year`,
    body,
    `<linearGradient id="scan"><stop offset="0" stop-color="${C.green}" stop-opacity="0"/><stop offset="1" stop-color="${C.green}" stop-opacity=".28"/></linearGradient><clipPath id="grid"><rect x="${x0}" y="${y0 - 4}" width="${gw}" height="${7 * step + 4}"/></clipPath>`,
  );
}

// ---------- weekly activity line ----------
{
  const totals = weeks.map((w) => w.reduce((n, d) => n + d.count, 0));
  const max = Math.max(1, ...totals);
  const x0 = 28;
  const w = 904;
  const top = 80;
  const h = 110;
  const pts = totals.map((t, i) => [x0 + (w * i) / Math.max(1, totals.length - 1), top + h - (h * t) / max]);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${r1(x)} ${r1(y)}`).join("");
  const area = `${line}L${x0 + w} ${top + h}L${x0} ${top + h}Z`;
  let body = eyebrow(28, 40, "Weekly activity") + text(28, 62, range, { size: 12, fill: C.dim, font: MONO });
  for (let i = 0; i <= 3; i++) body += `<line x1="${x0}" x2="${x0 + w}" y1="${top + (h * i) / 3}" y2="${top + (h * i) / 3}" stroke="${C.line}" stroke-dasharray="2 5"/>`;
  body += `<path d="${area}" fill="url(#fade)"/>`;
  body += `<path d="${line}" fill="none" stroke="${C.green}" stroke-width="2" stroke-linejoin="round"/>`;
  const [px, py] = pts.reduce((a, p) => (p[1] < a[1] ? p : a));
  body += `<circle cx="${r1(px)}" cy="${r1(py)}" r="4" fill="${C.green}"/>` + text(r1(px), r1(py - 10), `${max} / week`, { size: 11, fill: C.text, font: MONO, anchor: "middle" });
  files["activity.svg"] = svg(
    960,
    220,
    "Weekly contribution activity over the last year",
    body,
    `<linearGradient id="fade" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${C.green}" stop-opacity=".32"/><stop offset="1" stop-color="${C.green}" stop-opacity="0"/></linearGradient>`,
  );
}

// ---------- footer ----------
files["footer.svg"] = svg(
  960,
  110,
  "Thanks for stopping by",
  `<g fill="${C.line}">${halftone(0, 0, 360, 110, 12, false)}</g><g fill="${C.line}">${halftone(600, 0, 360, 110, 12, true)}</g>` +
    text(480, 52, "Thanks for stopping by.", { size: 20, fill: C.ink, weight: 600, anchor: "middle" }) +
    text(480, 78, `updated ${last.at(-1).date}`, { size: 11, fill: C.dim, font: MONO, anchor: "middle" }),
);

await mkdir(OUT, { recursive: true });
for (const [name, body] of Object.entries(files)) await writeFile(OUT + name, body);
console.log(`wrote ${Object.keys(files).length} cards · ${fmt(total)} last year · ${fmt(allTime)} all time · repos ${account.public_repos}`);
