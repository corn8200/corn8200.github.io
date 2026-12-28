import * as gl from "./lib/maplibre-gl.mjs";
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const D = JSON.parse($("#data").textContent), root = document.documentElement;
const calm = matchMedia("(prefers-reduced-motion: reduce)"), dark = matchMedia("(prefers-color-scheme: dark)"), wide = matchMedia("(min-width: 900px)");
const H = D.homes;
const strip = $("#cards"), here = new URL(".", import.meta.url).href;
let mode = "movie", cur = D.opts[0].id, map = null, routes = null, marks = [], homes = {}, eatMark = null, raf = 0, ready = false, side = false;
const opt = (id) => D.opts.find((o) => o.id === id);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const clock = (m) => `${(Math.floor(m / 60) + 11) % 12 + 1}:${String(m % 60).padStart(2, "0")}`, half = (m) => m >= 720 && m < 1440 ? "PM" : "AM";
const at = (m) => `${clock(m)} ${half(m)}`;
const times = (l) => l.map((m, i) => i < l.length - 1 && half(l[i + 1]) === half(m) ? clock(m) : at(m)).join(", ");

// The questions. Every answer is a test that a place, or one of its showings, has to pass.
const Q = [
  { k: "drive", q: "How far do you want to drive?", h: H.length ? "One way, for whichever house has the longer drive." : "One way, for whoever has the longer drive.", a: [["45", "45 min or less"], ["60", "Up to an hour"], ["90", "Up to 90 min"], ["any", "Any distance"]] },
  { k: "imax", q: "Do you want IMAX?", h: "IMAX with laser and Dolby Cinema are the best picture and sound around here.", a: [["imax", "Yes, it has to be IMAX"], ["big", "Any big premium screen"], ["any", "It doesn’t matter"]] },
  { k: "rec", q: "Do the seats have to recline?", h: "Yes means the listing says recliners for that same showing.", a: [["yes", "Yes, recliners"], ["any", "Regular seats are fine"]] },
  { k: "din", q: "When do you want dinner?", h: "This picks the movie times that leave room for it.", a: [["after", "After an afternoon movie"], ["before", "Before an evening movie"], ["seat", "At our seats, during it"], ["any", "We’ll figure it out"]] },
];
const RANK = { I: 3, D: 4, B: 2, S: 1, M: 1 }, rank = (g) => RANK[g[0]] + (g[0] === "I" && /laser/.test(g[2]) ? 1 : 0) + (g[1] === 1 ? 2 : g[1] === null ? 0.4 : 0);
const five = (n) => 5 * Math.round(n / 5);
const SLOT = { after: (m) => m >= 810 && m <= 1035, before: (m) => m >= 1110 && m < 1350, seat: (m) => m >= 915 && m <= 1200, any: () => true };
let ans = {}, qi = 0, view = "quiz", list = [], near1 = false, sort = "best", edit = false;

// The best showing at a place that passes the answers in `a`, or null.
function fits(o, a) {
  if (a.drive && a.drive !== "any" && five(o.hi) > +a.drive) return null;
  if (a.din === "seat" && !o.dine) return null;
  const slot = SLOT[a.din || "any"];
  const ok = o.g.filter((g) => (a.imax !== "imax" || g[0] === "I") && (a.imax !== "big" || "IDB".includes(g[0])) && (a.rec !== "yes" || g[1] === 1))
    .map((g) => ({ g, t: g[3].filter(slot) })).filter((x) => x.t.length);
  return ok.length ? ok.reduce((x, y) => rank(y.g) > rank(x.g) ? y : x) : null;
}
const score = (o, x) => rank(x.g) + (o.k ? 1.5 : 0) + (o.pick ? 0.6 : 0) - o.hi / 25;
const count = (a) => D.opts.filter((o) => fits(o, a)).length;
const MISS = {
  drive: (o) => `Longer drive than you asked`,
  imax: (o) => ans.imax === "imax" ? "Not IMAX" : "Not a big premium screen",
  rec: (o, x) => x.g[1] === 0 ? "No recliners" : "Recliners not listed",
  din: () => ans.din === "seat" ? "No dinner at your seat" : ans.din === "after" ? "No afternoon show that fits" : "No evening show that fits",
};
function subsets(k, n) { return n === 0 ? [[]] : k.flatMap((x, i) => subsets(k.slice(i + 1), n - 1).map((r) => [x, ...r])); }
function solve() {
  let out = D.opts.map((o) => ({ o, x: fits(o, ans), miss: [] })).filter((r) => r.x);
  near1 = !out.length;
  // Nothing has it all: give up one answer at a time and keep the places that miss by the least.
  const set = Object.keys(ans).filter((k) => ans[k] !== "any");
  for (let n = 1; !out.length && n <= set.length; n++) {
    const best = new Map();
    for (const drop of subsets(set, n)) for (const o of D.opts) {
      const a = { ...ans }; drop.forEach((k) => delete a[k]);
      const x = fits(o, a); if (!x) continue;
      const over = drop.includes("drive") ? (five(o.hi) - +ans.drive) / 12 : 0, s = score(o, x) - over;
      if (!best.has(o.id) || best.get(o.id).s < s) best.set(o.id, { o, x, miss: drop, s });
    }
    out = [...best.values()].sort((a, b) => b.s - a.s).slice(0, 6);
  }
  if (!near1) out.sort(sort === "near" ? (a, b) => a.o.hi - b.o.hi || a.o.lo - b.o.lo : (a, b) => score(b.o, b.x) - score(a.o, a.x));
  return out;
}

