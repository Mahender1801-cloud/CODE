/* ============================================================
   3D / STL tab — QR + barcodes → 3D-printable models.
   Geometry lives in stl3d.js; this file is the UI (controls, preview, export, batch).
   Loaded after the main app script, so it shares its globals (rows, getSKU, BTS, toast, progShow…).
   ============================================================ */
var S3IDS = ['s3src', 's3type', 's3txt', 's3ecc', 's3tt', 's3ttx', 's3tth', 's3shape', 's3w', 's3t', 's3r', 's3bw', 's3bh', 's3rel', 's3mg', 's3barh', 's3noz',
    's3kh', 's3mc', 's3md', 's3mdp', 's3nd', 's3ndp', 's3fmt', 's3sep', 's3cb', 's3cd', 's3cc', 's3ct', 's3bsrc', 's3list', 's3pfx', 's3start', 's3cnt', 's3pad'];
var S3CHK = ['s3bd', 's3inv', 's3kc', 's3nf', 's3vb', 's3vd', 's3vc', 's3vt'];
var S3DEF = null, S3KEY = { base: ['s3cb', 's3vb'], border: ['s3cd', 's3vd'], code: ['s3cc', 's3vc'], title: ['s3ct', 's3vt'] };
function s3Vis(k) { var e = $(S3KEY[k][1]); return !e || e.checked; }
function s3Hex(k) { return $(S3KEY[k][0]).value; }
function s3Rgb(k) { var v = parseInt(s3Hex(k).slice(1), 16); return [v >> 16 & 255, v >> 8 & 255, v & 255]; }
var S3 = { res: null, rz: 0.55, tilt: 0.95, zoom: 1, view: '3d', P: null, ready: false };
var s3T = null;

function s3n(id, d) { var v = parseFloat($(id).value); return isNaN(v) ? d : v; }

