// ---------- User interface ----------
const $ = id => document.getElementById(id);
const STYLE = {
  open:      {label:"Open (waiting)",       fill:"#fff4cc", stroke:"#b58900"},
  branched:  {label:"Branched",             fill:"#e3ecfd", stroke:"#2455c3"},
  integer:   {label:"Integer solution",     fill:"#d8f3df", stroke:"#23834a"},
  pruned:    {label:"Pruned by bound",      fill:"#e6e8ec", stroke:"#6b7381"},
  infeasible:{label:"Pruned: infeasible",   fill:"#fde0de", stroke:"#c0392b"}
};
let snaps = [], at = 0, selected = 0, timer = null;

function stopPlay() { clearInterval(timer); timer = null; $("play").textContent = "Auto play"; }

function restart() {
  stopPlay();
  snaps = branchAndBound({selection:$("selection").value, branching:$("branching").value, rounding:$("rounding").checked});
  go(0);
}

function go(i) {
  at = Math.max(0, Math.min(i, snaps.length-1));
  selected = snaps[at].focus;
  render();
  // Keep the active node visible when the tree is wider than the screen.
  const g = document.querySelector(`.node[data-id="${selected}"]`), box = $("treeBox");
  if (g) box.scrollLeft += g.getBoundingClientRect().left - box.getBoundingClientRect().left - box.clientWidth/2 + 66;
}

function select(id) { selected = id; const x = $("treeBox").scrollLeft; render(); $("treeBox").scrollLeft = x; }

function render() {
  const s = snaps[at];
  $("message").textContent = s.message;
  $("counter").textContent = `Step ${at+1} of ${snaps.length}`;
  $("back").disabled = $("reset").disabled = at === 0;
  $("step").disabled = $("end").disabled = $("play").disabled = at === snaps.length-1;

  const inc = s.incumbent;
  $("sIncumbent").textContent = inc ? fmt(inc.z) : "none yet";
  $("sSolution").textContent = inc ? `(${inc.x.join(", ")})` : "—";
  // Upper bound = best LP value among unfinished work (including a node mid-branching).
  const pending = s.nodes.filter(n => n.status === "open" || (n.status === "branched" && n.children.length < 2));
  const candidates = pending.map(n => n.lp.z).concat(inc ? [inc.z] : []);
  $("sBound").textContent = candidates.length ? fmt(Math.max(...candidates)) : "—";
  $("sExplored").textContent = s.nodes.length;
  $("sOpen").textContent = s.open.length;

  $("final").hidden = !s.done;
  if (s.done) {
    const count = st => s.nodes.filter(n => n.status === st).length;
    $("final").innerHTML = `<h2>5. Final results</h2>
      <p class="math"><b>Optimal integer solution:</b> x₁ = ${inc.x[0]}, x₂ = ${inc.x[1]}<br>
      <b>Optimal objective value:</b> z* = ${fmt(inc.z)}<br>
      <b>Explored nodes:</b> ${s.nodes.length} (LP solved at each, including the root)</p>
      <p>${count("branched")} branched, ${count("integer")} integer, ${count("pruned")} pruned by bound, ${count("infeasible")} infeasible.
      Integrality gap: ${fmt(s.nodes[0].lp.z)} − ${fmt(inc.z)} = ${fmt(s.nodes[0].lp.z - inc.z)}.</p>`;
  }

  drawTree(s);
  drawInspector(s);
  drawTable(s);
  $("log").innerHTML = snaps.slice(0, at+1).map(x => `<li>${x.message}</li>`).join("");
  $("log").scrollTop = $("log").scrollHeight;
}