const eatOf = (o) => view === "res" && o.plan && plan(o) ? D.eats[plan(o)[3]] : undefined;
const box = () => root.style.setProperty("--h", (wide.matches ? 0 : $("main").offsetHeight) + "px");
const pad = () => { const p = pad0(), h = innerHeight - p.top - p.bottom; if (h < 90) { p.top -= Math.min(62, 90 - h); if (innerHeight - p.top - p.bottom < 60) p.bottom -= 40; } return p; };
const pad0 = () => wide.matches ? { left: $("dialog[open]") || side ? 960 : 480, top: 70, right: 90, bottom: 110 } : { left: H.length ? 44 : 78, right: H.length ? 44 : 78, top: $(".top").offsetHeight + 74, bottom: $("main").offsetHeight + 58 };

async function style() {
  const s = await (await fetch(`${here}map/${dark.matches ? "dark" : "light"}.json`)).json();
  s.glyphs = here + "map/glyphs/{fontstack}/{range}.pbf";
  s.sprite = here + "map/sprites/" + (dark.matches ? "dark" : "light");
  for (const l of s.layers) if (l.layout && l.layout["text-font"]) l.layout["text-font"] = JSON.parse(JSON.stringify(l.layout["text-font"]).replace(/Noto Sans (Regular|Medium|Italic)/g, "Noto-Sans-$1"));
  s.sources = { osm: { type: "vector", tiles: ["dn://{z}/{x}/{y}"], minzoom: 6, maxzoom: D.mz, bounds: D.tiles } };
  return s;
}
gl.addProtocol("dn", async (p, ctl) => {
  const [z, x, y] = p.url.slice(5).split("/").map(Number), k = 2 ** z, m = (lat) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * k;
  // Street detail is kept for the area the drives cross; farther out only the wider view exists.
  const [w, so, ea, n] = D.box;
  if (z > 10 && (x < Math.floor((w + 180) / 360 * k) || x > Math.floor((ea + 180) / 360 * k) || y < Math.floor(m(n)) || y > Math.floor(m(so)))) return { data: new ArrayBuffer(0) };
  const r = await fetch(here + "tiles/" + p.url.slice(5) + ".bin", { signal: ctl.signal });
  return { data: await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() };
});
const line = (c) => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: c && c.length > 1 ? c : [[0, 0], [0, 0]] } });
const cut = (c, f) => {
  if (f >= 1) return c;
  let n = 0; const d = c.map((p, i) => i ? (n += Math.hypot((p[0] - c[i - 1][0]) * 0.776, p[1] - c[i - 1][1])) : 0), t = n * f, i = d.findIndex((x) => x >= t);
  if (i < 1) return c.slice(0, 2);
  const k = (t - d[i - 1]) / (d[i] - d[i - 1] || 1), a = c[i - 1], b = c[i];
  return [...c.slice(0, i), [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]];
};
function layers() {
  const col = dark.matches ? { a: "#7cc4e6", b: "#f0ae6b", eat: "#f3eee2", edge: "#071a17" } : { a: "#1c6488", b: "#b8611c", eat: "#0e2a25", edge: "#ffffff" };
  const before = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
  for (const k of ["b", "a", "eat"]) map.addSource(k, { type: "geojson", data: line() });
  const round = { "line-cap": "round", "line-join": "round" }, off = { a: -2.4, b: 2.4 };
  for (const k of ["b", "a"]) map.addLayer({ id: k + "-e", type: "line", source: k, layout: round, paint: { "line-color": col.edge, "line-width": 8, "line-offset": off[k] } }, before);
  for (const k of ["b", "a"]) map.addLayer({ id: k, type: "line", source: k, layout: round, paint: { "line-color": col[k], "line-width": 4.4, "line-offset": off[k] } }, before);
  map.addLayer({ id: "eat", type: "line", source: "eat", layout: round, paint: { "line-color": col.eat, "line-width": 4, "line-dasharray": [0.4, 1.8] } }, before);
  map.addSource("homes", { type: "geojson", data: { type: "FeatureCollection", features: H.map((h) => ({ type: "Feature", properties: { c: col[h.k] }, geometry: { type: "Point", coordinates: h.at } })) } });
  map.addLayer({ id: "homes", type: "circle", source: "homes", paint: { "circle-radius": 6.5, "circle-color": ["get", "c"], "circle-stroke-width": 2.5, "circle-stroke-color": col.edge } });
  ready = true;
}
function draw(animate) {
  if (!ready || !routes) return;
  cancelAnimationFrame(raf);
  if (view === "quiz") { for (const k of ["a", "b", "eat"]) map.getSource(k).setData(line()); return; }
  const o = opt(cur), e = eatOf(o), a = routes["a-" + cur], b = routes["b-" + cur];
  map.getSource("eat").setData(line(e && routes[e.rt]));
  const put = (f) => { if (a) map.getSource("a").setData(line(cut(a, f))); if (b) map.getSource("b").setData(line(cut(b, f))); };
  if (!animate || calm.matches) return put(1);
  const t0 = performance.now();
  const step = (t) => { const f = Math.max(0, Math.min(1, (t - t0) / 1100)); put(1 - (1 - f) ** 3); if (f < 1) raf = requestAnimationFrame(step); };
  raf = requestAnimationFrame(step);
}
const showEat = () => { if (eatMark) eatMark.getElement().style.visibility = map.getZoom() > 11.2 ? "visible" : "hidden"; };
function pins() {
  const o = opt(cur), e = eatOf(o);
  const on = new Map((view === "quiz" ? D.opts.filter((x) => fits(x, ans)) : list.map((r) => r.o)).map((x, i) => [x.id, i + 1]));
  for (const m of marks) { m.el.classList.toggle("on", view === "res" && m.id === cur); m.el.classList.toggle("off", !on.has(m.id)); $(".dot", m.el).textContent = view === "res" ? on.get(m.id) || "" : ""; }
  H.forEach((h, i) => { homes[h.k].textContent = view === "res" ? `${h.n}, ${o.mins[i]} min` : h.n; });
  eatMark?.remove(); eatMark = null;
  if (!e) return;
  const el = document.createElement("div"); el.className = "lab eat"; el.textContent = e.n; el.setAttribute("aria-hidden", "true");
  eatMark = new gl.Marker({ element: el, anchor: e.at[1] >= o.at[1] ? "bottom" : "top" }).setLngLat(e.at).addTo(map); showEat();
}
function fit(pts, anim = true, maxZoom = 13, padding = pad()) {
  const b = pts.reduce((x, p) => x.extend(p), new gl.LngLatBounds(pts[0], pts[0]));
  map.fitBounds(b, { padding, maxZoom, duration: anim && !calm.matches ? 1100 : 0 });
}
const near = () => { const o = opt(cur), e = eatOf(o); fit([o.at, ...(e ? [e.at, ...routes[e.rt]] : [])], true, 13.4); };
const trip = (anim) => H.length && routes["a-" + cur] ? fit([...routes["a-" + cur], ...routes["b-" + cur]], anim) : (() => { const o = opt(cur), e = eatOf(o); fit([o.at, ...(e ? [e.at, ...routes[e.rt]] : [])], anim, 10.5); })();
const overview = (anim = true) => fit([...H.map((h) => h.at), ...(list.length ? list.map((r) => r.o.at) : D.opts.map((o) => o.at))], anim, 11, wide.matches ? pad() : { left: H.length ? 74 : 34, right: 34, top: $(".top").offsetHeight + 34, bottom: $("main").offsetHeight + (view === "quiz" ? 26 : 44) });
function choose(id, { scroll = true, fly = true } = {}) {
  const same = id === cur; cur = id;
  for (const c of $$(".card[data-id]")) c.classList.toggle("on", c.dataset.id === id);
  if (scroll) center(id);
  if (map && routes) { pins(); draw(!same); if (fly) trip(true); }
}
let hold = 0, st = 0;
function center(id) {
  const c = $(`.card[data-id="${id}"]`), behavior = calm.matches ? "auto" : "smooth"; hold = Date.now() + 700;
  if (wide.matches) strip.scrollTo({ top: c.offsetTop - 60, behavior }); else strip.scrollTo({ left: c.offsetLeft - (strip.clientWidth - c.offsetWidth) / 2, behavior });
}
strip.addEventListener("scroll", () => { if (wide.matches) return; clearTimeout(st); st = setTimeout(() => {
  if (Date.now() < hold) return;
  const mid = strip.scrollLeft + strip.clientWidth / 2, gap = (c) => Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid);
  const c = $$(".card").reduce((a, b) => gap(b) < gap(a) ? b : a);
  if (c.dataset.id && c.dataset.id !== cur) choose(c.dataset.id, { scroll: false });
}, 110); }, { passive: true });

