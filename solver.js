// ---------- Problem data ----------
const C = [8, 11];
const A = [{a:[5,7], b:40}, {a:[4,2], b:24}];
const EPS = 1e-7;

const isInt = v => Math.abs(v - Math.round(v)) < EPS;
const fmt = v => isInt(v) ? String(Math.round(v)) : v.toFixed(4);

// ---------- LP solver (two variables) ----------
// A bounded, non-empty 2-D LP attains its optimum at a vertex. Intersect every
// pair of boundary lines, keep the feasible points, and take the best one.
function halfPlanes(lb, ub) {
  const h = A.map(c => ({a:c.a, b:c.b}));
  for (let j = 0; j < 2; j++) {
    const unit = j === 0 ? [1,0] : [0,1];
    h.push({a:unit.map(v => -v), b:-lb[j]});          // x_j >= lb
    if (ub[j] !== Infinity) h.push({a:unit, b:ub[j]}); // x_j <= ub
  }
  return h;
}

function vertices(lb, ub) {
  const h = halfPlanes(lb, ub), pts = [];
  for (let i = 0; i < h.length; i++) {
    for (let k = i + 1; k < h.length; k++) {
      const [a1,a2] = h[i].a, [a3,a4] = h[k].a;
      const det = a1*a4 - a2*a3;
      if (Math.abs(det) < EPS) continue;
      const p = [(h[i].b*a4 - a2*h[k].b)/det, (a1*h[k].b - h[i].b*a3)/det];
      const feasible = h.every(c => c.a[0]*p[0] + c.a[1]*p[1] <= c.b + EPS);
      if (feasible && !pts.some(q => Math.hypot(p[0]-q[0], p[1]-q[1]) < 1e-6)) pts.push(p);
    }
  }
  return pts;
}

function solveLP(lb, ub) {
  if (lb[0] > ub[0] || lb[1] > ub[1]) return null;
  let best = null;
  for (const p of vertices(lb, ub)) {
    const z = C[0]*p[0] + C[1]*p[1];
    if (!best || z > best.z + EPS) best = {x:p.map(v => isInt(v) ? Math.round(v) : v), z};
  }
  return best; // null means infeasible
}

// ---------- Branch-and-Bound ----------
// Returns a list of snapshots, one per step, so the UI can move both ways.
function branchAndBound(opts) {
  const nodes = [], snapshots = [];
  let open = [], incumbent = null;
  const bound = z => opts.rounding ? Math.floor(z + EPS) : z;
  const cannotImprove = n => incumbent && bound(n.lp.z) <= incumbent.z + EPS;

  function record(message, focus, done = false) {
    snapshots.push({
      message, focus, done,
      nodes: nodes.map(n => ({...n, children:[...n.children]})),
      open: [...open],
      incumbent: incumbent && {...incumbent}
    });
  }

  // Solve a node's LP and decide: infeasible, integer, pruned, or open.
  function evaluate(parent, lb, ub, branch) {
    const n = {id:nodes.length, parent:parent ? parent.id : null, depth:parent ? parent.depth+1 : 0,
               lb, ub, branch, lp:solveLP(lb, ub), children:[], status:"open", reason:""};
    nodes.push(n);
    if (parent) parent.children.push(n.id);
    let msg = `Solved node ${n.id}` + (branch ? ` (${branch})` : " (LP relaxation)") + ": ";

    if (!n.lp) {
      n.status = "infeasible";
      n.reason = "Pruned by infeasibility: no point satisfies all constraints.";
      msg += n.reason;
    } else {
      msg += `x = (${fmt(n.lp.x[0])}, ${fmt(n.lp.x[1])}), z = ${fmt(n.lp.z)}. `;
      if (cannotImprove(n)) {
        n.status = "pruned";
        n.reason = `Pruned by bound: ${fmt(bound(n.lp.z))} ≤ incumbent ${fmt(incumbent.z)}.`;
        msg += n.reason;
      } else if (n.lp.x.every(isInt)) {
        n.status = "integer";
        n.reason = "Integer solution: new incumbent. No further branching needed.";
        incumbent = {z:n.lp.z, x:[...n.lp.x], node:n.id};
        msg += n.reason;
        // The better incumbent may now eliminate waiting nodes.
        const cut = open.filter(id => cannotImprove(nodes[id]));
        for (const id of cut) {
          nodes[id].status = "pruned";
          nodes[id].reason = `Pruned by bound: ${fmt(bound(nodes[id].lp.z))} ≤ incumbent ${fmt(incumbent.z)}.`;
        }
        open = open.filter(id => !cut.includes(id));
        if (cut.length) msg += ` This also prunes node(s) ${cut.join(", ")}.`;
      } else {
        open.push(n.id);
        n.reason = "Fractional solution: waiting to be branched.";
        msg += n.reason;
      }
    }
        const whyNode = {best:"it has the highest LP bound among the open nodes",
      dfs:"depth first takes the most recently added open node",
      bfs:"breadth first takes the oldest open node"}[opts.selection];
    const whyVar = {most:"its fractional part is closest to 0.5 among the fractional variables",
      x1:"the rule picks x₁ if it is fractional, otherwise x₂",
      x2:"the rule picks x₂ if it is fractional, otherwise x₁"}[opts.branching];
    n.reason += ` Node chosen because ${whyNode}. ${name} chosen because ${whyVar}.`;
    record(`Selected node ${n.id}. ${n.reason}`, n.id);
  }

  function pickNext() {
    if (opts.selection === "bfs") return open.shift();
    if (opts.selection === "dfs") return open.pop();
    let k = 0;
    for (let i = 1; i < open.length; i++) if (nodes[open[i]].lp.z > nodes[open[k]].lp.z + EPS) k = i;
    return open.splice(k, 1)[0];
  }

  function pickVariable(x) {
    const fractional = [0,1].filter(j => !isInt(x[j]));
    if (opts.branching === "x1") return fractional[0];
    if (opts.branching === "x2") return fractional[fractional.length-1];
    const score = j => Math.abs(x[j] - Math.floor(x[j]) - 0.5); // smaller = more fractional
    return fractional.sort((a,b) => score(a) - score(b))[0];
  }

  evaluate(null, [0,0], [Infinity,Infinity], "");

  while (open.length) {
    const n = nodes[pickNext()];
    const j = pickVariable(n.lp.x), v = n.lp.x[j];
    const name = j === 0 ? "x₁" : "x₂";
    const down = Math.floor(v), up = Math.ceil(v);
    n.status = "branched";
    n.reason = `Branched on ${name} = ${fmt(v)}: ${name} ≤ ${down} or ${name} ≥ ${up}.`;
    record(`Selected node ${n.id}. ${n.reason}`, n.id);

    const childDown = () => { const ub = [...n.ub]; ub[j] = Math.min(ub[j], down);
      evaluate(n, [...n.lb], ub, `${name} ≤ ${down}`); };
    const childUp = () => { const lb = [...n.lb]; lb[j] = Math.max(lb[j], up);
      evaluate(n, lb, [...n.ub], `${name} ≥ ${up}`); };
    // Depth first pops the last node added, so add "up" first to explore "down" first.
    if (opts.selection === "dfs") { childUp(); childDown(); } else { childDown(); childUp(); }
  }

  record(incumbent
    ? `Finished: no open nodes remain. Optimal solution x = (${incumbent.x.join(", ")}), z = ${fmt(incumbent.z)}.`
    : "Finished: the integer program is infeasible.", incumbent ? incumbent.node : 0, true);
  return snapshots;
}