function drawTree(s) {
  const W = 132, H = 74, GAPX = 18, GAPY = 56, pos = {};
  let leaf = 0, maxDepth = 0;
  // Leaves take consecutive slots; each parent sits midway between its children.
  (function place(id) {
    const n = s.nodes[id];
    const kids = [...n.children].sort((a,b) => s.nodes[a].branch.includes("≥") - s.nodes[b].branch.includes("≥"));
    kids.forEach(place);
    const x = kids.length ? kids.reduce((t,k) => t + pos[k].x, 0)/kids.length : leaf++*(W+GAPX) + W/2 + 10;
    pos[id] = {x, y:n.depth*(H+GAPY) + 10};
    maxDepth = Math.max(maxDepth, n.depth);
  })(0);

  const width = Math.max(1, leaf)*(W+GAPX) + 4, height = (maxDepth+1)*(H+GAPY) - GAPY + 20;
  let edges = "", boxes = "";
  for (const n of s.nodes) {
    const p = pos[n.id], st = STYLE[n.status];
    if (n.parent !== null) {
      const q = pos[n.parent];
      edges += `<line class="edge" x1="${q.x}" y1="${q.y+H}" x2="${p.x}" y2="${p.y}"/>
        <text class="edge-label" x="${(q.x+p.x)/2}" y="${(q.y+H+p.y)/2+4}">${n.branch}</text>`;
    }
    const lines = n.lp
      ? [`x = (${short(n.lp.x[0])}, ${short(n.lp.x[1])})`, `z = ${short(n.lp.z)}`]
      : ["no solution", ""];
    const tag = {open:"open", branched:"branched", integer:"INTEGER", pruned:"✕ bound", infeasible:"✕ infeasible"}[n.status];
    boxes += `<g class="node ${n.id === selected ? "selected" : ""}" data-id="${n.id}" tabindex="0">
      <rect x="${p.x-W/2}" y="${p.y}" width="${W}" height="${H}" rx="8" fill="${st.fill}" stroke="${st.stroke}"/>
      <text x="${p.x}" y="${p.y+17}" style="font-weight:700">Node ${n.id} · ${tag}</text>
      <text x="${p.x}" y="${p.y+38}">${lines[0]}</text>
      <text x="${p.x}" y="${p.y+57}">${lines[1]}</text></g>`;
  }
  const svg = $("tree");
  svg.setAttribute("width", width);
  svg.setAttribute("height", height);
  svg.innerHTML = edges + boxes;
  svg.querySelectorAll(".node").forEach(g => {
    g.onclick = () => select(+g.dataset.id);
    g.onkeydown = e => { if (e.key === "Enter") select(+g.dataset.id); };
  });
}

function short(v) { return isInt(v) ? String(Math.round(v)) : v.toFixed(3); }
function boundsText(n) {
  return [0,1].map(j => {
    const name = j ? "x₂" : "x₁";
    return n.ub[j] === Infinity ? `${name} ≥ ${n.lb[j]}`
      : n.lb[j] > n.ub[j] ? `${name}: empty` : `${n.lb[j]} ≤ ${name} ≤ ${n.ub[j]}`;
  }).join(", ");
}

function drawInspector(s) {
  const n = s.nodes[selected];
  const path = [];
  for (let m = n; m.parent !== null; m = s.nodes[m.parent]) path.unshift(m.branch);
  const rows = [
    ["Node", `${n.id} (depth ${n.depth})`],
    ["Parent", n.parent === null ? "none (root)" : n.parent],
    ["Branching path", path.join(" → ") || "none"],
    ["Variable bounds", boundsText(n)],
    ["LP solution", n.lp ? `x₁ = ${fmt(n.lp.x[0])}, x₂ = ${fmt(n.lp.x[1])}` : "infeasible"],
    ["LP bound z", n.lp ? fmt(n.lp.z) : "—"],
    ["Constraint usage", n.lp ? A.map(c => `${fmt(c.a[0]*n.lp.x[0] + c.a[1]*n.lp.x[1])} / ${c.b}`).join(" and ") : "—"],
    ["Status", STYLE[n.status].label],
    ["Explanation", n.reason]
  ];
  $("inspector").innerHTML = `<table>${rows.map(r => `<tr><th>${r[0]}</th><td>${r[1]}</td></tr>`).join("")}</table>`;
  $("plot").innerHTML = plotSVG(n);
}