function open(id) {
  const d = $(id === "compare" ? "#compare" : "#s-" + id);
  for (const f of $$("figure[data-src]", d)) { const im = new Image(); im.alt = f.dataset.alt; im.src = f.dataset.src; $(".im", f).append(im); delete f.dataset.src; }
  d.showModal();
  for (const x of $$(".scroll,.gal", d)) { x.scrollTop = 0; x.scrollLeft = 0; }
}
strip.addEventListener("click", (e) => { const b = e.target.closest("[data-open]"); if (!b) return; choose(b.dataset.open, { fly: false }); side = true; if (map && routes) close2(); side = false; open(b.dataset.open); });
const close2 = near;
$("#cmpbtn").onclick = () => { compare(); open("compare"); };
$("#all").onclick = () => map && overview();
for (const d of $$("dialog")) {
  $("[data-close]", d).onclick = () => d.close();
  d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
  d.addEventListener("close", () => { d.style.transform = ""; if (map && routes && d.id !== "compare") { if (list.length > 1 && !H.length) overview(); else trip(true); }; });
  const g = $(".grab", d); let y = null;
  g.addEventListener("pointerdown", (e) => { if (wide.matches || e.target.closest("button")) return; y = e.clientY; g.setPointerCapture(e.pointerId); });
  g.addEventListener("pointermove", (e) => { if (y !== null) d.style.transform = `translateY(${Math.max(0, e.clientY - y)}px)`; });
  g.addEventListener("pointerup", (e) => { if (y === null) return; const m = e.clientY - y; y = null; if (m > 110) d.close(); else d.style.transform = ""; });
}
for (const b of $$("[data-mode]")) b.onclick = () => {
  mode = b.dataset.mode; root.className = "mode-" + mode + " st-" + view;
  $$("[data-mode]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.mode === mode)));
  if (map && routes) { pins(); draw(false); }
};

// The plan for a place checked for dinner, when its movie time is one that fits the answers.
function plan(o) {
  const r = list.find((x) => x.o === o), p = o.plan?.[mode];
  return p && (!r || r.x.t.includes(p[0])) ? p : null;
}
const TXT = { drive: { 45: "45 min or less", 60: "Up to an hour", 90: "Up to 90 min", any: "Any distance" }, imax: { imax: "IMAX", big: "Big screen", any: "Any screen" }, rec: { yes: "Recliners", any: "Any seats" }, din: { after: "Dinner after", before: "Dinner before", seat: "Dinner at your seat", any: "Dinner open" } };
const RC = { 1: ["y", "Recliners"], 0: ["n", "No recliners"], null: ["u", "Recliners not listed"] };
const drv = (o) => o.lo === o.hi ? `${o.lo} min` : `${o.lo} to ${o.hi} min`;
function glance(o, x) {
  const p = plan(o);
  if (p && p[1] === null) return `${at(p[0])} movie, dinner at your seat`;
  if (p) return p[0] < p[1] ? `${at(p[0])} movie, ${at(p[1])} ${p[2]}` : `${at(p[1])} ${p[2]}, ${at(p[0])} movie`;
  return times(x.t.slice(0, 5));
}
function card({ o, x, miss }, i) {
  const [c, t] = RC[x.g[1]], tag = near1 ? (i ? "" : "Closest match") : i || sort === "near" ? "" : "Best match";
  const dr = H.length ? `<span class="j">${H[0].n} ${o.mins[0]} min</span><span class="f">${H[1].n} ${o.mins[1]} min</span>` : `<span class="o">About ${drv(o)} drive</span>`;
  return `<li class="card" data-id="${o.id}"><button type="button" class="open" data-open="${o.id}" aria-haspopup="dialog">
<span class="pic">${o.p ? `<img src="${D.base}p/${o.p[0]}.jpg" alt="${esc(o.p[1])}" width="1200" height="900" loading="lazy"><span class="cap">${esc(o.p[2])}</span>` : `<span class="np">No photo found</span>`}${tag ? `<span class="pick">${tag}</span>` : ""}</span>
<span class="txt"><span class="nm"><span class="no">${i + 1}</span>${esc(o.name)}</span><span class="th">${esc(o.th)}</span><span class="sp">${miss.map((k) => `<b class="ms">${MISS[k](o, x)}</b>`).join("")}<b>${esc(x.g[2])}</b>${miss.includes("rec") ? "" : `<b class="r${c}">${t}</b>`}</span><span class="when">${esc(glance(o, x))}</span>
<span class="dr">${dr}</span></span></button></li>`;
}
const say = (n) => n === 1 ? "1 place has it" : `${n} places have it`;
function ask(i, focus = true) {
  view = "quiz"; qi = i; root.className = "mode-" + mode + " st-quiz";
  const q = Q[i]; list = [];
  $("#step").textContent = `Question ${i + 1} of ${Q.length}`; $("#q").textContent = q.q; $("#hint").textContent = q.h;
  $("#left").textContent = say(count(ans)); $("#back").hidden = i === 0 && !edit;
  $("#ans").innerHTML = q.a.map(([v, t]) => { const n = count({ ...ans, [q.k]: v }); return `<button type="button" data-v="${v}" aria-pressed="${ans[q.k] === v}"><b>${t}</b><span>${n ? n + (n === 1 ? " place" : " places") : "0, see closest"}</span></button>`; }).join("");
  if (focus) $("#q").focus({ preventScroll: true });
  box(); if (map && routes) { pins(); draw(false); overview(); }
}
function results(focus = true, fly = true) {
  view = "res"; root.className = "mode-" + mode + " st-res"; list = solve();
  const n = list.length, b = list[0], done = Object.keys(ans).length;
  $("#rh").textContent = !done ? `All ${n} places` : near1 ? "Nothing has all of that" : n === 1 ? `Only ${b.o.name} fits` : `${n} places fit`;
  const what = `${b.x.g[2]}${b.x.g[1] === 1 ? " and recliners" : ""}`;
  $("#rp").textContent = near1 ? `${b.o.name} comes closest. ${b.miss.map((k) => MISS[k](b.o, b.x)).join(". ")}.`
    : sort === "near" ? `Closest first: ${b.o.name}, about ${drv(b.o)}.`
    : `Best match: ${b.o.name}. ${what}, about ${drv(b.o)} away.`;
  $("#chips").innerHTML = Q.map((q, i) => `<button type="button" data-q="${i}">${ans[q.k] ? TXT[q.k][ans[q.k]] : q.k === "drive" ? "Drive?" : q.k === "imax" ? "IMAX?" : q.k === "rec" ? "Recliners?" : "Dinner?"}</button>`).join("") + (n > 1 && !near1 ? `<button type="button" id="sort" aria-pressed="${sort === "near"}">Closest first</button>` : "");
  $("#every").hidden = !done;
  for (const c of $$(".card[data-id]", strip)) c.remove();
  strip.insertAdjacentHTML("afterbegin", list.map(card).join(""));
  strip.scrollLeft = 0; strip.scrollTop = 0; box();
  if (focus) $("#rh").focus({ preventScroll: true });
  cur = b.o.id; choose(cur, { scroll: false, fly: false });
  if (map && routes && fly) { draw(true); if (n > 1 && n < 12) overview(); else if (n === 1) trip(true); else overview(); }
}
$("#ans").onclick = (e) => {
  const b = e.target.closest("button"); if (!b) return;
  ans[Q[qi].k] = b.dataset.v;
  if (Q[qi].k === "din") { mode = b.dataset.v === "before" ? "dinner" : "movie"; $$("[data-mode]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.mode === mode))); }
  const next = Q.findIndex((q) => !ans[q.k]);
  if (next < 0 || edit) { edit = false; results(); } else ask(next);
};
$("#back").onclick = () => { if (edit) { edit = false; return results(); } const i = Math.max(0, qi - 1); for (const q of Q.slice(i)) delete ans[q.k]; ask(i); };
const clear = () => { ans = {}; sort = "best"; edit = false; mode = "movie"; $$("[data-mode]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.mode === mode))); };
$("#skip").onclick = $("#every").onclick = () => { clear(); results(); };
$("#again").onclick = () => { clear(); ask(0); };
$("#chips").onclick = (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.id === "sort") { sort = sort === "near" ? "best" : "near"; results(false); $("#sort")?.focus({ preventScroll: true }); } else { edit = true; ask(+b.dataset.q); }
};
function compare() {
  const top = list.slice(0, 6), row = (n, f) => `<tr><th scope="row">${n}</th>${top.map((r) => `<td>${f(r)}</td>`).join("")}</tr>`;
  $("#cmpt").innerHTML = `<thead><tr><td></td>${top.map(({ o }) => `<th scope="col">${o.p ? `<img src="${D.base}p/${o.p[0]}.jpg" alt="" width="1200" height="900">` : `<span class="np">No photo found</span>`}<span>${esc(o.name)}</span></th>`).join("")}</tr></thead><tbody>`
    + row("Screen", ({ x }) => esc(x.g[2])) + row("Recliners", ({ x }) => `<b class="r${RC[x.g[1]][0]}">${{ 1: "Yes", 0: "No", null: "Not listed" }[x.g[1]]}</b>`)
    + (H.length ? row("From " + H[0].n, ({ o }) => `<b>${o.mins[0]} min</b><br>${o.mi[0]} mi${o.toll ? ", tolls" : ""}`) + row("From " + H[1].n, ({ o }) => `<b>${o.mins[1]} min</b><br>${o.mi[1]} mi${o.toll ? ", tolls" : ""}`) : row("Drive", ({ o }) => `<b>${drv(o)}</b>${o.toll ? "<br>tolls" : ""}`))
    + row("Times", ({ x }) => times(x.t)) + row("Dinner", ({ o }) => { const p = plan(o); return p ? p[1] === null ? "At your seat" : `${at(p[1])}, ${esc(p[2])}${p[4] ? "" : ", call for a table"}` : o.dine ? "Food at your seat" : "Not matched yet"; })
    + row("Cost for four", ({ o }) => plan(o) ? `<b>${esc(o.cost[mode][1])}</b><br>${esc(o.cost[mode][2])}` : "Not priced") + "</tbody>";
}
addEventListener("resize", box); new ResizeObserver(box).observe($("main"));
ask(0, false);
try {
  const [s, r] = await Promise.all([style(), fetch(here + "map/routes.json").then((x) => x.json())]);
  routes = r;
  map = new gl.Map({ container: "map", style: s, center: [-77.6, 39.2], zoom: 9, minZoom: 6, maxZoom: 16, maxBounds: [D.bounds.slice(0, 2), D.bounds.slice(2)], attributionControl: false, dragRotate: false, pitchWithRotate: false });
  map.touchZoomRotate.disableRotation();
  D.opts.forEach((o, i) => {
    const el = document.createElement("div"); el.className = "mk"; el.setAttribute("aria-hidden", "true");
    el.innerHTML = `<span class="dot"></span><span class="lab">${o.name}</span>`;
    el.addEventListener("click", (e) => { e.stopPropagation(); if (view === "quiz") return; if (cur === o.id) near(); else choose(o.id); });
    new gl.Marker({ element: el, anchor: "top", offset: [0, -17] }).setLngLat(o.at).addTo(map); marks.push({ id: o.id, el });
  });
  for (const { k, at } of H) {
    const el = document.createElement("div"); el.className = "lab home h" + k; el.setAttribute("aria-hidden", "true"); homes[k] = el;
    new gl.Marker({ element: el, anchor: "right", offset: [-9, k === "b" ? -4 : 2] }).setLngLat(at).addTo(map);
  }
  map.on("zoom", showEat);
  pins(); overview(false);
  map.on("load", () => { layers(); draw(true); });
  dark.addEventListener("change", async () => { ready = false; map.setStyle(await style(), { diff: false }); map.once("style.load", () => { layers(); draw(false); }); });
  wide.addEventListener("change", () => { box(); overview(false); });
} catch (e) { $("#map").dataset.off = String(e); }
