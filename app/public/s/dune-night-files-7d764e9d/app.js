import * as gl from "./lib/maplibre-gl.mjs";
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const D = JSON.parse($("#data").textContent), root = document.documentElement;
const calm = matchMedia("(prefers-reduced-motion: reduce)"), dark = matchMedia("(prefers-color-scheme: dark)"), wide = matchMedia("(min-width: 900px)");
const H = D.homes;
const strip = $(".cards"), here = new URL(".", import.meta.url).href;
let mode = "movie", cur = D.opts[0].id, map = null, routes = null, marks = [], homes = {}, eatMark = null, raf = 0, ready = false, side = false;
const opt = (id) => D.opts.find((o) => o.id === id);

const box = () => root.style.setProperty("--h", (wide.matches ? 0 : $("main").offsetHeight) + "px");
const pad = () => wide.matches ? { left: $("dialog[open]") || side ? 960 : 480, top: 70, right: 90, bottom: 110 } : { left: H.length ? 44 : 78, right: H.length ? 44 : 78, top: $(".top").offsetHeight + 74, bottom: $("main").offsetHeight + 58 };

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
  const o = opt(cur), e = D.eats[o[mode]], a = routes["a-" + cur], b = routes["b-" + cur];
  map.getSource("eat").setData(line(e && routes[e.rt]));
  const put = (f) => { if (a) map.getSource("a").setData(line(cut(a, f))); if (b) map.getSource("b").setData(line(cut(b, f))); };
  if (!animate || calm.matches) return put(1);
  const t0 = performance.now();
  const step = (t) => { const f = Math.max(0, Math.min(1, (t - t0) / 1100)); put(1 - (1 - f) ** 3); if (f < 1) raf = requestAnimationFrame(step); };
  raf = requestAnimationFrame(step);
}
const showEat = () => { if (eatMark) eatMark.getElement().style.visibility = map.getZoom() > 11.2 ? "visible" : "hidden"; };
function pins() {
  const o = opt(cur), e = D.eats[o[mode]];
  for (const m of marks) m.el.classList.toggle("on", m.id === cur);
  H.forEach((h, i) => { homes[h.k].textContent = `${h.n}, ${o.mins[i]} min`; });
  eatMark?.remove(); eatMark = null;
  if (!e) return;
  const el = document.createElement("div"); el.className = "lab eat"; el.textContent = e.n; el.setAttribute("aria-hidden", "true");
  eatMark = new gl.Marker({ element: el, anchor: e.at[1] >= o.at[1] ? "bottom" : "top" }).setLngLat(e.at).addTo(map); showEat();
}
function fit(pts, anim = true, maxZoom = 13) {
  const b = pts.reduce((x, p) => x.extend(p), new gl.LngLatBounds(pts[0], pts[0]));
  map.fitBounds(b, { padding: pad(), maxZoom, duration: anim && !calm.matches ? 1100 : 0 });
}
const near = () => { const o = opt(cur), e = D.eats[o[mode]]; fit([o.at, ...(e ? [e.at, ...routes[e.rt]] : [])], true, 13.4); };
const trip = (anim) => H.length ? fit([...routes["a-" + cur], ...routes["b-" + cur]], anim) : (() => { const o = opt(cur), e = D.eats[o[mode]]; fit([o.at, ...(e ? [e.at, ...routes[e.rt]] : [])], anim, 12); })();
const overview = (anim = true) => fit([...H.map((h) => h.at), ...D.opts.map((o) => o.at)], anim);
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
for (const b of $$("[data-open]")) b.onclick = () => { choose(b.dataset.open, { fly: false }); side = true; if (map && routes) near(); side = false; open(b.dataset.open); };
$("#cmpbtn").onclick = () => open("compare");
$("#all").onclick = () => map && overview();
for (const d of $$("dialog")) {
  $("[data-close]", d).onclick = () => d.close();
  d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
  d.addEventListener("close", () => { d.style.transform = ""; if (map && routes && d.id !== "compare") trip(true); });
  const g = $(".grab", d); let y = null;
  g.addEventListener("pointerdown", (e) => { if (wide.matches || e.target.closest("button")) return; y = e.clientY; g.setPointerCapture(e.pointerId); });
  g.addEventListener("pointermove", (e) => { if (y !== null) d.style.transform = `translateY(${Math.max(0, e.clientY - y)}px)`; });
  g.addEventListener("pointerup", (e) => { if (y === null) return; const m = e.clientY - y; y = null; if (m > 110) d.close(); else d.style.transform = ""; });
}
for (const b of $$("[data-mode]")) b.onclick = () => {
  mode = b.dataset.mode; root.classList.remove("mode-movie", "mode-dinner"); root.classList.add("mode-" + mode);
  $$("[data-mode]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
  if (map && routes) { pins(); draw(false); }
};
box(); addEventListener("resize", box); new ResizeObserver(box).observe($("main"));
choose(cur, { scroll: false, fly: false });
try {
  const [s, r] = await Promise.all([style(), fetch(here + "map/routes.json").then((x) => x.json())]);
  routes = r;
  map = new gl.Map({ container: "map", style: s, center: [-77.6, 39.2], zoom: 9, minZoom: 7, maxZoom: 16, maxBounds: [D.bounds.slice(0, 2), D.bounds.slice(2)], attributionControl: false, dragRotate: false, pitchWithRotate: false });
  map.touchZoomRotate.disableRotation();
  D.opts.forEach((o, i) => {
    const el = document.createElement("div"); el.className = "mk"; el.setAttribute("aria-hidden", "true");
    el.innerHTML = `<span class="dot">${i + 1}</span><span class="lab">${o.name}</span>`;
    el.addEventListener("click", (e) => { e.stopPropagation(); if (cur === o.id) near(); else choose(o.id); });
    new gl.Marker({ element: el, anchor: "top", offset: [0, -17] }).setLngLat(o.at).addTo(map); marks.push({ id: o.id, el });
  });
  for (const { k, at } of H) {
    const el = document.createElement("div"); el.className = "lab home h" + k; el.setAttribute("aria-hidden", "true"); homes[k] = el;
    new gl.Marker({ element: el, anchor: "left", offset: [9, k === "b" ? -6 : 0] }).setLngLat(at).addTo(map);
  }
  map.on("zoom", showEat);
  pins(); if (H.length) trip(false); else overview(false);
  map.on("load", () => { layers(); draw(true); });
  dark.addEventListener("change", async () => { ready = false; map.setStyle(await style(), { diff: false }); map.once("style.load", () => { layers(); draw(false); }); });
  wide.addEventListener("change", () => trip(false));
} catch (e) { $("#map").dataset.off = String(e); }
