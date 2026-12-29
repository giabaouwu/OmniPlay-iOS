/*
 * OmniPlay Universal iOS & PC-LAN RPG Maker Bridge
 * Supports RPG Maker MV, RPG Maker MZ, and RPG Maker 2000/2003 (EasyRPG WASM) on iPhone/iPad!
 * - Synchronous RAM SaveFS preloaded at boot (window.__OMNI_PRELOADED_SAVES) + instant Write-Through
 *   to either iOS WKWebView Files app (webkit.messageHandlers.omniSaveFs) OR Windows Laptop Server (/api/savefs/<id>)!
 * - Auto-synthesizes DataManager.loadGlobalInfo so PC/JoiPlay saves ALWAYS enable "Continue"
 * - iOS Safari / WKWebView WebAudio unlock, Speed Hack (0.5x..5x), W3C Gamepad, Virtual Mouse & Keyboard
 */
(function () {
  'use strict';
  if (window.__omniIosBridgeLoaded) return;
  window.__omniIosBridgeLoaded = true;

  var cfg = window.__OMNI_CONFIG || {};
  var preloaded = window.__OMNI_PRELOADED_SAVES || {};
  var memFiles = Object.create(null);

  // Normalize preloaded save entries into memFiles["save/<name>"]
  Object.keys(preloaded).forEach(function (k) {
    var clean = String(k).replace(/\\/g, '/').replace(/^\/+/, '');
    memFiles[clean.toLowerCase()] = { name: clean, data: preloaded[k] };
  });

  function normRel(p) {
    var s = String(p || '').replace(/\\/g, '/').trim();
    s = s.replace(/^[a-zA-Z]:\//, '/').replace(/^\/+/, '');
    s = s.replace(/^(game|www)\/(save|saves|savedata)(\/|$)/i, 'save$3');
    s = s.replace(/^(saves|savedata)(\/|$)/i, 'save$2');
    s = s.replace(/^game\//i, '');
    return s;
  }

  function persistOp(op, path, data, isBase64, newPath) {
    // 1. iOS native WKWebView Files app persistence
    try {
      if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.omniSaveFs) {
        window.webkit.messageHandlers.omniSaveFs.postMessage({
          op: op,
          path: path,
          data: data || '',
          isBase64: !!isBase64,
          newPath: newPath || ''
        });
        return;
      }
    } catch (e) {}

    // 2. Windows Laptop PC-Server LAN persistence
    if (cfg.saveApiUrl) {
      try {
        fetch(cfg.saveApiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          keepalive: true,
          body: JSON.stringify({
            op: op,
            path: path,
            data: data || '',
            isBase64: !!isBase64,
            newPath: newPath || ''
          })
        }).catch(function () {});
      } catch (e) {}
    }
  }

  // Expose synchronous OmniSaveFs API (identical interface to Android SaveFsBridge!)
  window.OmniSaveFs = {
    activeSaveDirPath: function () { return cfg.saveDirLabel || 'save/'; },
    exists: function (p) {
      var k = normRel(p).toLowerCase();
      if (k === 'save' || k === 'save/' || k === '') return true;
      return !!memFiles[k];
    },
    mkdir: function () { return true; },
    list: function (p) {
      var dir = normRel(p).toLowerCase().replace(/\/+$/, '');
      var out = [];
      Object.keys(memFiles).forEach(function (k) {
        var entry = memFiles[k];
        if (!entry) return;
        if (!dir || dir === '.') {
          if (entry.name.indexOf('/') < 0) out.push(entry.name);
        } else if (k.indexOf(dir + '/') === 0) {
          var rest = entry.name.slice(dir.length + 1);
          if (rest && rest.indexOf('/') < 0) out.push(rest);
        }
      });
      return out.join('\n');
    },
    stat: function (p) {
      var k = normRel(p).toLowerCase();
      if (k === 'save' || k === '') return JSON.stringify({ d: true, s: 0, m: Date.now() });
      var e = memFiles[k];
      if (!e) return null;
      return JSON.stringify({ d: false, s: (e.data && e.data.length) || 0, m: Date.now() });
    },
    readText: function (p) {
      var e = memFiles[normRel(p).toLowerCase()];
      if (!e) return null;
      if (e.isBase64) {
        try { return new TextDecoder('utf-8').decode(Uint8Array.from(atob(e.data), function (c) { return c.charCodeAt(0); })); }
        catch (err) { return atob(e.data); }
      }
      return String(e.data);
    },
    readBase64: function (p) {
      var e = memFiles[normRel(p).toLowerCase()];
      if (!e) return null;
      if (e.isBase64) return e.data;
      try {
        var u = new TextEncoder().encode(String(e.data));
        var s = '', CH = 0x8000;
        for (var i = 0; i < u.length; i += CH) s += String.fromCharCode.apply(null, u.subarray(i, i + CH));
        return btoa(s);
      } catch (err) {
        return btoa(unescape(encodeURIComponent(String(e.data))));
      }
    },
    writeText: function (p, txt) {
      var rel = normRel(p);
      memFiles[rel.toLowerCase()] = { name: rel, data: String(txt), isBase64: false };
      persistOp('writeText', rel, String(txt), false);
      return true;
    },
    writeBase64: function (p, b64) {
      var rel = normRel(p);
      memFiles[rel.toLowerCase()] = { name: rel, data: String(b64), isBase64: true };
      persistOp('writeBase64', rel, String(b64), true);
      return true;
    },
    unlink: function (p) {
      var rel = normRel(p);
      delete memFiles[rel.toLowerCase()];
      persistOp('unlink', rel);
      return true;
    },
    rename: function (a, b) {
      var ra = normRel(a), rb = normRel(b);
      var e = memFiles[ra.toLowerCase()];
      if (!e) return false;
      delete memFiles[ra.toLowerCase()];
      memFiles[rb.toLowerCase()] = { name: rb, data: e.data, isBase64: e.isBase64 };
      persistOp('rename', ra, '', false, rb);
      return true;
    }
  };

  // 1. iOS WebAudio Auto-Unlock (Safari & WKWebView require resuming AudioContext on touchstart!)
  var audioContexts = [];
  ['AudioContext', 'webkitAudioContext'].forEach(function (k) {
    var Orig = window[k];
    if (!Orig) return;
    var Wrapped = function (a) {
      var ctx = a === undefined ? new Orig() : new Orig(a);
      audioContexts.push(ctx);
      return ctx;
    };
    Wrapped.prototype = Orig.prototype;
    window[k] = Wrapped;
  });

  function unlockIosAudio() {
    for (var i = 0; i < audioContexts.length; i++) {
      try { if (audioContexts[i].state === 'suspended') audioContexts[i].resume(); } catch (e) {}
    }
  }
  window.addEventListener('touchstart', unlockIosAudio, { passive: true, capture: true });
  window.addEventListener('pointerdown', unlockIosAudio, { passive: true, capture: true });
  window.addEventListener('click', unlockIosAudio, { passive: true, capture: true });

  // Prevent AbortError crashes in RPG Maker MZ on mobile WebKit
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason;
    var msg = r && (r.message || String(r));
    if ((r && r.name === 'AbortError') || (msg && /play\(\)|interrupted|not allowed/i.test(msg))) {
      e.preventDefault();
    }
  });

  // 2. NW.js Desktop 'fs' / 'path' / 'process' Emulation backed by OmniSaveFs
  var omniProcess = {
    platform: 'win32',
    versions: { nw: '0.72.0', 'node-webkit': '0.72.0' },
    execPath: '/game/index.html',
    mainModule: { filename: '/game/index.html' },
    cwd: function () { return '/game'; },
    env: {}
  };
  window.process = window.process || omniProcess;
  window.nw = window.nw || {
    App: { argv: [], dataPath: '/save', quit: function () { if (cfg.backUrl) location.href = cfg.backUrl; } },
    Window: { get: function () { return { showDevTools: function () {}, enterFullscreen: function () {}, leaveFullscreen: function () {}, on: function () {}, close: function () {} }; } }
  };

  var pathMod = {
    sep: '/',
    dirname: function (p) { p = String(p || '').replace(/\\/g, '/').replace(/\/+$/, ''); var i = p.lastIndexOf('/'); return i < 0 ? '.' : (i === 0 ? '/' : p.slice(0, i)); },
    basename: function (p, ext) { p = String(p || '').replace(/\\/g, '/'); var b = p.slice(p.lastIndexOf('/') + 1); return ext && b.endsWith(ext) ? b.slice(0, -ext.length) : b; },
    extname: function (p) { var b = pathMod.basename(p); var i = b.lastIndexOf('.'); return i <= 0 ? '' : b.slice(i); },
    join: function () { var pts = []; for (var i = 0; i < arguments.length; i++) { var s = String(arguments[i] || '').replace(/\\/g, '/'); if (s) pts.push(s); } return pathMod.normalize(pts.join('/')); },
    resolve: function () { return pathMod.join.apply(null, arguments); },
    normalize: function (p) { p = String(p || '').replace(/\\/g, '/'); var l = p.startsWith('/') ? '/' : '', segs = p.split('/'), out = []; for (var i = 0; i < segs.length; i++) { var s = segs[i]; if (!s || s === '.') continue; if (s === '..') out.pop(); else out.push(s); } return l + out.join('/'); }
  };

  var fsMod = {
    existsSync: function (p) { return !!OmniSaveFs.exists(p); },
    mkdirSync: function (p) { OmniSaveFs.mkdir(p); },
    readdirSync: function (p) { var r = OmniSaveFs.list(p); return r ? String(r).split('\n').filter(Boolean) : []; },
    statSync: function (p) { var r = OmniSaveFs.stat(p); if (!r) throw new Error('ENOENT: ' + p); var st = JSON.parse(r); return { size: st.s || 0, mtime: new Date(st.m || Date.now()), isDirectory: function () { return !!st.d; }, isFile: function () { return !st.d; } }; },
    readFileSync: function (p, opts) {
      var enc = typeof opts === 'string' ? opts : (opts && opts.encoding);
      if (enc === 'utf8' || enc === 'utf-8' || /\.(rpgsave|rmmzsave|sav|json|txt)$/i.test(String(p))) {
        var t = OmniSaveFs.readText(p);
        if (t !== null) return t;
      }
      var b64 = OmniSaveFs.readBase64(p);
      if (b64 === null) throw new Error('ENOENT: ' + p);
      var bin = atob(b64), u = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      u.toString = function (e) { return (!e || e === 'utf8' || e === 'utf-8') ? new TextDecoder('utf-8').decode(u) : (e === 'base64' ? b64 : new TextDecoder().decode(u)); };
      return u;
    },
    writeFileSync: function (p, data) {
      if (typeof data === 'string') { OmniSaveFs.writeText(p, data); }
      else {
        var u = data instanceof Uint8Array ? data : new Uint8Array(data);
        var s = '', CH = 0x8000;
        for (var i = 0; i < u.length; i += CH) s += String.fromCharCode.apply(null, u.subarray(i, i + CH));
        OmniSaveFs.writeBase64(p, btoa(s));
      }
    },
    unlinkSync: function (p) { OmniSaveFs.unlink(p); },
    renameSync: function (a, b) { OmniSaveFs.rename(a, b); },
    promises: {
      readFile: function (p, o) { return Promise.resolve().then(function () { return fsMod.readFileSync(p, o); }); },
      writeFile: function (p, d) { return Promise.resolve().then(function () { fsMod.writeFileSync(p, d); }); },
      mkdir: function (p) { return Promise.resolve().then(function () { fsMod.mkdirSync(p); }); },
      unlink: function (p) { return Promise.resolve().then(function () { fsMod.unlinkSync(p); }); },
      stat: function (p) { return Promise.resolve().then(function () { return fsMod.statSync(p); }); }
    }
  };

  var origRequire = window.require;
  var omniRequire = function (name) {
    if (name === 'fs' || name === 'node:fs' || name === 'fs-extra') return fsMod;
    if (name === 'fs/promises' || name === 'node:fs/promises') return fsMod.promises;
    if (name === 'path' || name === 'node:path') return pathMod;
    if (name === 'nw.gui' || name === 'nw') return window.nw;
    if (name === 'os' || name === 'node:os') return { platform: function () { return 'win32'; }, EOL: '\n' };
    if (origRequire) return origRequire(name);
    throw new Error('Cannot find module ' + name);
  };
  window.require = omniRequire;

  function withNodeEnv(fn) {
    var w = function () {
      var pr = window.require, pp = window.process;
      window.require = omniRequire;
      window.process = window.process || omniProcess;
      try { return fn.apply(this, arguments); }
      finally { window.require = pr; window.process = pp; }
    };
    w.__omniWrapped = true;
    return w;
  }

  function augmentGlobalInfo(info, isMZ) {
    try {
      var listRaw = OmniSaveFs.list('save') || '';
      if (!listRaw) return info;
      var files = listRaw.split('\n').filter(Boolean);
      var arr = Array.isArray(info) ? info : [];
      var gid = (window.DataManager && DataManager._globalId) || 'RPGMV';
      var gTitle = (window.$dataSystem && $dataSystem.gameTitle) || document.title || 'Save PC';
      files.forEach(function (fn) {
        var m = isMZ ? /^file(\d+)\.rmmzsave$/i.exec(fn) : /^file(\d+)\.rpgsave$/i.exec(fn);
        if (m) {
          var slot = parseInt(m[1], 10);
          if (slot >= 0 && !arr[slot]) {
            arr[slot] = { globalId: gid, title: gTitle, characters: [], faces: [], playtime: 'PC Save', timestamp: Date.now() };
          }
        }
      });
      return arr;
    } catch (e) { return info; }
  }

  function patchRpgMakerSaves() {
    var SM = window.StorageManager;
    if (!SM) return;
    var isMZ = typeof SM.saveZip === 'function';
    var isMV = typeof SM.saveToLocalFile === 'function' && !isMZ;
    if (!isMZ && !isMV) return;

    var wrapNames = isMZ
      ? ['saveToLocalFile', 'loadFromLocalFile', 'localFileExists', 'removeLocalFile', 'fsMkdir', 'fsRename', 'fsUnlink', 'fsReadFile', 'fsWriteFile']
      : ['saveToLocalFile', 'loadFromLocalFile', 'localFileExists', 'removeLocalFile', 'backup', 'backupExists', 'cleanBackup', 'restoreBackup'];
    wrapNames.forEach(function (n) {
      if (typeof SM[n] === 'function' && !SM[n].__omniWrapped) SM[n] = withNodeEnv(SM[n]);
    });
    SM.isLocalMode = function () { return true; };
    if (isMZ) SM.fileDirectoryPath = function () { return '/save/'; };
    else SM.localFileDirectoryPath = function () { return '/save/'; };

    if (!SM.__omniSavePatched) {
      SM.__omniSavePatched = true;
      var DM = window.DataManager;
      if (DM && typeof DM.loadGlobalInfo === 'function' && !DM.loadGlobalInfo.__omniPatched) {
        var origLG = DM.loadGlobalInfo;
        if (isMZ) {
          DM.loadGlobalInfo = function () {
            var res = origLG.apply(this, arguments), self = this;
            setTimeout(function () { self._globalInfo = augmentGlobalInfo(self._globalInfo || [], true); }, 120);
            if (res && typeof res.then === 'function') {
              return res.then(function (v) { self._globalInfo = augmentGlobalInfo(self._globalInfo || v || [], true); return self._globalInfo; });
            }
            return res;
          };
        } else {
          DM.loadGlobalInfo = function () {
            var info = null;
            try { info = origLG.apply(this, arguments); } catch (e) {}
            return augmentGlobalInfo(info || [], false);
          };
        }
        DM.loadGlobalInfo.__omniPatched = true;
      }
    }
  }
  document.addEventListener('load', patchRpgMakerSaves, true);
  document.addEventListener('DOMContentLoaded', patchRpgMakerSaves);
  var smT = setInterval(function () {
    patchRpgMakerSaves();
    if (window.StorageManager && window.StorageManager.__omniSavePatched) clearInterval(smT);
  }, 100);
  setTimeout(function () { clearInterval(smT); }, 15000);

  // 3. Speed Hack (0.5x .. 5x)
  var gameSpeed = 1.0;
  var origPerfNow = performance.now.bind(performance);
  var baseReal = origPerfNow(), baseVirt = baseReal;
  performance.now = function () {
    var now = origPerfNow();
    var v = baseVirt + (now - baseReal) * gameSpeed;
    baseReal = now; baseVirt = v;
    return v;
  };
  var origRAF = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = function (cb) {
    return origRAF(function () {
      cb(performance.now());
      if (gameSpeed > 1.25 && window.SceneManager && SceneManager.updateMain) {
        var extra = Math.min(4, Math.floor(gameSpeed) - 1);
        for (var i = 0; i < extra; i++) {
          try { if (SceneManager._currentScene) SceneManager.updateScene(); } catch (e) {}
        }
      }
    });
  };
  window.__omniSetSpeed = function (spd) {
    var s = parseFloat(spd);
    if (!isFinite(s) || s <= 0) s = 1.0;
    performance.now();
    gameSpeed = s;
  };

  // 4. Keyboard, W3C Gamepad & Normalized Virtual Mouse Dispatcher
  var cachedCanvas = null;
  function getCanvas() {
    if (cachedCanvas && cachedCanvas.isConnected) return cachedCanvas;
    cachedCanvas = document.querySelector('canvas') || document.body;
    return cachedCanvas;
  }

  window.__omniKey = function (code, key, keyCode, down) {
    var type = down ? 'keydown' : 'keyup';
    var init = { code: code, key: key, keyCode: keyCode, which: keyCode, bubbles: true, cancelable: true };
    var target = document.activeElement && document.activeElement !== document.body ? document.activeElement : getCanvas();
    try { target && target.dispatchEvent(new KeyboardEvent(type, init)); } catch (e) {}
    try { document.dispatchEvent(new KeyboardEvent(type, init)); } catch (e) {}
    try { window.dispatchEvent(new KeyboardEvent(type, init)); } catch (e) {}
  };

  // Keep RPG Maker MV/MZ Graphics scaling aligned when Portrait-Lock CSS 90°/-90° rotation is active
  function patchGraphicsForStage() {
    var G = window.Graphics;
    if (!G || G.__omniStagePatched) return;
    G.__omniStagePatched = true;
    var origSW = typeof G._stretchWidth === 'function' ? G._stretchWidth.bind(G) : null;
    var origSH = typeof G._stretchHeight === 'function' ? G._stretchHeight.bind(G) : null;
    if (origSW) {
      G._stretchWidth = function () {
        var st = window.__omniStageSize ? window.__omniStageSize() : null;
        return (st && st.rot !== 0) ? st.w : origSW();
      };
    }
    if (origSH) {
      G._stretchHeight = function () {
        var st = window.__omniStageSize ? window.__omniStageSize() : null;
        return (st && st.rot !== 0) ? st.h : origSH();
      };
    }
  }
  window.__omniOnStageResize = function () {
    patchGraphicsForStage();
    try {
      if (window.Graphics && typeof Graphics._onWindowResize === 'function') Graphics._onWindowResize();
    } catch (e) {}
  };

  window.__omniMouseNorm = function (type, normX, normY, button, wheelDeltaY) {
    var st = window.__omniStageSize
      ? window.__omniStageSize()
      : { w: window.innerWidth || document.documentElement.clientWidth || 1280, h: window.innerHeight || document.documentElement.clientHeight || 720, rot: 0 };
    var sx = Math.max(0, Math.min(st.w - 1, Math.round(normX * st.w)));
    var sy = Math.max(0, Math.min(st.h - 1, Math.round(normY * st.h)));
    var hitX = sx, hitY = sy;
    if (st.rot === 90) {
      hitX = Math.max(0, Math.min(st.h - 1, st.h - sy));
      hitY = sx;
    } else if (st.rot === -90) {
      hitX = sy;
      hitY = Math.max(0, Math.min(st.w - 1, st.w - sx));
    }
    var el = document.elementFromPoint(hitX, hitY) || getCanvas();
    if (!el) return;
    var cx = sx, cy = sy;
    if (type === 'wheel') {
      try {
        el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: cx, clientY: cy, deltaY: wheelDeltaY || 0 }));
        if (window.TouchInput && TouchInput._onWheel) TouchInput._onWheel(0, wheelDeltaY || 0);
      } catch (e) {}
      return;
    }
    var isDrag = type === 'mousedrag';
    var domType = isDrag ? 'mousemove' : type;
    var btns = domType === 'mouseup' ? 0 : (button === 2 ? 2 : 1);
    var init = { bubbles: true, cancelable: true, clientX: cx, clientY: cy, screenX: cx, screenY: cy, button: button || 0, buttons: (domType === 'mousemove' && !isDrag) ? 0 : btns, view: window };
    try {
      if (window.PointerEvent && domType !== 'dblclick') {
        var pt = domType === 'mousedown' ? 'pointerdown' : (domType === 'mouseup' ? 'pointerup' : 'pointermove');
        el.dispatchEvent(new PointerEvent(pt, Object.assign({ pointerId: 1, pointerType: 'mouse', isPrimary: true }, init)));
      }
      el.dispatchEvent(new MouseEvent(domType, init));
      if (domType === 'mouseup' && (button || 0) === 0) el.dispatchEvent(new MouseEvent('click', init));
      if (domType === 'mouseup' && button === 2) {
        el.dispatchEvent(new MouseEvent('contextmenu', init));
        if (window.TouchInput && TouchInput._onCancel) TouchInput._onCancel(cx, cy);
      }
    } catch (e) {}
  };

  // 5. Offline RPG Maker MV / MZ iOS Background Audio Silence & Foreground Resume
  // Covers iOS WKWebView AudioContext 'interrupted' state so switching apps silences game audio
  // and returning restores audio instantly without losing game state.
  var pausedAudioEls = [];
  function collectOfflineAudioContexts() {
    var list = [];
    if (window.WebAudio && window.WebAudio._context) list.push(window.WebAudio._context);
    if (window.Howler && window.Howler.ctx) list.push(window.Howler.ctx);
    return list;
  }
  function resumeOfflineAudio() {
    try {
      if (navigator.audioSession && navigator.audioSession.type !== 'playback') {
        navigator.audioSession.type = 'playback';
      }
    } catch (e) {}
    collectOfflineAudioContexts().forEach(function (ctx) {
      if (ctx && ctx.state !== 'running') {
        try { ctx.resume(); } catch (e) {}
      }
    });
    if (pausedAudioEls.length) {
      var toResume = pausedAudioEls.splice(0, pausedAudioEls.length);
      toResume.forEach(function (el) {
        try {
          var p = el.play();
          if (p && typeof p.catch === 'function') p.catch(function () {});
        } catch (e) {}
      });
    }
  }
  if (typeof window.__omniAppBackground !== 'function') {
    window.__omniAppBackground = function () {
      collectOfflineAudioContexts().forEach(function (ctx) {
        if (ctx && ctx.state === 'running') {
          try { ctx.suspend(); } catch (e) {}
        }
      });
      try {
        var els = document.querySelectorAll('audio');
        for (var i = 0; i < els.length; i++) {
          if (!els[i].paused) {
            pausedAudioEls.push(els[i]);
            els[i].pause();
          }
        }
      } catch (e) {}
    };
  }
  if (typeof window.__omniAppForeground !== 'function') {
    window.__omniAppForeground = function () {
      resumeOfflineAudio();
      setTimeout(resumeOfflineAudio, 200);
    };
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) window.__omniAppBackground();
    else window.__omniAppForeground();
  });
})();