function s3Init() {
    if (S3.ready) return; S3.ready = true;
    $('s3type').innerHTML = '<option value="QR">QR Code</option>' + BTS.filter(function (b) { return b.id !== 'QR'; })
        .map(function (b) { return '<option value="' + b.id + '">' + eh(b.lb) + '</option>'; }).join('');
    S3DEF = {}; S3IDS.forEach(function (id) { S3DEF[id] = $(id).value; }); S3CHK.forEach(function (id) { S3DEF[id] = $(id).checked; });
    try {
        var p = JSON.parse(localStorage.getItem('cgv2_3d') || 'null');
        if (/^#3d=/.test(location.hash)) p = JSON.parse(decodeURIComponent(location.hash.slice(4)));
        if (p) { S3IDS.forEach(function (id) { if (p[id] != null) $(id).value = p[id]; }); S3CHK.forEach(function (id) { if (p[id] != null) $(id).checked = p[id]; }); }
    } catch (e) { }
    s3BatchUI();
    var cv = $('s3cv'), drag = null;
    cv.addEventListener('pointerdown', function (e) { drag = { x: e.clientX, y: e.clientY, rz: S3.rz, t: S3.tilt }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', function (e) {
        if (!drag || S3.view === '2d') return;
        S3.rz = drag.rz + (e.clientX - drag.x) * 0.01;
        S3.tilt = Math.max(0, Math.min(Math.PI / 2, drag.t - (e.clientY - drag.y) * 0.01));
        s3Draw();
    });
    cv.addEventListener('pointerup', function () { drag = null; });
    cv.addEventListener('wheel', function (e) { e.preventDefault(); S3.zoom = Math.max(0.3, Math.min(6, S3.zoom * (e.deltaY < 0 ? 1.1 : 0.9))); s3Draw(); }, { passive: false });
    cv.addEventListener('dblclick', function () { s3View('reset'); });
    window.addEventListener('resize', function () { if ($('pv-3d').classList.contains('on')) s3Draw(); });
}

function s3Show() {
    s3Init(); s3FillRows();
    if (!DATA.length && $('s3src').value === 'row') $('s3src').value = 'custom';
    s3Src(true); s3Upd(true);
}
function s3Src(quiet) {
    var row = $('s3src').value === 'row';
    $('s3rowfg').style.display = row ? '' : 'none'; $('s3txtfg').style.display = row ? 'none' : '';
    if (quiet !== true) s3Upd();
}
function s3FillRows() {
    var sel = $('s3row'), RW = rows(), keep = sel.value, out = [], n = Math.min(RW.length, 1500);
    for (var i = 0; i < n; i++) out.push('<option value="' + i + '">' + eh(getSKU(RW[i])) + '</option>');
    if (RW.length > n) out.push('<option disabled>… ' + fmtNum(RW.length - n) + ' more — select rows in DATA VIEW (batch covers all)</option>');
    sel.innerHTML = out.join(''); if (keep && +keep < n) sel.value = keep;
}
function s3View(v) {
    if (v === 'reset') { S3.rz = S3.view === '2d' ? 0 : 0.55; S3.tilt = S3.view === '2d' ? 0 : 0.95; S3.zoom = 1; }
    else { S3.view = v; S3.tilt = v === '2d' ? 0 : 0.95; S3.rz = v === '2d' ? 0 : 0.55; S3.zoom = 1; }
    $('s3b3').classList.toggle('acc', S3.view === '3d'); $('s3b2').classList.toggle('acc', S3.view === '2d');
    s3Draw();
}

/* ---- QR / barcode → bit matrix ---- */
function s3Matrix(text, type, ecc) {
    if (type === 'QR') {
        var tmp = document.createElement('div');
        var q = new QRCode(tmp, { text: String(text), width: 1, height: 1, correctLevel: QRCode.CorrectLevel[ecc] || QRCode.CorrectLevel.M });
        var mdl = q._oQRCode, n = mdl.getModuleCount(), out = [];
        for (var r = 0; r < n; r++) { var rr = new Array(n); for (var c = 0; c < n; c++) rr[c] = mdl.isDark(r, c) ? 1 : 0; out.push(rr); }
        return { rows: out, kind: 'qr' };
    }
    var enc = {}, bad = false;
    JsBarcode(enc, String(text), { format: type, margin: 0, valid: function (v) { if (!v) bad = true; } });
    if (bad || !enc.encodings) throw new Error('"' + text + '" is not valid for ' + type);
    var bits = enc.encodings.map(function (e) { return e.data; }).join('');
    return { rows: [bits.split('').map(Number)], kind: 'bar' };
}

/* title text → 1-bit raster (0.15 mm / pixel); stl3d turns it into raised blocks */
function s3TextBitmap(text, hMM, maxWmm) {
    var res = 0.15, px = Math.max(8, Math.round(hMM / res / 0.74)), c = document.createElement('canvas'), x = c.getContext('2d');
    var font = function (p) { return '700 ' + p + 'px Arial, Helvetica, sans-serif'; };
    x.font = font(px); var wpx = x.measureText(text).width, maxPx = maxWmm / res;
    if (wpx > maxPx) { px = Math.max(6, Math.floor(px * maxPx / wpx)); x.font = font(px); wpx = x.measureText(text).width; }
    c.width = Math.ceil(wpx) + 4; c.height = Math.ceil(px * 1.4);
    x = c.getContext('2d'); x.font = font(px); x.textBaseline = 'alphabetic'; x.fillStyle = '#000'; x.fillText(text, 2, px * 1.05);
    var d = x.getImageData(0, 0, c.width, c.height).data, w = c.width, h = c.height, x0 = w, x1 = -1, y0 = h, y1 = -1, i, j;
    for (j = 0; j < h; j++) for (i = 0; i < w; i++) if (d[(j * w + i) * 4 + 3] > 127) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
    if (x1 < 0) return null;
    var bw = x1 - x0 + 1, bh = y1 - y0 + 1, data = new Uint8Array(bw * bh);
    for (j = 0; j < bh; j++) for (i = 0; i < bw; i++) data[j * bw + i] = d[((j + y0) * w + i + x0) * 4 + 3] > 127 ? 1 : 0;
    return { w: bw, h: bh, data: data, res: res };
}

function s3Settings() {
    return {
        width: s3n('s3w', 60), thickness: s3n('s3t', 3), shape: $('s3shape').value, radius: s3n('s3r', 5),
        border: $('s3bd').checked, borderW: s3n('s3bw', 2), borderH: s3n('s3bh', 1),
        relief: s3n('s3rel', 1), margin: s3n('s3mg', 3), invert: $('s3inv').checked, barH: s3n('s3barh', 15), nozzle: s3n('s3noz', 0.4),
        keychain: { on: $('s3kc').checked, hole: s3n('s3kh', 5) },
        magnets: { count: parseInt($('s3mc').value, 10) || 0, d: s3n('s3md', 6), depth: s3n('s3mdp', 2) },
        nfc: { on: $('s3nf').checked, d: s3n('s3nd', 25), depth: s3n('s3ndp', 0.8) }
    };
}

/* build one model (shared by preview, export and batch) */
function s3Model(text, set, type, ecc, titleMode, customTitle, titleH) {
    var mx = s3Matrix(text, type, ecc), o = Object.assign({}, set, { rows: mx.rows, kind: mx.kind, title: null });
    var tt = titleMode === 'code' ? String(text) : (titleMode === 'custom' ? customTitle : '');
    if (tt) {
        var bmp = s3TextBitmap(tt, titleH, Math.max(5, set.width - 2 * ((set.border ? set.borderW : 0) + set.margin)));
        if (bmp) { bmp.band = titleH + 1.6; o.title = bmp; }
    }
    return STL3D.build(o);
}

function s3Text() {
    if ($('s3src').value === 'row') {
        var RW = rows(), i = parseInt($('s3row').value, 10), r = RW[isNaN(i) ? 0 : i] || RW[0];
        return r ? getSKU(r) : '';
    }
    return $('s3txt').value;
}

function s3Upd(now) {
    clearTimeout(s3T);
    s3T = setTimeout(s3Rebuild, now === true ? 0 : 120);
    try {
        var p = {}; S3IDS.forEach(function (id) { p[id] = $(id).value; }); S3CHK.forEach(function (id) { p[id] = $(id).checked; });
        localStorage.setItem('cgv2_3d', JSON.stringify(p));
    } catch (e) { }
}

function s3Rebuild() {
    var info = $('s3i'), text = s3Text();
    if (!String(text).length) { S3.res = null; S3.P = null; info.innerHTML = '<span class="wrn">Enter some text / URL (or load data and pick a row).</span>'; s3Draw(); return; }
    var res;
    try { res = s3Model(text, s3Settings(), $('s3type').value, $('s3ecc').value, $('s3tt').value, $('s3ttx').value, s3n('s3tth', 5)); }
    catch (e) { S3.res = null; S3.P = null; info.innerHTML = '<span class="err">✕ ' + eh(e.message || e) + '</span>'; s3Draw(); return; }
    S3.res = res;
    var P = [];
    Object.keys(res.parts).forEach(function (k) {
        var f = res.parts[k]; if (!f.length) return;
        var a = new Float32Array(f), n = a.length / 9, nm = new Float32Array(n * 3);
        for (var i = 0; i < n; i++) {
            var o = i * 9, ux = a[o + 3] - a[o], uy = a[o + 4] - a[o + 1], uz = a[o + 5] - a[o + 2], vx = a[o + 6] - a[o], vy = a[o + 7] - a[o + 1], vz = a[o + 8] - a[o + 2];
            var x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
            nm[i * 3] = x / l; nm[i * 3 + 1] = y / l; nm[i * 3 + 2] = z / l;
        }
        P.push({ k: k, a: a, nm: nm, n: n, col: s3Rgb(k) });
    });
    S3.P = P; S3.dirty = true;
    var chk = ['base', 'border', 'code', 'title'].map(function (k) { return res.parts[k].length ? STL3D.check(res.parts[k]) : null; }).filter(Boolean);
    var closed = chk.every(function (c) { return c.watertight && c.volume > 0; }), I = res.info;
    var vol = 0; chk.forEach(function (c) { vol += c.volume; });
    var grams = vol / 1000 * 1.24, metres = vol / (Math.PI * 0.875 * 0.875) / 1000, mins = Math.round(vol / 5 / 60 + 2);
    var est = '≈ ' + grams.toFixed(1) + ' g PLA · ' + metres.toFixed(1) + ' m filament · ~' + (mins >= 60 ? Math.floor(mins / 60) + ' h ' + (mins % 60) + ' min' : mins + ' min') + ' (rough)';
    info.innerHTML = I.width.toFixed(1) + ' × ' + I.depth.toFixed(1) + ' × ' + I.height.toFixed(1) + ' mm · module ' + I.module.toFixed(2) + ' mm · ' + fmtNum(I.tris) + ' triangles · ' +
        (closed ? '<span class="okc">✔ closed solids (print-ready)</span>' : '<span class="err">✕ mesh has open edges</span>') + '<br>' + est +
        I.warnings.map(function (w) { return '<br><span class="wrn">⚠ ' + eh(w) + '</span>'; }).join('');
    s3Draw();
}

/* ---- renderer: WebGL with a real depth buffer (correct occlusion), canvas-2D fallback ---- */
var S3GL = null;
function s3GLInit(cv) {
    if (S3GL !== null) return S3GL;
    S3GL = false;
    try {
        var gl = cv.getContext('webgl', { antialias: true, alpha: true, preserveDrawingBuffer: true });
        if (!gl) return S3GL;
        var vs = 'attribute vec3 p;attribute vec3 n;uniform mat3 R;uniform vec3 C;uniform vec3 S;varying vec3 vn;' +
            'void main(){vec3 v=R*(p-C);vn=R*n;gl_Position=vec4(v.x*S.x,v.y*S.y,-v.z*S.z,1.0);}';
        var fs = 'precision mediump float;varying vec3 vn;uniform vec3 col;' +
            'void main(){vec3 n=normalize(vn);float d=max(dot(n,normalize(vec3(0.35,0.45,0.82))),0.0);' +
            'float f=0.30+0.62*d+0.12*max(dot(n,normalize(vec3(-0.6,-0.2,0.4))),0.0);gl_FragColor=vec4(col*f,1.0);}';
        var mk = function (t, s) { var h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); return h; };
        var pr = gl.createProgram(); gl.attachShader(pr, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr);
        if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error('link');
        gl.useProgram(pr);
        S3GL = { gl: gl, pr: pr, bufs: [], loc: { p: gl.getAttribLocation(pr, 'p'), n: gl.getAttribLocation(pr, 'n'), R: gl.getUniformLocation(pr, 'R'), C: gl.getUniformLocation(pr, 'C'), S: gl.getUniformLocation(pr, 'S'), col: gl.getUniformLocation(pr, 'col') } };
    } catch (e) { S3GL = false; }
    return S3GL;
}
function s3GLUpload() {
    var g = S3GL, gl = g.gl, i;
    g.bufs.forEach(function (b) { gl.deleteBuffer(b.pb); gl.deleteBuffer(b.nb); }); g.bufs = [];
    (S3.P || []).forEach(function (p) {
        var nv = p.n * 3, nrm = new Float32Array(nv * 3);
        for (i = 0; i < p.n; i++) for (var k = 0; k < 3; k++) { nrm[i * 9 + k * 3] = p.nm[i * 3]; nrm[i * 9 + k * 3 + 1] = p.nm[i * 3 + 1]; nrm[i * 9 + k * 3 + 2] = p.nm[i * 3 + 2]; }
        var pb = gl.createBuffer(), nb = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, pb); gl.bufferData(gl.ARRAY_BUFFER, p.a, gl.STATIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, nb); gl.bufferData(gl.ARRAY_BUFFER, nrm, gl.STATIC_DRAW);
        g.bufs.push({ pb: pb, nb: nb, n: nv, col: p.col, k: p.k });
    });
    S3.dirty = false;
}

