/*  stl3d.js — turn a QR / barcode bit-matrix into a 3D-printable STL.
 *  Pure geometry (no DOM): works in the browser and in Node (for tests).
 *  Units: millimetres. X right, Y up, Z up (print direction). Model sits on z = 0.
 *
 *  Parts (separate watertight shells, so multi-colour printers can assign filaments):
 *    base   – slab with rounded/rect outline, keychain hole, magnet + NFC pockets (cut from the bottom)
 *    border – raised frame around the edge
 *    code   – raised modules / bars (greedy-merged into big rectangles = tiny files)
 *    title  – raised text (from a bitmap supplied by the page)
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory(require('earcut'));
    else root.STL3D = factory(root.earcut);
})(typeof self !== 'undefined' ? self : this, function (earcut) {
    'use strict';
    if (earcut && earcut.default) earcut = earcut.default;

    /* ---------- 2D helpers ---------- */
    function area2(r) { var a = 0, n = r.length; for (var i = 0; i < n; i++) { var p = r[i], q = r[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a; }
    function ccw(r) { return area2(r) >= 0 ? r : r.slice().reverse(); }
    function cw(r) { return area2(r) <= 0 ? r : r.slice().reverse(); }

    function roundedRect(x0, y0, x1, y1, r, seg) {
        r = Math.max(0, Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2));
        if (r < 1e-6) return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
        seg = seg || 12;
        var cs = [[x1 - r, y0 + r, -Math.PI / 2], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, Math.PI / 2], [x0 + r, y0 + r, Math.PI]], out = [];
        cs.forEach(function (c) { for (var k = 0; k <= seg; k++) { var a = c[2] + (Math.PI / 2) * k / seg; out.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]); } });
        return out;
    }
    function circle(cx, cy, r, n) {
        n = n || 40; var o = [];
        for (var i = 0; i < n; i++) { var a = 2 * Math.PI * i / n; o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
        return o;
    }

    /* ---------- triangle sinks (flat arrays of 9 numbers / triangle) ---------- */
    function tri(o, ax, ay, az, bx, by, bz, cx, cy, cz) { o.push(ax, ay, az, bx, by, bz, cx, cy, cz); }

    function box(o, x0, y0, z0, x1, y1, z1) {
        tri(o, x0, y0, z0, x0, y1, z0, x1, y1, z0); tri(o, x0, y0, z0, x1, y1, z0, x1, y0, z0);      /* bottom  -z */
        tri(o, x0, y0, z1, x1, y0, z1, x1, y1, z1); tri(o, x0, y0, z1, x1, y1, z1, x0, y1, z1);      /* top     +z */
        tri(o, x0, y0, z0, x1, y0, z0, x1, y0, z1); tri(o, x0, y0, z0, x1, y0, z1, x0, y0, z1);      /* front   -y */
        tri(o, x1, y0, z0, x1, y1, z0, x1, y1, z1); tri(o, x1, y0, z0, x1, y1, z1, x1, y0, z1);      /* right   +x */
        tri(o, x1, y1, z0, x0, y1, z0, x0, y1, z1); tri(o, x1, y1, z0, x0, y1, z1, x1, y1, z1);      /* back    +y */
        tri(o, x0, y1, z0, x0, y0, z0, x0, y0, z1); tri(o, x0, y1, z0, x0, y0, z1, x0, y1, z1);      /* left    -x */
    }

    /* triangulated cap of (outer minus holes) at height z, facing up or down */
    function cap(o, outer, holes, z, up) {
        var flat = [], hi = [], i;
        outer.forEach(function (p) { flat.push(p[0], p[1]); });
        holes.forEach(function (h) { hi.push(flat.length / 2); h.forEach(function (p) { flat.push(p[0], p[1]); }); });
        var idx = earcut(flat, hi.length ? hi : null, 2);
        for (i = 0; i < idx.length; i += 3) {
            var a = idx[i] * 2, b = idx[i + 1] * 2, c = idx[i + 2] * 2;
            var ar = (flat[b] - flat[a]) * (flat[c + 1] - flat[a + 1]) - (flat[c] - flat[a]) * (flat[b + 1] - flat[a + 1]);
            if ((ar > 0) !== up) { var t = b; b = c; c = t; }
            tri(o, flat[a], flat[a + 1], z, flat[b], flat[b + 1], z, flat[c], flat[c + 1], z);
        }
    }
    function walls(o, ring, z0, z1) {
        var n = ring.length;
        for (var i = 0; i < n; i++) {
            var p = ring[i], q = ring[(i + 1) % n];
            tri(o, p[0], p[1], z0, q[0], q[1], z0, q[0], q[1], z1);
            tri(o, p[0], p[1], z0, q[0], q[1], z1, p[0], p[1], z1);
        }
    }
    /* outer must be CCW, holes CW */
    function extrude(o, outer, holes, z0, z1) {
        cap(o, outer, holes, z0, false); cap(o, outer, holes, z1, true);
        walls(o, outer, z0, z1); holes.forEach(function (h) { walls(o, h, z0, z1); });
    }

    /* greedy merge of a 0/1 grid into rectangles [x, y, w, h] (grid coordinates) */
    function mergeRects(get, nx, ny) {
        var used = new Uint8Array(nx * ny), out = [], x, y, w, h, k, ok;
        for (y = 0; y < ny; y++) {
            for (x = 0; x < nx; x++) {
                if (used[y * nx + x] || !get(x, y)) continue;
                w = 1; while (x + w < nx && !used[y * nx + x + w] && get(x + w, y)) w++;
                h = 1;
                for (;;) {
                    if (y + h >= ny) break;
                    ok = true;
                    for (k = 0; k < w; k++) if (used[(y + h) * nx + x + k] || !get(x + k, y + h)) { ok = false; break; }
                    if (!ok) break; h++;
                }
                for (var yy = 0; yy < h; yy++) for (k = 0; k < w; k++) used[(y + yy) * nx + x + k] = 1;
                out.push([x, y, w, h]);
            }
        }
        return out;
    }

    /* Union of grid cells as clean prisms: traces the outline loops of the dark cells (cells that only touch at a
       corner stay separate pieces), assigns holes to their outer loop and extrudes each outer with earcut caps.
       Result: no overlapping boxes, no internal faces — every edge is shared by exactly two triangles.
       get(i, rowFromTop) → 0/1;  X(i) → mm of vertical grid line i;  Yb(b) → mm of horizontal line b counted from the top */
    function gridUnion(out, get, nx, ny, X, Yb, z0, z1) {
        var W1 = nx + 1, edges = new Map(), all = [], i, j;
        var dark = function (ci, cj) { return ci >= 0 && ci < nx && cj >= 0 && cj < ny && get(ci, ny - 1 - cj) ? 1 : 0; };   /* cj counts upward */
        var add = function (a, b, c, d) { var e = { f: b * W1 + a, t: d * W1 + c, u: false }; var l = edges.get(e.f); if (l) l.push(e); else edges.set(e.f, [e]); all.push(e); };
        for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) {
            if (!dark(i, j)) continue;
            if (!dark(i, j - 1)) add(i, j, i + 1, j);
            if (!dark(i + 1, j)) add(i + 1, j, i + 1, j + 1);
            if (!dark(i, j + 1)) add(i + 1, j + 1, i, j + 1);
            if (!dark(i - 1, j)) add(i, j + 1, i, j);
        }
        var loops = [];
        all.forEach(function (e0) {
            if (e0.u) return;
            var lp = [], e = e0, guard = all.length + 5;
            do {
                e.u = true; lp.push(e.f);
                var cand = (edges.get(e.t) || []).filter(function (c) { return !c.u || c === e0; });
                if (!cand.length) break;
                var nxt = cand[0];
                if (cand.length > 1) {                                     /* pinch point: keep turning left so corner-touching cells stay separate */
                    var dx = (e.t % W1) - (e.f % W1), dy = Math.floor(e.t / W1) - Math.floor(e.f / W1), best = -9;
                    cand.forEach(function (c) { var ex = (c.t % W1) - (c.f % W1), ey = Math.floor(c.t / W1) - Math.floor(c.f / W1), cr = dx * ey - dy * ex; if (cr > best) { best = cr; nxt = c; } });
                }
                e = nxt;
            } while (e !== e0 && --guard > 0);
            loops.push(lp);
        });
        var cnt = {}; loops.forEach(function (lp) { lp.forEach(function (id) { cnt[id] = (cnt[id] || 0) + 1; }); });   /* vertices used by 2 loops = corner-touch points */
        var outers = [], holes = [];
        loops.forEach(function (lp) {
            var pts = lp.map(function (id) { return [id % W1, Math.floor(id / W1)]; }), q = [], n = pts.length;
            for (var k = 0; k < n; k++) {                               /* drop collinear vertices */
                var a = pts[(k + n - 1) % n], b = pts[k], c = pts[(k + 1) % n];
                if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) !== 0) q.push(b);
            }
            if (q.length < 3) return;
            /* ±0.00002 mm deterministic offset per grid vertex: breaks exact collinearity so the triangulator never makes an edge run
               through another vertex (which would leave T-junctions); same offset for every loop touching that vertex */
            var mm = q.map(function (v, k) {
                var u = v[0] * 12.9898 + v[1] * 78.233, ox = 2e-5 * Math.sin(u), oy = 2e-5 * Math.cos(u * 1.7);
                if (cnt[v[1] * W1 + v[0]] > 1) {                        /* corner-touch: pull each piece 1.5 µm into its own cell so the two never share an edge */
                    var a = q[(k + q.length - 1) % q.length], c = q[(k + 1) % q.length], sg = Math.sign;
                    var ix = -sg(v[1] - a[1]), iy = sg(v[0] - a[0]), jx = -sg(c[1] - v[1]), jy = sg(c[0] - v[0]), sx = ix + jx, sy = iy + jy, ln = Math.hypot(sx, sy);
                    if (ln > 0) { ox += 1.5e-3 * sx / ln; oy += 1.5e-3 * sy / ln; }
                }
                return [X(v[0]) + ox, Yb(ny - v[1]) + oy];
            }), ar = area2(mm);
            if (ar > 0) outers.push({ pts: mm, area: ar, holes: [] }); else if (ar < 0) holes.push({ pts: mm });
        });
        var inside = function (pt, poly) {
            var c = false, n = poly.length;
            for (var a = 0, b = n - 1; a < n; b = a++) {
                var pa = poly[a], pb = poly[b];
                if ((pa[1] > pt[1]) !== (pb[1] > pt[1]) && pt[0] < (pb[0] - pa[0]) * (pt[1] - pa[1]) / (pb[1] - pa[1]) + pa[0]) c = !c;
            }
            return c;
        };
        holes.forEach(function (h) {
            var m0 = [(h.pts[0][0] + h.pts[1][0]) / 2, (h.pts[0][1] + h.pts[1][1]) / 2], best = null;
            outers.forEach(function (o) { if ((!best || o.area < best.area) && inside(m0, o.pts)) best = o; });
            if (best) best.holes.push(h.pts);
        });
        outers.forEach(function (o) { extrude(out, o.pts, o.holes, z0, z1); });
    }

    /* ---------- main builder ---------- */
    /* o = {
         rows: ['0101…', …] | [[0,1,…], …]   bit matrix (1 = dark), row 0 = top
         kind: 'qr' | 'bar'                  QR keeps square modules; bar stretches one row to barH
         width, thickness, shape:'rounded'|'rect', radius,
         border:bool, borderW, borderH, relief, margin, invert:bool, barH,
         title: {w,h,data(Uint8Array 0/1), res(mm per px), band(mm)} | null,
         keychain:{on,hole}, magnets:{count,d,depth}, nfc:{on,d,depth}, nozzle
       } */
    function build(o) {
        var rowsIn = o.rows, ny = rowsIn.length, nx = rowsIn[0].length, warnings = [];
        var bitAt = function (x, y) { var v = rowsIn[y][x]; return (v === 1 || v === '1' || v === true) ? 1 : 0; };
        var W = +o.width, T = +o.thickness, relief = +o.relief, mg = +o.margin;
        var bw = o.border ? +o.borderW : 0, bh = o.border ? +o.borderH : 0;
        var inner = W - 2 * (bw + mg);
        if (!(inner > 1)) throw new Error('Width is too small for the border + margin');
        var m = inner / nx;
        var codeH = o.kind === 'bar' ? +o.barH : m * ny;
        var tb = o.title ? o.title.band : 0;
        var H = 2 * (bw + mg) + codeH + tb;
        var kcOn = !!(o.keychain && o.keychain.on), kHole = kcOn ? +o.keychain.hole : 0;
        var kt = kcOn ? kHole + 4 : 0;
        var Ht = H + kt;
        var nozzle = +o.nozzle || 0.4;

        if (m < nozzle) warnings.push('Module size ' + m.toFixed(2) + ' mm is smaller than the ' + nozzle + ' mm nozzle — widen the model or shorten the text (min width ≈ ' + Math.ceil(nx * nozzle * 1.5 + 2 * (bw + mg)) + ' mm).');
        else if (m < nozzle * 1.5) warnings.push('Module size ' + m.toFixed(2) + ' mm is tight for a ' + nozzle + ' mm nozzle — scanning may be unreliable (recommended ≥ ' + (nozzle * 1.5).toFixed(2) + ' mm).');
        if (o.kind === 'bar' && m < nozzle) warnings.push('Bars are thinner than the nozzle.');
        var dIn = bw + mg, rr0 = o.shape === 'rect' ? 0 : Math.min(+o.radius, W / 2, Ht / 2);
        if (rr0 > 0 && (rr0 - dIn) * Math.SQRT2 > rr0 + 0.01) warnings.push('Corner radius is large — the code\'s corners stick out past the rounded edge. Reduce the radius or increase border + margin.');

        /* ---- base slab ---- */
        var base = [], outer = ccw(roundedRect(0, 0, W, Ht, o.shape === 'rect' ? 0 : +o.radius));
        var pockets = [];                     /* {ring(CW), depth} cut from the bottom; depth === T → through */
        var circles = [];                     /* for overlap checks */
        var addPocket = function (cx, cy, d, depth, name) {
            var r = d / 2;
            if (cx - r < 1 || cx + r > W - 1 || cy - r < 1 || cy + r > H - 1) { warnings.push(name + ' pocket (Ø' + d + ') does not fit inside the body — reduce its size or widen the model.'); return; }
            circles.forEach(function (c) { if (Math.hypot(c[0] - cx, c[1] - cy) < c[2] + r + 0.8) warnings.push(name + ' pocket overlaps another pocket.'); });
            circles.push([cx, cy, r]);
            pockets.push({ ring: cw(circle(cx, cy, r, 48)), depth: depth, cx: cx, cy: cy });
        };
        var clampDepth = function (d, name) {
            var mx = Math.max(0.4, T - 0.6);
            if (d > mx) { warnings.push(name + ' depth reduced to ' + mx.toFixed(1) + ' mm (thickness ' + T + ' mm needs ≥ 0.6 mm of floor).'); return mx; }
            return d;
        };
        if (kcOn) {
            var hc = [W / 2, H + kt / 2]; pockets.push({ ring: cw(circle(hc[0], hc[1], kHole / 2, 40)), depth: T, cx: hc[0], cy: hc[1] });
        }
        var nfc = o.nfc && o.nfc.on ? o.nfc : null;
        if (nfc) addPocket(W / 2, H / 2, +nfc.d, clampDepth(+nfc.depth, 'NFC'), 'NFC');
        var mc = o.magnets ? (o.magnets.count | 0) : 0;
        if (mc > 0) {
            var md = +o.magnets.d, mdep = clampDepth(+o.magnets.depth, 'Magnet'), ins = md / 2 + 3, pos = [];
            if (mc === 1 && !nfc) pos = [[W / 2, H / 2]];
            else if (mc === 2 && !nfc) pos = [[ins, H / 2], [W - ins, H / 2]];
            else pos = [[ins, ins], [W - ins, ins], [W - ins, H - ins], [ins, H - ins]].slice(0, mc === 1 || mc === 2 ? 2 : 4);
            pos.forEach(function (p) { addPocket(p[0], p[1], md, mdep, 'Magnet'); });
        }

        var cuts = pockets.map(function (p) { return p.depth; }).concat([0, T]);
        var zs = cuts.filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
        cap(base, outer, pockets.map(function (p) { return p.ring; }), 0, false);                      /* underside */
        cap(base, outer, pockets.filter(function (p) { return p.depth >= T; }).map(function (p) { return p.ring; }), T, true);   /* top */
        pockets.forEach(function (p) { if (p.depth < T) cap(base, p.ring, [], p.depth, false); });      /* pocket ceilings (face down) */
        /* ceilings use the hole ring (CW) as an outer ring: cap() orients by `up`, so this is correct for any winding */
        for (var zi = 0; zi < zs.length - 1; zi++) {
            var a = zs[zi], b = zs[zi + 1];
            walls(base, outer, a, b);
            pockets.forEach(function (p) { if (p.depth >= b) walls(base, p.ring, a, b); });
        }

        /* ---- border ---- */
        var border = [];
        if (o.border && bw > 0 && bh > 0) {
            var inR = Math.max(0, (o.shape === 'rect' ? 0 : +o.radius) - bw);
            var inn = cw(roundedRect(bw, bw, W - bw, Ht - bw, inR));
            extrude(border, outer, [inn], T, T + bh);
        }

        /* ---- code (greedy-merged rects) ---- */
        var code = [], z0 = T, z1 = T + relief;
        var x0 = bw + mg, yTop = H - bw - mg;
        var inv = !!o.invert;
        var get = function (x, y) { return bitAt(x, y) ^ (inv ? 1 : 0); };
        var cellH = o.kind === 'bar' ? codeH / ny : m;
        gridUnion(code, get, nx, ny, function (i) { return x0 + i * m; }, function (b) { return yTop - b * cellH; }, z0, z1);

        /* ---- title text (bitmap → rects) ---- */
        var title = [];
        if (o.title) {
            var t = o.title, res = t.res, tw = t.w * res, th = t.h * res;
            var tx0 = (W - tw) / 2, ty0 = bw + mg + (tb - th) / 2;
            gridUnion(title, function (x, y) { return t.data[y * t.w + x]; }, t.w, t.h, function (i) { return tx0 + i * res; }, function (b) { return ty0 + th - b * res; }, z0, z1);
        }

        var parts = { base: base, border: border, code: code, title: title };
        var tris = 0; for (var k in parts) tris += parts[k].length / 9;
        return { parts: parts, info: { width: W, depth: Ht, height: T + Math.max(relief, bh), module: m, nx: nx, ny: ny, bodyH: H, tabH: kt, tris: tris, warnings: warnings } };
    }

    /* ---------- verification ---------- */
    /* watertight = closed surface: every directed edge is matched by an opposite edge (no open boundary) */
    function check(f) {
        var n = f.length / 9, E = new Map(), q = function (v) { return Math.round(v * 2000); }, i, bad = 0, vol = 0;
        var key = function (x, y, z) { return q(x) + ',' + q(y) + ',' + q(z); };
        for (i = 0; i < n; i++) {
            var o = i * 9, k = [key(f[o], f[o + 1], f[o + 2]), key(f[o + 3], f[o + 4], f[o + 5]), key(f[o + 6], f[o + 7], f[o + 8])];
            for (var e = 0; e < 3; e++) { var s = k[e] + '>' + k[(e + 1) % 3]; E.set(s, (E.get(s) || 0) + 1); }
            vol += (f[o] * (f[o + 4] * f[o + 8] - f[o + 5] * f[o + 7]) - f[o + 1] * (f[o + 3] * f[o + 8] - f[o + 5] * f[o + 6]) + f[o + 2] * (f[o + 3] * f[o + 7] - f[o + 4] * f[o + 6])) / 6;
        }
        var touch = 0;
        E.forEach(function (c, s) {
            var p = s.split('>'), r = E.get(p[1] + '>' + p[0]) || 0;
            if (c !== r) bad++;            /* open boundary: an edge with no matching opposite edge */
            else if (c > 1) touch++;       /* neighbouring blocks sharing an edge — slicers merge these */
        });
        return { triangles: n, openEdges: bad, touchingEdges: touch, watertight: bad === 0 && touch === 0 && n > 0, volume: vol };
    }

    /* ---------- STL writers ---------- */
    function normal(f, o) {
        var ux = f[o + 3] - f[o], uy = f[o + 4] - f[o + 1], uz = f[o + 5] - f[o + 2], vx = f[o + 6] - f[o], vy = f[o + 7] - f[o + 1], vz = f[o + 8] - f[o + 2];
        var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
        return [nx / l, ny / l, nz / l];
    }
    function toBinary(f, name) {
        var n = f.length / 9, buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf), i, j;
        var h = (name || 'stl3d'); for (i = 0; i < 80 && i < h.length; i++) dv.setUint8(i, h.charCodeAt(i) & 127);
        dv.setUint32(80, n, true);
        for (i = 0; i < n; i++) {
            var o = i * 9, p = 84 + i * 50, nn = normal(f, o);
            dv.setFloat32(p, nn[0], true); dv.setFloat32(p + 4, nn[1], true); dv.setFloat32(p + 8, nn[2], true);
            for (j = 0; j < 9; j++) dv.setFloat32(p + 12 + j * 4, f[o + j], true);
        }
        return new Uint8Array(buf);
    }
    function toAscii(f, name) {
        var n = f.length / 9, s = ['solid ' + (name || 'stl3d')], i;
        for (i = 0; i < n; i++) {
            var o = i * 9, nn = normal(f, o);
            s.push('facet normal ' + nn[0].toExponential(6) + ' ' + nn[1].toExponential(6) + ' ' + nn[2].toExponential(6), ' outer loop');
            for (var v = 0; v < 3; v++) s.push('  vertex ' + f[o + v * 3].toFixed(5) + ' ' + f[o + v * 3 + 1].toFixed(5) + ' ' + f[o + v * 3 + 2].toFixed(5));
            s.push(' endloop', 'endfacet');
        }
        s.push('endsolid ' + (name || 'stl3d'));
        return new TextEncoder().encode(s.join('\n'));
    }
    function merge(parts, names) {
        var out = [];
        (names || Object.keys(parts)).forEach(function (k) { var a = parts[k]; for (var i = 0; i < a.length; i++) out.push(a[i]); });
        return out;
    }

    /* ---------- minimal ZIP (store, no compression) ---------- */
    var CRC = null;
    function crc32(b) {
        if (!CRC) { CRC = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } }
        var c2 = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c2 = CRC[(c2 ^ b[i]) & 255] ^ (c2 >>> 8); return (c2 ^ 0xFFFFFFFF) >>> 0;
    }
    /* files: [{name, data:Uint8Array}] → array of Uint8Array chunks (feed to new Blob) */
    function zip(files) {
        var enc = new TextEncoder(), out = [], cd = [], off = 0, d = new Date();
        var dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF;
        var dd = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF;
        files.forEach(function (f) {
            var nm = enc.encode(f.name), crc = crc32(f.data), h = new DataView(new ArrayBuffer(30));
            h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
            h.setUint16(10, dt, true); h.setUint16(12, dd, true); h.setUint32(14, crc, true); h.setUint32(18, f.data.length, true); h.setUint32(22, f.data.length, true);
            h.setUint16(26, nm.length, true); h.setUint16(28, 0, true);
            out.push(new Uint8Array(h.buffer), nm, f.data);
            var c = new DataView(new ArrayBuffer(46));
            c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
            c.setUint16(12, dt, true); c.setUint16(14, dd, true); c.setUint32(16, crc, true); c.setUint32(20, f.data.length, true); c.setUint32(24, f.data.length, true);
            c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
            cd.push(new Uint8Array(c.buffer), nm);
            off += 30 + nm.length + f.data.length;
        });
        var cdLen = 0; cd.forEach(function (x) { cdLen += x.length; });
        var e = new DataView(new ArrayBuffer(22));
        e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cdLen, true); e.setUint32(16, off, true);
        return out.concat(cd, [new Uint8Array(e.buffer)]);
    }

    /* ---- 3MF (multi-object, one colour per part) ---- */
    function to3MF(parts, colors, name) {
        var enc = new TextEncoder(), esc = function (t) { return String(t).replace(/[<>&"']/g, function (c) { return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]; }); };
        var keys = Object.keys(parts).filter(function (k) { return parts[k].length; });
        var mats = keys.map(function (k) { return '<base name="' + k + '" displaycolor="' + ((colors && colors[k]) || '#CCCCCC').toUpperCase() + '"/>'; }).join('');
        var objs = keys.map(function (k, idx) {
            var f = parts[k], map = new Map(), vs = [], ts = [], i, j, ids = [0, 0, 0];
            for (i = 0; i < f.length; i += 9) {
                for (j = 0; j < 3; j++) {
                    var x = f[i + j * 3], y = f[i + j * 3 + 1], z = f[i + j * 3 + 2], key = Math.round(x * 10000) + ',' + Math.round(y * 10000) + ',' + Math.round(z * 10000), id = map.get(key);
                    if (id === undefined) { id = vs.length; map.set(key, id); vs.push('<vertex x="' + x.toFixed(4) + '" y="' + y.toFixed(4) + '" z="' + z.toFixed(4) + '"/>'); }
                    ids[j] = id;
                }
                if (ids[0] !== ids[1] && ids[1] !== ids[2] && ids[0] !== ids[2]) ts.push('<triangle v1="' + ids[0] + '" v2="' + ids[1] + '" v3="' + ids[2] + '"/>');
            }
            return '<object id="' + (idx + 2) + '" name="' + esc(name + '_' + k) + '" type="model" pid="1" pindex="' + idx + '"><mesh><vertices>' + vs.join('') + '</vertices><triangles>' + ts.join('') + '</triangles></mesh></object>';
        }).join('');
        var items = keys.map(function (k, idx) { return '<item objectid="' + (idx + 2) + '"/>'; }).join('');
        var model = '<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Title">' + esc(name) + '</metadata><metadata name="Application">CODE STUDIO</metadata><resources><basematerials id="1">' + mats + '</basematerials>' + objs + '</resources><build>' + items + '</build></model>';
        return zip([
            { name: '[Content_Types].xml', data: enc.encode('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>') },
            { name: '_rels/.rels', data: enc.encode('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>') },
            { name: '3D/3dmodel.model', data: enc.encode(model) }
        ]);
    }

    return { to3MF: to3MF, build: build, check: check, toBinary: toBinary, toAscii: toAscii, merge: merge, zip: zip, crc32: crc32, mergeRects: mergeRects };
});