function plotSVG(n) {
  const X = x => 34 + x*55, Y = y => 372 - y*55; // axes span 0..6.5
  const polygon = pts => {
    if (pts.length < 2) return pts;
    const cx = pts.reduce((t,p) => t+p[0], 0)/pts.length, cy = pts.reduce((t,p) => t+p[1], 0)/pts.length;
    return [...pts].sort((a,b) => Math.atan2(a[1]-cy, a[0]-cx) - Math.atan2(b[1]-cy, b[0]-cx));
  };
  const points = pts => polygon(pts).map(p => `${X(p[0])},${Y(p[1])}`).join(" ");
  const root = vertices([0,0], [Infinity,Infinity]);
  const region = n.lp ? vertices(n.lb, n.ub) : [];
  let out = `<svg class="plot" viewBox="0 0 410 400" role="img" aria-label="Feasible region">`;
  for (let i = 0; i <= 6; i++) {
    out += `<line x1="${X(i)}" y1="${Y(0)}" x2="${X(i)}" y2="${Y(6.4)}" stroke="#eceff3"/>
      <line x1="${X(0)}" y1="${Y(i)}" x2="${X(6.4)}" y2="${Y(i)}" stroke="#eceff3"/>
      <text x="${X(i)-3}" y="${Y(0)+15}">${i}</text><text x="${X(0)-14}" y="${Y(i)+4}">${i}</text>`;
  }
  out += `<polygon points="${points(root)}" fill="none" stroke="#8b95a5" stroke-dasharray="5 4"/>`;
  if (region.length) out += `<polygon points="${points(region)}" fill="#2455c333" stroke="#2455c3" stroke-width="2"/>`;
  for (let a = 0; a <= 6; a++) for (let b = 0; b <= 6; b++)
    if (A.every(c => c.a[0]*a + c.a[1]*b <= c.b)) out += `<circle cx="${X(a)}" cy="${Y(b)}" r="3" fill="#445"/>`;
  if (n.lp) out += `<circle cx="${X(n.lp.x[0])}" cy="${Y(n.lp.x[1])}" r="7" fill="#e8590c" stroke="#fff" stroke-width="2"/>`;
  out += `<text x="${X(6.4)-6}" y="${Y(0)+27}">x₁</text><text x="6" y="${Y(6.4)}">x₂</text></svg>`;
  return out + `<div class="legend">Dashed: original LP region · Blue: this node's region · Dots: integer feasible points · Orange: LP optimum${n.lp ? "" : " (none: infeasible)"}</div>`;
}

function drawTable(s) {
  $("nodeTable").innerHTML = "<tr><th>Node</th><th>Branch</th><th>x₁</th><th>x₂</th><th>z</th><th>Status</th></tr>" +
    s.nodes.map(n => `<tr data-id="${n.id}" class="${n.id === selected ? "selected" : ""}">
      <td>${n.id}</td><td>${n.branch || "root"}</td>
      <td>${n.lp ? short(n.lp.x[0]) : "—"}</td><td>${n.lp ? short(n.lp.x[1]) : "—"}</td>
      <td>${n.lp ? short(n.lp.z) : "—"}</td><td>${STYLE[n.status].label}</td></tr>`).join("");
  $("nodeTable").querySelectorAll("tr[data-id]").forEach(tr => tr.onclick = () => select(+tr.dataset.id));
}

const root = solveLP([0,0], [Infinity,Infinity]);
$("relaxation").innerHTML = `x₁ = ${fmt(root.x[0])}, &nbsp; x₂ = ${fmt(root.x[1])}<br>z<sub>LP</sub> = ${fmt(root.z)}<br>
  <small>${root.x.every(isInt) ? "Already integer." : "Fractional, so branching is required. z_LP is an upper bound on the integer optimum."}</small>`;
$("legend").innerHTML = Object.values(STYLE).map(v => `<span><i style="background:${v.fill};border-color:${v.stroke}"></i>${v.label}</span>`).join("");
$("reset").onclick = () => { stopPlay(); go(0); };
$("back").onclick = () => { stopPlay(); go(at-1); };
$("step").onclick = () => { stopPlay(); go(at+1); };
$("end").onclick = () => { stopPlay(); go(snaps.length-1); };
$("play").onclick = () => {
  if (timer) return stopPlay();
  $("play").textContent = "Pause";
  timer = setInterval(() => { go(at+1); if (at === snaps.length-1) stopPlay(); }, 1100);
};
["selection","branching","rounding"].forEach(id => $(id).onchange = restart);
restart();