function s3Draw() {
    var cv = $('s3cv'); if (!cv) return;
    var dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    var g = s3GLInit(cv);
    if (!g) return s3Draw2D(cv, W, H, dpr);
    var gl = g.gl;
    gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!S3.res || !S3.P) return;
    if (S3.dirty) s3GLUpload();
    var I = S3.res.info, diag = Math.hypot(I.width, I.depth, I.height), sc = Math.min(W, H) * 0.78 / diag * S3.zoom * 1.25;
    var cr = Math.cos(S3.rz), sr = Math.sin(S3.rz), ct = Math.cos(S3.tilt), st = Math.sin(S3.tilt);
    /* rows: screen-x, screen-y, depth (toward viewer) — uploaded column-major */
    var r = [[cr, -sr, 0], [sr * ct, cr * ct, -st], [sr * st, cr * st, ct]];
    gl.useProgram(g.pr);
    gl.uniformMatrix3fv(g.loc.R, false, new Float32Array([r[0][0], r[1][0], r[2][0], r[0][1], r[1][1], r[2][1], r[0][2], r[1][2], r[2][2]]));
    gl.uniform3f(g.loc.C, I.width / 2, I.depth / 2, I.height / 2);
    gl.uniform3f(g.loc.S, sc * 2 / W, sc * 2 / H, 1 / diag);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    g.bufs.forEach(function (b) {
        if (!s3Vis(b.k)) return;
        gl.uniform3f(g.loc.col, b.col[0] / 255, b.col[1] / 255, b.col[2] / 255);
        gl.bindBuffer(gl.ARRAY_BUFFER, b.pb); gl.enableVertexAttribArray(g.loc.p); gl.vertexAttribPointer(g.loc.p, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, b.nb); gl.enableVertexAttribArray(g.loc.n); gl.vertexAttribPointer(g.loc.n, 3, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.TRIANGLES, 0, b.n);
    });
}

