# Optimization-Branch-and-bound
Program that uses branch and bound method to solve problems and find the most optimal solution. 
# Interactive Branch-and-Bound Solver

Maximize z = 8x1 + 11x2, subject to 5x1 + 7x2 <= 40, 4x1 + 2x2 <= 24, x1, x2 >= 0 and integer.

Built with HTML, CSS and JavaScript, with no external libraries. Files: `index.html` (page), `styles.css` (design), `solver.js` (LP and Branch-and-Bound), `ui.js` (tree, plot and controls).

## Features
- Problem formulation and LP relaxation
- Step forward, step back, auto play and run to end
- Dynamically generated search tree
- Node inspector with a plot of each node's feasible region
- Choice of node selection rule and branching variable

## Method
- **LP solver:** with two variables, the optimum lies at a vertex, so the solver checks all feasible intersections of constraint lines.
- **Branching:** for a fractional x_j = v, create x_j <= floor(v) and x_j >= ceil(v).
- **Pruning:** by infeasibility, by bound, or because the solution is integer.
