/* UX layer — loaded last; relies on globals from index.html (ingest, loadFile, switchTab, toast, DATA, $) */
(function () {
    'use strict';
    var isMobile = function () { return window.matchMedia('(max-width: 860px)').matches; };

    /* ---------- sample data ---------- */
    function sampleRows() {
        var brands = ['Veyra', 'Nova', 'Orion', 'Zephyr', 'Lumen'], colors = ['Black', 'Tortoise', 'Blue', 'Grey', 'Gold'], sizes = ['Small', 'Medium', 'Large'], out = [];
        for (var i = 1; i <= 25; i++) {
            out.push({
                'SKU': 'ICE-S' + (2600 + i) + '-C' + (1 + i % 4), 'Model Name': brands[i % 5] + ' ' + (100 + i), 'Brand': i % 2 ? 'Unisex' : 'Men',
                'Color': colors[i % 5], 'Size': sizes[i % 3], 'Net Qty': '1 Pcs', 'Manufacturer': 'The Hashtag Company'
            });
        }
        return out;
    }
    window.uxSample = function () {
        ingest(sampleRows(), 'Sample data');
        toast('✓ 25 sample rows loaded');
        if (isMobile()) uxMobile('prev');
        switchTab('label');
    };

    /* ---------- mobile switcher ---------- */
    function uxMobile(which) {
        document.body.classList.toggle('mv-prev', which === 'prev');
        var a = $('mnS'), b = $('mnP'); if (a) { a.classList.toggle('on', which !== 'prev'); b.classList.toggle('on', which === 'prev'); }
        window.scrollTo(0, 0);
    }
    window.uxMobile = uxMobile;

    /* ---------- quick start card ---------- */
    function buildQuickStart() {
        var left = $('left'); if (!left || $('qs')) return;
        try { if (localStorage.getItem('cgv2_qs') === '1') return; } catch (e) { }
        var d = document.createElement('div'); d.id = 'qs';
        d.innerHTML = '<button class="qx" title="Hide" onclick="uxHideQS()">✕</button>' +
            '<b>QUICK START</b><ol><li><b>Load</b> an Excel / CSV / Google Sheet (or try sample data)</li>' +
            '<li><b>Choose</b> a barcode type and layout</li><li><b>Generate PDF</b> — or open the <b>3D / STL</b> tab for printable models</li></ol>' +
            '<div class="qrow"><button class="uxbtn acc" onclick="uxSample()">✨ Try sample data</button>' +
            '<button class="uxbtn" onclick="uxTo3D()">🧊 3D codes</button></div>';
        left.insertBefore(d, left.firstChild);
    }
    window.uxHideQS = function () { var q = $('qs'); if (q) q.remove(); try { localStorage.setItem('cgv2_qs', '1'); } catch (e) { } };
    window.uxTo3D = function () { if (isMobile()) uxMobile('prev'); switchTab('3d'); };

    /* ---------- drop a file anywhere ---------- */
    function buildDrop() {
        var ov = document.createElement('div'); ov.id = 'dropov'; ov.innerHTML = '<div>⬇ DROP YOUR EXCEL / CSV HERE<small>.xlsx · .xls · .csv — 10,000+ rows are fine</small></div>';
        document.body.appendChild(ov);
        var depth = 0, hasFiles = function (e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0; };
        window.addEventListener('dragenter', function (e) { if (!hasFiles(e)) return; depth++; ov.classList.add('on'); });
        window.addEventListener('dragleave', function (e) { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) ov.classList.remove('on'); });
        window.addEventListener('dragover', function (e) { if (hasFiles(e)) e.preventDefault(); });
        window.addEventListener('drop', function (e) {
            if (!hasFiles(e)) return;
            depth = 0; ov.classList.remove('on');
            if (e.target.closest && e.target.closest('#dz')) return;            /* the dropzone handles its own drop */
            if (e.target.closest && e.target.closest('input[type=file]')) return;
            e.preventDefault();
            var f = e.dataTransfer.files[0];
            if (f && /\.(xlsx|xls|csv|txt)$/i.test(f.name)) { loadFile(f); if (isMobile()) uxMobile('prev'); } else toast('Drop an .xlsx, .xls or .csv file');
        });
    }

    /* ---------- 3D presets + PNG snapshot ---------- */
    var PRESETS = {
        keychain: { label: '🔑 Keychain', v: { s3shape: 'rounded', s3w: 45, s3t: 3, s3r: 6, s3bw: 2, s3bh: 1, s3rel: 1, s3mg: 2.5, s3kh: 5, s3mc: '0', s3tt: 'none' }, c: { s3bd: true, s3kc: true, s3nf: false, s3inv: false } },
        plaque: { label: '🪧 Plaque + title', v: { s3shape: 'rect', s3w: 90, s3t: 4, s3r: 0, s3bw: 2.5, s3bh: 1.2, s3rel: 1.2, s3mg: 3, s3mc: '0', s3tt: 'code', s3tth: 6 }, c: { s3bd: true, s3kc: false, s3nf: false, s3inv: false } },
        magnet: { label: '🧲 Magnet badge', v: { s3shape: 'rounded', s3w: 50, s3t: 4, s3r: 10, s3bw: 2, s3bh: 1, s3rel: 1, s3mg: 3, s3mc: '1', s3md: 8, s3mdp: 2, s3tt: 'none' }, c: { s3bd: true, s3kc: false, s3nf: false, s3inv: false } },
        nfc: { label: '📡 NFC tag', v: { s3shape: 'rounded', s3w: 55, s3t: 3.6, s3r: 8, s3bw: 2, s3bh: 1, s3rel: 1, s3mg: 3, s3mc: '0', s3nd: 25, s3ndp: 0.8, s3tt: 'none' }, c: { s3bd: true, s3kc: false, s3nf: true, s3inv: false } }
    };
    window.s3Preset = function (k) {
        var p = PRESETS[k]; if (!p) return;
        Object.keys(p.v).forEach(function (id) { $(id).value = p.v[id]; });
        Object.keys(p.c).forEach(function (id) { $(id).checked = p.c[id]; });
        s3Upd(true); toast('Preset: ' + p.label.replace(/^\S+\s/, ''));
    };
    window.s3Snap = function () {
        var cv = $('s3cv'); if (!S3.res) { toast('Nothing to capture yet'); return; }
        s3Draw();
        cv.toBlob(function (b) { if (b) s3Save(b, s3Safe(s3Text()) + '_preview.png'); }, 'image/png');
    };
    function buildPresets() {
        var c = $('s3c'); if (!c || $('s3pre')) return;
        var d = document.createElement('div'); d.id = 's3pre';
        d.innerHTML = '<div class="lbl">ONE-CLICK PRESETS</div>' + Object.keys(PRESETS).map(function (k) { return '<button class="uxbtn" onclick="s3Preset(\'' + k + '\')">' + PRESETS[k].label + '</button>'; }).join('');
        c.insertBefore(d, c.firstChild);
        var bar = $('s3bar');
        if (bar) { var b = document.createElement('button'); b.className = 'cbtn'; b.textContent = '📷 PNG'; b.title = 'Save a picture of the preview'; b.onclick = window.s3Snap; bar.insertBefore(b, bar.children[2].nextSibling); }
    }

    /* ---------- keyboard shortcuts ---------- */
    window.addEventListener('keydown', function (e) {
        var in3d = $('pv-3d') && $('pv-3d').classList.contains('on');
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && in3d) { e.preventDefault(); s3Export(); return; }
        if (e.altKey && /^[1-4]$/.test(e.key)) { e.preventDefault(); switchTab(['label', 'page', 'data', '3d'][+e.key - 1]); }
    });

    /* ---------- init ---------- */
    function init() {
        buildQuickStart(); buildDrop(); buildPresets();
        if (/^#3d=/.test(location.hash)) { switchTab('3d'); if (isMobile()) uxMobile('prev'); }
        var n = document.createElement('div'); n.id = 'mnav';
        n.innerHTML = '<button id="mnS" class="on" onclick="uxMobile(\'setup\')">⚙ SETUP</button><button id="mnP" onclick="uxMobile(\'prev\')">👁 PREVIEW</button>';
        document.body.appendChild(n);
        /* hide the quick-start once the user has data */
        var t = setInterval(function () { if (typeof DATA !== 'undefined' && DATA.length && $('qs')) { $('qs').style.display = 'none'; } else if ($('qs')) { $('qs').style.display = ''; } }, 1500);
        void t;
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