/* fallback if WebGL is unavailable: painter's algorithm (approximate at overlaps) */
function s3Draw2D(cv, W, H, dpr) {
    var ctx = cv.getContext('2d'); if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    if (!S3.res || !S3.P) return;
    var I = S3.res.info, cx0 = I.width / 2, cy0 = I.depth / 2, cz0 = I.height / 2;
    var diag = Math.hypot(I.width, I.depth, I.height), sc = Math.min(W, H) * 0.78 / diag * S3.zoom * 1.25;
    var cr = Math.cos(S3.rz), sr = Math.sin(S3.rz), ct = Math.cos(S3.tilt), st = Math.sin(S3.tilt), tris = [], k, i;
    S3.P.forEach(function (p) {
        if (!s3Vis(p.k)) return;
        var a = p.a, nm = p.nm;
        for (i = 0; i < p.n; i++) {
            var nx = nm[i * 3], ny = nm[i * 3 + 1], nz = nm[i * 3 + 2], rx = nx * cr - ny * sr, ry = nx * sr + ny * cr, vz = ry * st + nz * ct, vy = ry * ct - nz * st;
            if (vz <= 0.0005) continue;
            var o = i * 9, d = 0, sx = [], sy = [];
            for (k = 0; k < 3; k++) {
                var x = a[o + k * 3] - cx0, y = a[o + k * 3 + 1] - cy0, z = a[o + k * 3 + 2] - cz0, x1 = x * cr - y * sr, y1 = x * sr + y * cr;
                sx.push(W / 2 + x1 * sc); sy.push(H / 2 - (y1 * ct - z * st) * sc); d += y1 * st + z * ct;
            }
            tris.push([d, sx, sy, p.col, 0.32 + 0.68 * Math.max(0, rx * 0.35 + vy * 0.45 + vz * 0.82)]);
        }
    });
    tris.sort(function (A, B) { return A[0] - B[0]; });
    ctx.lineWidth = 0.6;
    for (i = 0; i < tris.length; i++) {
        var t = tris[i], c = t[3], sh = t[4];
        ctx.fillStyle = ctx.strokeStyle = 'rgb(' + (c[0] * sh | 0) + ',' + (c[1] * sh | 0) + ',' + (c[2] * sh | 0) + ')';
        ctx.beginPath(); ctx.moveTo(t[1][0], t[2][0]); ctx.lineTo(t[1][1], t[2][1]); ctx.lineTo(t[1][2], t[2][2]); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
}

/* ---- export ---- */
function s3Cat(chunks) { var n = 0, i; for (i = 0; i < chunks.length; i++) n += chunks[i].length; var o = new Uint8Array(n), p = 0; for (i = 0; i < chunks.length; i++) { o.set(chunks[i], p); p += chunks[i].length; } return o; }
function s3Bytes(res, name) {
    if ($('s3fmt').value === '3mf') return { zip: false, files: [{ name: name + '.3mf', data: s3Cat(STL3D.to3MF(res.parts, { base: s3Hex('base'), border: s3Hex('border'), code: s3Hex('code'), title: s3Hex('title') }, name)) }] };
    var asc = $('s3fmt').value === 'asc', enc = function (f, nm) { return asc ? STL3D.toAscii(f, nm) : STL3D.toBinary(f, nm); };
    if ($('s3sep').value === '1') {
        var files = [];
        Object.keys(res.parts).forEach(function (k) { if (res.parts[k].length) files.push({ name: name + '_' + k + '.stl', data: enc(res.parts[k], name + '_' + k) }); });
        return { zip: true, files: files };
    }
    return { zip: false, files: [{ name: name + '.stl', data: enc(STL3D.merge(res.parts), name) }] };
}
function s3Save(blob, name) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}
function s3Safe(t) { return String(t).replace(/[^\w.\-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'code'; }

function s3Export() {
    if (!S3.res) { toast('Nothing to export yet'); return; }
    var name = s3Safe(s3Text()), b = s3Bytes(S3.res, name);
    if (b.zip) s3Save(new Blob(STL3D.zip(b.files), { type: 'application/zip' }), name + '_parts.zip');
    else s3Save(new Blob([b.files[0].data], { type: 'application/octet-stream' }), b.files[0].name);
    toast('⬇ Exported ' + (b.zip ? name + ' (parts ZIP)' : b.files[0].name));
}

function s3BatchItems() {
    var m = $('s3bsrc').value, out = [], i;
    if (m === 'list') { $('s3list').value.split(/\r?\n/).forEach(function (l) { l = l.trim(); if (l) out.push(l); }); }
    else if (m === 'series') {
        var pf = $('s3pfx').value, st = Math.floor(s3n('s3start', 1)), ct = Math.min(100000, Math.max(0, Math.floor(s3n('s3cnt', 0)))), pd = Math.max(0, Math.floor(s3n('s3pad', 0)));
        for (i = 0; i < ct; i++) { var num = String(st + i); while (num.length < pd) num = '0' + num; out.push(pf + num); }
    } else { rows().forEach(function (r) { out.push(getSKU(r)); }); }
    return out;
}
function s3BatchUI() {
    var m = $('s3bsrc').value; $('s3bl').style.display = m === 'list' ? '' : 'none'; $('s3bs').style.display = m === 'series' ? '' : 'none';
    if (arguments.length) s3Upd();
}
async function s3Batch() {
    var items = s3BatchItems();
    if (!items.length) { toast($('s3bsrc').value === 'rows' ? 'Load data first — or choose Pasted list / Serial series' : 'Nothing to export — add codes first'); return; }
    var set = s3Settings(), type = $('s3type').value, ecc = $('s3ecc').value, tm = $('s3tt').value, ct = $('s3ttx').value, th = s3n('s3tth', 5);
    if (items.length > 2000 && !confirm('Create ' + fmtNum(items.length) + ' models (about ' + Math.ceil(items.length / 500) + ' ZIP downloads)?')) return;
    progShow('BUILDING 3D MODELS…', '', 0);
    var files = [], zipNo = 0, done = 0, bad = 0, seen = {}, total = items.length, nZip = Math.ceil(total / 500), t0 = performance.now();
    var flush = async function () {
        if (!files.length) return; zipNo++;
        progSet(null, 'Saving ZIP ' + zipNo + '/' + nZip + '…');
        s3Save(new Blob(STL3D.zip(files), { type: 'application/zip' }), 'stl_models_' + zipNo + 'of' + nZip + '.zip');
        files = []; await new Promise(function (r) { setTimeout(r, 600); });
    };
    try {
        for (var i = 0; i < total && !PCANCEL; i++) {
            var text = items[i];
            try {
                var res = s3Model(text, set, type, ecc, tm, ct, th), nm = s3Safe(text);
                if (seen[nm]) { seen[nm]++; nm += '_' + seen[nm]; } else seen[nm] = 1;
                var b = s3Bytes(res, nm);
                b.files.forEach(function (f) { files.push({ name: b.zip ? nm + '/' + f.name : f.name, data: f.data }); });
            } catch (e) { bad++; }
            done++;
            if (done % 500 === 0) await flush();
            var y = yieldUI();
            if (y) {
                var el = (performance.now() - t0) / 1000, eta = el / done * (total - done);
                progSet(done / total * 97, fmtNum(done) + ' / ' + fmtNum(total) + ' models' + (bad ? ' · ' + bad + ' invalid' : '') + ' · ~' + (eta > 90 ? Math.round(eta / 60) + ' min' : Math.round(eta) + ' s') + ' left');
                await y;
            }
        }
        if (!PCANCEL) await flush(); else files = [];
    } catch (e) { alert('Batch failed: ' + e.message); }
    progHide();
    toast(PCANCEL ? 'Batch cancelled' + (zipNo ? ' — ' + zipNo + ' ZIP(s) already saved' : '')
        : '✓ ' + fmtNum(done - bad) + ' STL models in ' + zipNo + ' ZIP file(s)' + (bad ? ' · ' + bad + ' skipped (invalid for this code type)' : ''));
}

/* ---- tools: fit width, reset, share link, turntable, batch UI ---- */
function s3Fit() {
    if (!S3.res) { toast('Build a model first'); return; }
    var I = S3.res.info, noz = s3n('s3noz', 0.4), bw = $('s3bd').checked ? s3n('s3bw', 2) : 0, mg = s3n('s3mg', 3);
    var w = Math.ceil(I.nx * noz * 2 + 2 * (bw + mg));
    $('s3w').value = w; s3Upd(true); toast('Width set to ' + w + ' mm (smallest dot = 2× nozzle)');
}
function s3Reset() {
    if (!S3DEF) return;
    Object.keys(S3DEF).forEach(function (id) { var e = $(id); if (typeof S3DEF[id] === 'boolean') e.checked = S3DEF[id]; else e.value = S3DEF[id]; });
    s3BatchUI(); s3Src(true); s3Upd(true); toast('3D settings reset');
}
function s3Link() {
    var p = {}; S3IDS.forEach(function (id) { p[id] = $(id).value; }); S3CHK.forEach(function (id) { p[id] = $(id).checked; });
    var url = location.origin + location.pathname + '#3d=' + encodeURIComponent(JSON.stringify(p));
    try { history.replaceState(null, '', url); } catch (e) { }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(function () { toast('🔗 Link copied — opens with these exact settings'); }, function () { prompt('Copy this link:', url); });
    else prompt('Copy this link:', url);
}
var s3Spinning = false;
function s3Spin() {
    if (s3Spinning || !$('s3auto').checked) return;
    s3Spinning = true; S3.view = '3d';
    (function step() {
        if (!$('s3auto').checked || !$('pv-3d').classList.contains('on')) { s3Spinning = false; return; }
        S3.rz += 0.012; s3Draw(); requestAnimationFrame(step);
    })();
}
