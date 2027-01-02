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

  // Emergency offline save stash (protects Laptop saves during Wi-Fi drops / sleep)
  var unsyncedKey = 'omni_unsynced_saves_v1_' + String(cfg.gameId || 'default');
  function loadUnsyncedMap() {
    try {
      var raw = localStorage.getItem(unsyncedKey);
      if (!raw) return {};
      var parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch (e) { return {}; }
  }
  function saveUnsyncedMap(map) {
    try {
      var keys = Object.keys(map || {});
      if (!keys.length) {
        localStorage.removeItem(unsyncedKey);
        return true;
      }
      var s = JSON.stringify(map);
      if (s.length > 1500000) return false;
      try {
        localStorage.setItem(unsyncedKey, s);
        return true;
      } catch (qe) {
        // QuotaExceededError fallback: evict oldest entries (lowest ts) and retry once
        var sorted = keys.slice().sort(function (a, b) {
          return ((map[a] && map[a].ts) || 0) - ((map[b] && map[b].ts) || 0);
        });
        while (sorted.length > 1) {
          delete map[sorted.shift()];
          var trimmed = JSON.stringify(map);
          if (trimmed.length <= 1500000) {
            try {
              localStorage.setItem(unsyncedKey, trimmed);
              return true;
            } catch (qe2) {}
          }
        }
        return false;
      }
    } catch (e) { return false; }
  }
  if (cfg.saveApiUrl) {
    var bootUnsynced = loadUnsyncedMap();
    Object.keys(bootUnsynced).forEach(function (p) {
      var item = bootUnsynced[p];
      if (!item) return;
      var k = String(item.path || p).replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
      if (item.op === 'writeText') memFiles[k] = { name: item.path || p, data: String(item.data || ''), isBase64: false };
      else if (item.op === 'writeBase64') memFiles[k] = { name: item.path || p, data: String(item.data || ''), isBase64: true };
      else if (item.op === 'unlink') delete memFiles[k];
    });
  }

  function normRel(p) {
    var s = String(p || '').replace(/\\/g, '/').trim();
    s = s.replace(/^[a-zA-Z]:\//, '/').replace(/^\/+/, '');
    s = s.replace(/^(game|www)\/(save|saves|savedata)(\/|$)/i, 'save$3');
    s = s.replace(/^(saves|savedata)(\/|$)/i, 'save$2');
    s = s.replace(/^game\//i, '');
    return s;
  }

  // Lightweight PC Debug Log Reporter (forwards JS errors / RPG Maker exceptions to omniplay_debug.log)
  var lastLogSig = '', lastLogAt = 0, logSentCount = 0;
  function reportClientLog(level, source, message, stack) {
    try {
      var apiUrl = cfg.logApiUrl || ((location.protocol === 'http:' || location.protocol === 'https:') ? '/api/client_log' : '');
      if (!apiUrl) return;
      var msg = String(message || '').slice(0, 1200);
      var stk = String(stack || '').slice(0, 1200);
      var sig = source + '|' + msg;
      var now = Date.now();
      if (sig === lastLogSig && now - lastLogAt < 3000) return;
      if (logSentCount > 120) return;
      lastLogSig = sig;
      lastLogAt = now;
      logSentCount++;
      var payload = JSON.stringify({
        gameId: cfg.gameId || 'unknown',
        level: level || 'ERROR',
        source: source || 'bridge',
        message: msg,
        stack: stk,
        url: location.href
      });
      fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload
      }).catch(function () {});
    } catch (e) {}
  }
  window.__omniReportLog = reportClientLog;

  window.addEventListener('error', function (e) {
    var msg = (e && e.message) || 'Unknown JS error';
    var src = (e && e.filename) ? (e.filename + ':' + (e.lineno || 0) + ':' + (e.colno || 0)) : '';
    var stk = (e && e.error && e.error.stack) || src;
    reportClientLog('ERROR', 'window.error', msg, stk);
  });

  var pendingSaves = [];
  var saveQueue = Promise.resolve();
  window.__omniFlushSaves = function () {
    return Promise.race([
      saveQueue.then(function () { return Promise.all(pendingSaves.slice()); }),
      new Promise(function (resolve) { setTimeout(resolve, 2500); })
    ]);
  };

  function notifySaveResult(op, path, byteLen, ok, errMsg) {
    if (op !== 'writeText' && op !== 'writeBase64') return;
    var fname = String(path || '').replace(/\\/g, '/').split('/').pop() || String(path || '');
    if (ok && !/(?:file\d+\.(?:rpgsave|rmmzsave)|save\d+\.lsd)$/i.test(fname)) return;
    var kb = Math.max(1, Math.round((byteLen || 0) / 1024)) + ' KB';
    if (typeof window.__omniShowToast === 'function') {
      if (ok) {
        window.__omniShowToast('💾 Đã lưu ' + fname + ' (' + kb + ')', 2200, 'ok');
      } else {
        window.__omniShowToast('⚠️ Lỗi lưu ' + fname + (errMsg ? ': ' + errMsg : ''), 3600, 'warn');
      }
    }
  }

  function persistOp(op, path, data, isBase64, newPath) {
    // 1. Windows Laptop PC-Server LAN persistence MUST come FIRST when cfg.saveApiUrl is set!
    // (CRITICAL FIX: Inside .ipa, webkit.messageHandlers.omniSaveFs used to be registered even for
    // remote Laptop URLs where localGame == nil, causing Swift to silently drop 100% of saves!)
    // Note: Do NOT pass keepalive:true — WebKit caps cumulative in-flight keepalive bodies at 64 KB
    // across parallel requests (file1 + .bak + global), causing silent Load failed rejections!
    // window.__omniFlushSaves() already awaits all in-flight saves before exiting.
    if (cfg.saveApiUrl) {
      var rawLen = String(data || '').length;
      var bodyObj = {
        op: op,
        path: path,
        data: data || '',
        isBase64: !!isBase64,
        newPath: newPath || ''
      };
      var bodyStr = JSON.stringify(bodyObj);
      var retryDelays = [300, 1500];
      var sendSave = function (attempt) {
        return fetch(cfg.saveApiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: bodyStr
        }).then(function (res) {
          if (!res || !res.ok) {
            throw new Error('HTTP ' + (res ? res.status : 0) + ' saving ' + path);
          }
          var um = loadUnsyncedMap();
          if (um && um[path]) {
            delete um[path];
            saveUnsyncedMap(um);
          }
          notifySaveResult(op, path, rawLen, true, '');
        }).catch(function (err) {
          var em = err && err.message ? err.message : String(err);
          reportClientLog('ERROR', 'SaveFS', 'Failed ' + op + ' ' + path + ' (' + bodyStr.length + 'B, attempt=' + attempt + '): ' + em, '');
          if (attempt < retryDelays.length) {
            return new Promise(function (resolve) {
              setTimeout(function () { resolve(sendSave(attempt + 1)); }, retryDelays[attempt]);
            });
          }
          // All retries failed: stash locally in localStorage so Wi-Fi drops NEVER lose saves!
          var stashed = false;
          if (op === 'writeText' || op === 'writeBase64' || op === 'unlink') {
            var map = loadUnsyncedMap();
            map[path] = { op: op, path: path, data: data || '', isBase64: !!isBase64, newPath: newPath || '', ts: Date.now() };
            stashed = saveUnsyncedMap(map);
          }
          if (stashed && typeof window.__omniShowToast === 'function') {
            window.__omniShowToast('⚠️ Mất Wi-Fi — đã giữ tạm save trên iPhone, tự đồng bộ lại khi có mạng!', 3800, 'warn');
          } else {
            notifySaveResult(op, path, rawLen, false, em);
          }
        });
      };
      try {
        // Strict FIFO serialization prevents MZ/MV rename -> writeText -> unlink races!
        var p = saveQueue.then(function () { return sendSave(0); });
        saveQueue = p.catch(function () {});
        pendingSaves.push(p);
        p.then(function () {
          var idx = pendingSaves.indexOf(p);
          if (idx >= 0) pendingSaves.splice(idx, 1);
        });
      } catch (e) {
        reportClientLog('ERROR', 'SaveFS', 'Sync throw ' + op + ' ' + path + ': ' + e, '');
        notifySaveResult(op, path, rawLen, false, String(e));
      }
      return;
    }

    // 2. Offline iOS native WKWebView Files app persistence (only when no Laptop saveApiUrl!)
    try {
      if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.omniSaveFs) {
        window.webkit.messageHandlers.omniSaveFs.postMessage({
          op: op,
          path: path,
          data: data || '',
          isBase64: !!isBase64,
          newPath: newPath || ''
        });
        notifySaveResult(op, path, String(data || '').length, true, '');
      }
    } catch (e) {
      notifySaveResult(op, path, String(data || '').length, false, String(e));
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
    // Guard decodeAudioData promise rejections so a single quirky .ogg never crashes a map scene
    if (Orig.prototype && typeof Orig.prototype.decodeAudioData === 'function' && !Orig.prototype.decodeAudioData.__omniSafe) {
      var origDecode = Orig.prototype.decodeAudioData;
      Orig.prototype.decodeAudioData = function (buf, okCb, errCb) {
        try {
          var ret = origDecode.call(this, buf, okCb, function (e) {
            if (typeof errCb === 'function') errCb(e);
          });
          if (ret && typeof ret.catch === 'function' && typeof errCb !== 'function') {
            return ret.catch(function (e) {
              reportClientLog('WARN', 'decodeAudioData', (e && e.message) || String(e), '');
              return null;
            });
          }
          return ret;
        } catch (e) {
          if (typeof errCb === 'function') errCb(e);
          return Promise.resolve(null);
        }
      };
      Orig.prototype.decodeAudioData.__omniSafe = true;
    }
  });

  function safeResumeCtx(ctx) {
    if (!ctx || ctx.state === 'running') return;
    try {
      var p = ctx.resume();
      if (p && typeof p.catch === 'function') p.catch(function () {});
    } catch (e) {}
  }

  function unlockIosAudio() {
    for (var i = 0; i < audioContexts.length; i++) {
      safeResumeCtx(audioContexts[i]);
    }
  }
  window.addEventListener('touchstart', unlockIosAudio, { passive: true, capture: true });
  window.addEventListener('pointerdown', unlockIosAudio, { passive: true, capture: true });
  window.addEventListener('click', unlockIosAudio, { passive: true, capture: true });

  // Prevent AbortError / iOS audio-device hiccups from crashing RPG Maker MZ/MV on mobile WebKit
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason;
    var msg = r && (r.message || String(r));
    if ((r && (r.name === 'AbortError' || r.name === 'InvalidStateError')) || (msg && /play\(\)|interrupted|not allowed|audio device|InvalidStateError/i.test(msg))) {
      e.preventDefault();
      return;
    }
    reportClientLog('ERROR', 'unhandledrejection', msg || 'Unknown rejection', (r && r.stack) || '');
  });

  // 2. NW.js Desktop 'fs' / 'path' / 'buffer' / 'events' / 'os' / 'util' / 'process' Emulation
  var omniProcess = {
    platform: 'win32',
    arch: 'x64',
    version: 'v18.17.0',
    versions: { nw: '0.72.0', 'node-webkit': '0.72.0', node: '18.17.0', chromium: '114.0.0.0' },
    argv: [],
    argv0: 'nw',
    pid: 1000,
    browser: true,
    execPath: '/game/index.html',
    mainModule: { filename: '/game/index.html' },
    cwd: function () { return '/game'; },
    env: { LOCALAPPDATA: '/save', APPDATA: '/save', USERPROFILE: '/game', HOME: '/game' },
    on: function () { return omniProcess; },
    once: function () { return omniProcess; },
    off: function () { return omniProcess; },
    removeListener: function () { return omniProcess; },
    exit: function () {},
    stdout: { write: function () {} },
    stderr: { write: function () {} },
    nextTick: function (fn) { var args = Array.prototype.slice.call(arguments, 1); Promise.resolve().then(function () { fn.apply(null, args); }); },
    hrtime: function (prev) { var ms = Date.now(); var s = Math.floor(ms / 1000), ns = (ms % 1000) * 1e6; if (prev) { s -= prev[0]; ns -= prev[1]; if (ns < 0) { s--; ns += 1e9; } } return [s, ns]; },
    memoryUsage: function () { return { rss: 64 * 1048576, heapTotal: 32 * 1048576, heapUsed: 16 * 1048576, external: 0 }; }
  };
  window.process = window.process || omniProcess;
  function exitGameCleanly() {
    try {
      if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.omniNav) {
        window.webkit.messageHandlers.omniNav.postMessage('close');
        return;
      }
    } catch (e) {}
    if (cfg.backUrl) location.href = cfg.backUrl;
  }
  window.nw = window.nw || {
    App: { argv: [], dataPath: '/save', quit: exitGameCleanly },
    Shell: { openExternal: function () {} },
    Clipboard: { get: function () { return { get: function () { return ''; }, set: function () {} }; } },
    Screen: { Init: function () {}, screens: [{ bounds: { x: 0, y: 0, width: 1280, height: 720 } }] },
    Window: { get: function () { return { x: 0, y: 0, width: 1280, height: 720, title: document.title || '', isFullscreen: true, isKioskMode: false, showDevTools: function () {}, enterFullscreen: function () {}, leaveFullscreen: function () {}, maximize: function () {}, unmaximize: function () {}, minimize: function () {}, restore: function () {}, focus: function () {}, blur: function () {}, setAlwaysOnTop: function () {}, setResizable: function () {}, resizeTo: function () {}, moveTo: function () {}, setMinimumSize: function () {}, on: function () {}, once: function () {}, removeListener: function () {}, close: exitGameCleanly }; } }
  };

  // Lightweight Buffer polyfill for RPG Maker MV/MZ plugins (encryption, compression, save converters)
  if (!window.Buffer) {
    var bytesToB64 = function (u) {
      var s = '', CH = 0x8000;
      for (var i = 0; i < u.length; i += CH) s += String.fromCharCode.apply(null, u.subarray(i, i + CH));
      return btoa(s);
    };
    var bytesToHex = function (u) {
      var out = '';
      for (var i = 0; i < u.length; i++) out += ('0' + u[i].toString(16)).slice(-2);
      return out;
    };
    var decorateBuf = function (u) {
      u.__isOmniBuffer = true;
      u.toString = function (enc) {
        var e = String(enc || 'utf8').toLowerCase();
        if (e === 'base64') return bytesToB64(u);
        if (e === 'hex') return bytesToHex(u);
        if (e === 'latin1' || e === 'binary') { var bs = ''; for (var i = 0; i < u.length; i++) bs += String.fromCharCode(u[i]); return bs; }
        return new TextDecoder('utf-8').decode(u);
      };
      u.slice = function (a, b) { return decorateBuf(Uint8Array.prototype.slice.call(u, a, b)); };
      u.copy = function (target, targetStart, start, end) {
        var ts = targetStart || 0, s = start || 0, e = (end === undefined ? u.length : end);
        var n = Math.min(e - s, target.length - ts);
        for (var i = 0; i < n; i++) target[ts + i] = u[s + i];
        return n;
      };
      u.write = function (str, offset, length, enc) {
        var off = typeof offset === 'number' ? offset : 0;
        var bytes = OmniBuffer.from(String(str || ''), enc || 'utf8');
        var max = Math.min(bytes.length, typeof length === 'number' ? length : u.length - off, u.length - off);
        for (var i = 0; i < max; i++) u[off + i] = bytes[i];
        return max;
      };
      return u;
    };
    var OmniBuffer = {
      isBuffer: function (x) { return !!(x && x.__isOmniBuffer); },
      alloc: function (size, fill) {
        var u = new Uint8Array(Math.max(0, size | 0));
        if (fill !== undefined) u.fill(typeof fill === 'number' ? fill : (String(fill).charCodeAt(0) || 0));
        return decorateBuf(u);
      },
      allocUnsafe: function (size) { return OmniBuffer.alloc(size); },
      from: function (input, enc) {
        if (input instanceof Uint8Array) return decorateBuf(new Uint8Array(input));
        if (input instanceof ArrayBuffer) return decorateBuf(new Uint8Array(input.slice(0)));
        if (Array.isArray(input)) return decorateBuf(new Uint8Array(input));
        var s = String(input || '');
        var e = String(enc || 'utf8').toLowerCase();
        if (e === 'base64') {
          var bin = atob(s), u1 = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) u1[i] = bin.charCodeAt(i);
          return decorateBuf(u1);
        }
        if (e === 'hex') {
          var clean = s.replace(/[^0-9a-f]/gi, ''), u2 = new Uint8Array(Math.floor(clean.length / 2));
          for (var j = 0; j < u2.length; j++) u2[j] = parseInt(clean.substr(j * 2, 2), 16);
          return decorateBuf(u2);
        }
        return decorateBuf(new TextEncoder().encode(s));
      },
      concat: function (list) {
        var total = 0;
        for (var i = 0; i < list.length; i++) total += list[i].length;
        var out = new Uint8Array(total), off = 0;
        for (var k = 0; k < list.length; k++) { out.set(list[k], off); off += list[k].length; }
        return decorateBuf(out);
      },
      byteLength: function (s, enc) { return typeof s === 'string' ? OmniBuffer.from(s, enc).length : (s ? s.byteLength || s.length || 0 : 0); }
    };
    window.Buffer = OmniBuffer;
  }

  // Lightweight EventEmitter for plugins using require('events')
  function OmniEventEmitter() { this._ev = Object.create(null); }
  OmniEventEmitter.prototype.on = function (t, fn) { (this._ev[t] = this._ev[t] || []).push(fn); return this; };
  OmniEventEmitter.prototype.addListener = OmniEventEmitter.prototype.on;
  OmniEventEmitter.prototype.once = function (t, fn) { var self = this; var w = function () { self.removeListener(t, w); fn.apply(this, arguments); }; w._orig = fn; return this.on(t, w); };
  OmniEventEmitter.prototype.off = function (t, fn) { return this.removeListener(t, fn); };
  OmniEventEmitter.prototype.removeListener = function (t, fn) { var l = this._ev[t]; if (!l) return this; this._ev[t] = l.filter(function (f) { return f !== fn && f._orig !== fn; }); return this; };
  OmniEventEmitter.prototype.removeAllListeners = function (t) { if (t) delete this._ev[t]; else this._ev = Object.create(null); return this; };
  OmniEventEmitter.prototype.emit = function (t) { var l = this._ev[t]; if (!l || !l.length) return false; var args = Array.prototype.slice.call(arguments, 1); l.slice().forEach(function (f) { try { f.apply(null, args); } catch (e) {} }); return true; };
  OmniEventEmitter.prototype.listeners = function (t) { return (this._ev[t] || []).slice(); };
  OmniEventEmitter.EventEmitter = OmniEventEmitter;

  var pathMod = {
    sep: '/',
    delimiter: ';',
    isAbsolute: function (p) { return /^([a-zA-Z]:[\\/]|\/)/.test(String(p || '')); },
    dirname: function (p) { p = String(p || '').replace(/\\/g, '/').replace(/\/+$/, ''); var i = p.lastIndexOf('/'); return i < 0 ? '.' : (i === 0 ? '/' : p.slice(0, i)); },
    basename: function (p, ext) { p = String(p || '').replace(/\\/g, '/'); var b = p.slice(p.lastIndexOf('/') + 1); return ext && b.endsWith(ext) ? b.slice(0, -ext.length) : b; },
    extname: function (p) { var b = pathMod.basename(p); var i = b.lastIndexOf('.'); return i <= 0 ? '' : b.slice(i); },
    parse: function (p) { var ext = pathMod.extname(p), base = pathMod.basename(p); return { root: pathMod.isAbsolute(p) ? '/' : '', dir: pathMod.dirname(p), base: base, ext: ext, name: ext ? base.slice(0, -ext.length) : base }; },
    format: function (o) { return o ? pathMod.join(o.dir || o.root || '', o.base || ((o.name || '') + (o.ext || ''))) : ''; },
    relative: function (from, to) { var a = pathMod.normalize(from).split('/').filter(Boolean), b = pathMod.normalize(to).split('/').filter(Boolean); while (a.length && b.length && a[0] === b[0]) { a.shift(); b.shift(); } return a.map(function () { return '..'; }).concat(b).join('/') || '.'; },
    join: function () { var pts = []; for (var i = 0; i < arguments.length; i++) { var s = String(arguments[i] || '').replace(/\\/g, '/'); if (s) pts.push(s); } return pathMod.normalize(pts.join('/')); },
    resolve: function () { return pathMod.join.apply(null, arguments); },
    normalize: function (p) { p = String(p || '').replace(/\\/g, '/'); var l = p.startsWith('/') ? '/' : '', segs = p.split('/'), out = []; for (var i = 0; i < segs.length; i++) { var s = segs[i]; if (!s || s === '.') continue; if (s === '..') out.pop(); else out.push(s); } return l + out.join('/'); }
  };

  var xhrAssetCache = Object.create(null);
  function isSaveLikePath(p) {
    var s = normRel(p).toLowerCase();
    return s === 'save' || s.indexOf('save/') === 0;
  }
  function readGameAssetSync(p) {
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return null;
    if (isSaveLikePath(p)) return null;
    var rel = normRel(p).replace(/^www\//i, '');
    if (!rel) return null;
    if (rel in xhrAssetCache) return xhrAssetCache[rel];
    try {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', rel, false);
      xhr.send(null);
      if (xhr.status >= 200 && xhr.status < 300) {
        xhrAssetCache[rel] = xhr.responseText;
        return xhr.responseText;
      }
    } catch (e) {}
    xhrAssetCache[rel] = null;
    return null;
  }

  var fsMod = {
    constants: { F_OK: 0, R_OK: 4, W_OK: 2, X_OK: 1 },
    existsSync: function (p) {
      if (OmniSaveFs.exists(p)) return true;
      if (!isSaveLikePath(p) && readGameAssetSync(p) !== null) return true;
      return false;
    },
    mkdirSync: function (p) { OmniSaveFs.mkdir(p); },
    rmdirSync: function () {},
    rmSync: function (p) { OmniSaveFs.unlink(p); },
    chmodSync: function () {},
    realpathSync: function (p) { return pathMod.normalize(p); },
    accessSync: function (p) { if (!fsMod.existsSync(p)) throw new Error('ENOENT: ' + p); },
    readdirSync: function (p) { var r = OmniSaveFs.list(p); return r ? String(r).split('\n').filter(Boolean) : []; },
    statSync: function (p) {
      var r = OmniSaveFs.stat(p);
      if (!r && !isSaveLikePath(p)) {
        var assetTxt = readGameAssetSync(p);
        if (assetTxt !== null) return { size: assetTxt.length, mtime: new Date(), isDirectory: function () { return false; }, isFile: function () { return true; } };
      }
      if (!r) throw new Error('ENOENT: ' + p);
      var st = JSON.parse(r);
      return { size: st.s || 0, mtime: new Date(st.m || Date.now()), isDirectory: function () { return !!st.d; }, isFile: function () { return !st.d; } };
    },
    lstatSync: function (p) { return fsMod.statSync(p); },
    readFileSync: function (p, opts) {
      var enc = typeof opts === 'string' ? opts : (opts && opts.encoding);
      if (enc === 'utf8' || enc === 'utf-8' || /\.(rpgsave|rmmzsave|sav|json|txt)$/i.test(String(p))) {
        var t = OmniSaveFs.readText(p);
        if (t !== null) return t;
      }
      var b64 = OmniSaveFs.readBase64(p);
      if (b64 !== null) {
        var bin = atob(b64), u = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        u.toString = function (e) { return (!e || e === 'utf8' || e === 'utf-8') ? new TextDecoder('utf-8').decode(u) : (e === 'base64' ? b64 : new TextDecoder().decode(u)); };
        return u;
      }
      if (!isSaveLikePath(p)) {
        var fallback = readGameAssetSync(p);
        if (fallback !== null) {
          return (enc === 'utf8' || enc === 'utf-8' || /\.(json|txt|xml|csv|js)$/i.test(String(p)))
            ? fallback
            : window.Buffer.from(fallback, 'utf8');
        }
      }
      throw new Error('ENOENT: ' + p);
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
    appendFileSync: function (p, data) {
      var prev = '';
      try { prev = OmniSaveFs.readText(p) || ''; } catch (e) {}
      fsMod.writeFileSync(p, prev + String(data || ''));
    },
    copyFileSync: function (src, dst) { fsMod.writeFileSync(dst, fsMod.readFileSync(src)); },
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

  function makeTypedNoop(sig) {
    var s = String(sig || '').trim();
    if (/^(?:const\s+)?(?:char|wchar_t)\s*\*|^str(?:ing)?\b/i.test(s)) return function () { return ''; };
    if (/^bool\b/i.test(s)) {
      if (/(?:SteamAPI_Init|Subscribed|AppInstalled|DlcInstalled)/i.test(s) && !/(?:RestartApp|Banned|Overlay|LowViolence|FreeWeekend|FamilySharing)/i.test(s)) {
        return function () { return true; };
      }
      return function () { return false; };
    }
    if (/^void\b/i.test(s)) return function () { return undefined; };
    return function () { return 0; };
  }

  function makeKoffiStub() {
    var noopType = function () { return {}; };
    var makeFunc = function (a, b) {
      var sig = (typeof b === 'string' && typeof a === 'string' && a.indexOf(' ') < 0) ? b : a;
      return makeTypedNoop(sig);
    };
    var libObj = { func: makeFunc, stdcall: makeFunc, cdecl: makeFunc, unload: function () {} };
    return {
      struct: noopType,
      union: noopType,
      opaque: noopType,
      pointer: noopType,
      array: noopType,
      alias: noopType,
      proto: noopType,
      out: function (t) { return t || {}; },
      inout: function (t) { return t || {}; },
      alloc: function () { return {}; },
      free: function () {},
      decode: function () { return {}; },
      encode: function () {},
      introspect: function () { return {}; },
      sizeof: function () { return 0; },
      load: function () { return libObj; }
    };
  }

  function makeNoopProxy() {
    var target = function () { return 0; };
    var handler = {
      get: function (_t, prop) {
        if (prop === 'then') return undefined;
        if (prop === '__esModule') return false;
        if (prop === 'default') return proxy;
        if (prop === 'toString') return function () { return ''; };
        if (prop === 'valueOf') return function () { return 0; };
        if (prop === Symbol.toPrimitive) return function (hint) { return hint === 'string' ? '' : 0; };
        return proxy;
      },
      apply: function () { return 0; },
      construct: function () { return proxy; }
    };
    var proxy = new Proxy(target, handler);
    return proxy;
  }

  var stubbedModules = Object.create(null);
  var origRequire = window.require;
  var omniRequire = function (name) {
    if (name === 'fs' || name === 'node:fs' || name === 'fs-extra') return fsMod;
    if (name === 'fs/promises' || name === 'node:fs/promises') return fsMod.promises;
    if (name === 'path' || name === 'node:path') return pathMod;
    if (name === 'nw.gui' || name === 'nw') return window.nw;
    if (name === 'buffer' || name === 'node:buffer') return { Buffer: window.Buffer };
    if (name === 'events' || name === 'node:events') return OmniEventEmitter;
    if (name === 'util' || name === 'node:util') return {
      promisify: function (fn) { return function () { var a = arguments; return new Promise(function (res, rej) { var arr = Array.prototype.slice.call(a); arr.push(function (e, v) { if (e) rej(e); else res(v); }); fn.apply(null, arr); }); }; },
      inherits: function (ctor, sup) { ctor.super_ = sup; ctor.prototype = Object.create(sup.prototype, { constructor: { value: ctor, enumerable: false, writable: true, configurable: true } }); },
      format: function () { return Array.prototype.slice.call(arguments).join(' '); },
      inspect: function (x) { try { return JSON.stringify(x); } catch (e) { return String(x); } }
    };
    if (name === 'os' || name === 'node:os') return {
      platform: function () { return 'win32'; },
      arch: function () { return 'x64'; },
      type: function () { return 'Windows_NT'; },
      release: function () { return '10.0.22621'; },
      homedir: function () { return '/game'; },
      tmpdir: function () { return '/save'; },
      cpus: function () { return [{ model: 'Apple' }]; },
      totalmem: function () { return 4 * 1073741824; },
      freemem: function () { return 2 * 1073741824; },
      EOL: '\n'
    };
    if (name === 'koffi') {
      if (!stubbedModules[name]) {
        stubbedModules[name] = true;
        reportClientLog('WARN', 'omniRequire', 'Stubbed desktop FFI module: ' + name, '');
      }
      return makeKoffiStub();
    }
    if (origRequire) return origRequire(name);
    var nm = String(name || '');
    if (nm && nm[0] !== '.') {
      if (!stubbedModules[nm]) {
        stubbedModules[nm] = true;
        reportClientLog('WARN', 'omniRequire', 'Stubbed unsupported desktop module: ' + nm, '');
      }
      return makeNoopProxy();
    }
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

  function hasRpgmvHeader(buf) {
    if (!buf || buf.byteLength < 16) return false;
    var u = buf instanceof ArrayBuffer ? new Uint8Array(buf, 0, 8) : new Uint8Array(buf.buffer || buf, buf.byteOffset || 0, 8);
    return u[0] === 0x52 && u[1] === 0x50 && u[2] === 0x47 && u[3] === 0x4D && u[4] === 0x56 && u[5] === 0x00 && u[6] === 0x00 && u[7] === 0x00;
  }

  function wrapDecryptFn(origFn) {
    var wrapped = function (source) {
      if (!hasRpgmvHeader(source)) return source;
      try { return origFn.apply(this, arguments); }
      catch (e) {
        var msg = (e && e.message) || String(e);
        if (/header/i.test(msg)) return source;
        throw e;
      }
    };
    wrapped.__omniSafeDecrypt = true;
    return wrapped;
  }

  function makeDummyTrackEntry(trackIndex, animName, loop) {
    return {
      trackIndex: trackIndex || 0,
      animation: { name: String(animName || ''), duration: 0 },
      loop: !!loop,
      timeScale: 1,
      alpha: 1,
      plainAlpha: 1,
      trackTime: 0,
      trackEnd: 0,
      animationStart: 0,
      animationEnd: 0,
      animationLast: 0,
      nextAnimationLast: 0,
      delay: 0,
      mixTime: 0,
      mixDuration: 0,
      next: null,
      mixingFrom: null,
      isComplete: function () { return true; },
      listener: null
    };
  }

  function makeDummySpineProxy() {
    var proxy;
    var base = {
      timeScale: 1,
      alpha: 1,
      scale: { x: 1, y: 1, set: function () {} },
      setAnimation: function (ti, name, loop) { return makeDummyTrackEntry(ti, name, loop); },
      addAnimation: function (ti, name, loop) { return makeDummyTrackEntry(ti, name, loop); },
      clearTrack: function () { return proxy; },
      clearTracks: function () { return proxy; },
      setSkin: function () { return proxy; },
      setSkinByName: function () { return proxy; },
      setAttachment: function () { return proxy; },
      setToSetupPose: function () { return proxy; },
      setMix: function () { return proxy; },
      setSlotsToSetupPose: function () { return proxy; },
      setBonesToSetupPose: function () { return proxy; },
      update: function () { return proxy; },
      state: {
        setAnimation: function (ti, name, loop) { return makeDummyTrackEntry(ti, name, loop); },
        addAnimation: function (ti, name, loop) { return makeDummyTrackEntry(ti, name, loop); },
        clearTrack: function () {},
        clearTracks: function () {},
        addListener: function () {},
        removeListener: function () {},
        timeScale: 1
      }
    };
    proxy = base;
    if (typeof Proxy !== 'function') return base;
    var fn = function () { return proxy; };
    proxy = new Proxy(fn, {
      get: function (_t, prop) {
        if (prop === Symbol.toPrimitive) return function () { return 0; };
        if (prop === 'toString') return function () { return ''; };
        if (prop === 'valueOf') return function () { return 0; };
        if (prop === 'then') return undefined;
        if (prop in base) return base[prop];
        return proxy;
      },
      set: function (_t, prop, val) {
        try { base[prop] = val; } catch (e) {}
        return true;
      },
      apply: function () { return proxy; }
    });
    return proxy;
  }

  function isRecoverablePluginError(err) {
    var msg = (err && err.message) || String(err || '');
    var stk = (err && err.stack) || '';
    return /_spine|picture.*spine|picturespine|animation not found|skin not found|attachment not found|slot not found|live2d|steamworks|koffi|greenworks|failed to start the audio device/i.test(msg + '\n' + stk);
  }

  function wrapSpineAnimProto(proto, methodName) {
    if (!proto || typeof proto[methodName] !== 'function' || proto[methodName].__omniSafeSpine) return;
    var orig = proto[methodName];
    var wrapped = function () {
      try {
        return orig.apply(this, arguments);
      } catch (e) {
        var msg = (e && e.message) || String(e);
        if (/animation not found/i.test(msg)) {
          reportClientLog('WARN', 'Spine.' + methodName, msg, '');
          return makeDummyTrackEntry(arguments[0], arguments[1], arguments[2]);
        }
        throw e;
      }
    };
    wrapped.__omniSafeSpine = true;
    proto[methodName] = wrapped;
  }

  function wrapSpineSkeletonMethod(proto, methodName) {
    if (!proto || typeof proto[methodName] !== 'function' || proto[methodName].__omniSafeSpine) return;
    var orig = proto[methodName];
    var wrapped = function () {
      try {
        return orig.apply(this, arguments);
      } catch (e) {
        var msg = (e && e.message) || String(e);
        if (/skin not found|attachment not found|slot not found|not found/i.test(msg)) {
          reportClientLog('WARN', 'Spine.' + methodName, msg, '');
          return null;
        }
        throw e;
      }
    };
    wrapped.__omniSafeSpine = true;
    proto[methodName] = wrapped;
  }

  function wrapSpineGetter(proto, methodName, tag) {
    if (!proto || typeof proto[methodName] !== 'function' || proto[methodName].__omniSafeSpine) return;
    var orig = proto[methodName];
    var wrapped = function () {
      try {
        return orig.apply(this, arguments);
      } catch (e) {
        var msg = (e && e.message) || String(e);
        if (/null is not an object|undefined is not an object|cannot read propert|_spine/i.test(msg)) {
          reportClientLog('WARN', tag, msg, (e && e.stack) || '');
          return makeDummySpineProxy();
        }
        throw e;
      }
    };
    wrapped.__omniSafeSpine = true;
    proto[methodName] = wrapped;
  }

  function wrapRecoverableCall(proto, methodName, tag, fallbackReturn) {
    if (!proto || typeof proto[methodName] !== 'function' || proto[methodName].__omniSafeCmd) return;
    var orig = proto[methodName];
    var wrapped = function () {
      try {
        return orig.apply(this, arguments);
      } catch (e) {
        if (isRecoverablePluginError(e)) {
          reportClientLog('WARN', tag, (e && e.message) || String(e), (e && e.stack) || '');
          return fallbackReturn;
        }
        throw e;
      }
    };
    wrapped.__omniSafeCmd = true;
    proto[methodName] = wrapped;
  }

  function patchSpineGuards() {
    var sp = window.PIXI && window.PIXI.spine;
    if (sp) {
      var coreProto = sp.core && sp.core.AnimationState && sp.core.AnimationState.prototype;
      var legacyProto = sp.AnimationState && sp.AnimationState.prototype;
      [coreProto, legacyProto].forEach(function (p) {
        if (!p) return;
        wrapSpineAnimProto(p, 'setAnimation');
        wrapSpineAnimProto(p, 'addAnimation');
      });
      var skelCore = sp.core && sp.core.Skeleton && sp.core.Skeleton.prototype;
      var skelLegacy = sp.Skeleton && sp.Skeleton.prototype;
      [skelCore, skelLegacy].forEach(function (p) {
        if (!p) return;
        wrapSpineSkeletonMethod(p, 'setSkinByName');
        wrapSpineSkeletonMethod(p, 'setAttachment');
      });
    }
    if (window.Game_Screen && window.Game_Screen.prototype) {
      wrapSpineGetter(window.Game_Screen.prototype, 'spine', 'Game_Screen.spine');
    }
    if (window.Game_Interpreter && window.Game_Interpreter.prototype) {
      wrapSpineGetter(window.Game_Interpreter.prototype, 'spine', 'Game_Interpreter.spine');
      wrapRecoverableCall(window.Game_Interpreter.prototype, 'command355', 'Interpreter.command355', true);
      wrapRecoverableCall(window.Game_Interpreter.prototype, 'pluginCommand', 'Interpreter.pluginCommand', undefined);
    }
    if (window.PluginManager) {
      wrapRecoverableCall(window.PluginManager, 'callCommand', 'PluginManager.callCommand', undefined);
    }
  }

  function patchRpgMakerSaves() {
    patchSpineGuards();
    // Shield corrupt config.rpgsave/.rmmzsave from crashing title boot
    if (window.ConfigManager && typeof ConfigManager.load === 'function' && !ConfigManager.load.__omniSafeConfig) {
      var origCfgLoad = ConfigManager.load;
      var safeCfgLoad = function () {
        try {
          return origCfgLoad.apply(this, arguments);
        } catch (e) {
          reportClientLog('WARN', 'ConfigManager.load', (e && e.message) || String(e), '');
          try { if (typeof ConfigManager.applyData === 'function') ConfigManager.applyData({}); } catch (e2) {}
        }
      };
      safeCfgLoad.__omniSafeConfig = true;
      ConfigManager.load = safeCfgLoad;
    }
    // Patch MV Decrypter & MZ Utils so fallback unencrypted/silent audio never triggers "Error: Header is wrong"!
    if (window.Decrypter && typeof Decrypter.decryptArrayBuffer === 'function' && !Decrypter.decryptArrayBuffer.__omniSafeDecrypt) {
      Decrypter.decryptArrayBuffer = wrapDecryptFn(Decrypter.decryptArrayBuffer);
    }
    if (window.Utils && typeof Utils.decryptArrayBuffer === 'function' && !Utils.decryptArrayBuffer.__omniSafeDecrypt) {
      Utils.decryptArrayBuffer = wrapDecryptFn(Utils.decryptArrayBuffer);
    }
    // Also hook RPG Maker error reporters so jump-to-title / launch crashes appear in omniplay_debug.log!
    if (window.SceneManager && typeof SceneManager.catchException === 'function' && !SceneManager.catchException.__omniLogged) {
      var origCE = SceneManager.catchException;
      SceneManager.catchException = function (e) {
        reportClientLog('ERROR', 'SceneManager.catchException', (e && e.message) || String(e), (e && e.stack) || '');
        return origCE.apply(this, arguments);
      };
      SceneManager.catchException.__omniLogged = true;
    }
    if (window.Graphics && typeof Graphics.printError === 'function' && !Graphics.printError.__omniLogged) {
      var origPE = Graphics.printError;
      Graphics.printError = function (name, message) {
        reportClientLog('ERROR', 'Graphics.printError', String(name || '') + ': ' + String(message || ''), '');
        return origPE.apply(this, arguments);
      };
      Graphics.printError.__omniLogged = true;
    }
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
    // Zero-overhead fast path at normal 1x speed for silky smooth 60 FPS!
    if (gameSpeed === 1.0) return origRAF(cb);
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
    collectOfflineAudioContexts().forEach(safeResumeCtx);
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
  var resyncRunning = false;
  function flushUnsyncedSaves() {
    if (!cfg.saveApiUrl || resyncRunning) return Promise.resolve(0);
    var map = loadUnsyncedMap();
    var keys = Object.keys(map);
    if (!keys.length) return Promise.resolve(0);
    resyncRunning = true;
    var synced = 0;
    return Promise.all(keys.map(function (k) {
      var item = map[k];
      if (!item) { delete map[k]; return Promise.resolve(); }
      return fetch(cfg.saveApiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          op: item.op,
          path: item.path || k,
          data: item.data || '',
          isBase64: !!item.isBase64,
          newPath: item.newPath || ''
        })
      }).then(function (res) {
        if (res && res.ok) {
          delete map[k];
          synced++;
        }
      }).catch(function () {});
    })).then(function () {
      saveUnsyncedMap(map);
      resyncRunning = false;
      if (synced > 0 && typeof window.__omniShowToast === 'function') {
        window.__omniShowToast('☁️ Đã tự đồng bộ lại ' + synced + ' file save về Laptop!', 2600, 'ok');
      }
      return synced;
    }).catch(function () {
      resyncRunning = false;
      return synced;
    });
  }
  window.__omniResyncSaves = flushUnsyncedSaves;
  window.addEventListener('online', function () { flushUnsyncedSaves(); });
  if (cfg.saveApiUrl) {
    setTimeout(flushUnsyncedSaves, 1200);
  }

  if (typeof window.__omniAppForeground !== 'function') {
    window.__omniAppForeground = function () {
      resumeOfflineAudio();
      flushUnsyncedSaves();
      setTimeout(resumeOfflineAudio, 200);
    };
  }
  // Keep guarding late-loaded plugins (e.g., PictureSpine.js) after StorageManager is patched
  var spineWatchCount = 0;
  var spineWatchT = setInterval(function () {
    patchSpineGuards();
    spineWatchCount++;
    if (spineWatchCount >= 20) clearInterval(spineWatchT);
  }, 500);

  // Prevent permanent black-screen on iOS WebKit WebGL context loss after app switch
  document.addEventListener('webglcontextlost', function (e) {
    try { if (e && typeof e.preventDefault === 'function') e.preventDefault(); } catch (err) {}
    reportClientLog('WARN', 'WebGL.contextLost', 'WebGL context lost — requested auto-restore', '');
  }, true);

  // Prevent unsupported .webm cutscenes from soft-locking RPG Maker MV/MZ on iOS Safari
  document.addEventListener('error', function (e) {
    try {
      var el = e && e.target;
      if (!el || String(el.tagName || '').toUpperCase() !== 'VIDEO') return;
      var src = el.currentSrc || el.src || '(video)';
      reportClientLog('WARN', 'Video.unsupported', 'Video failed on iOS, skipping: ' + src, '');
      if (window.Graphics && typeof Graphics._onVideoEnd === 'function') Graphics._onVideoEnd();
      if (window.Video && typeof Video._onEnd === 'function') Video._onEnd();
    } catch (err) {}
  }, true);

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) window.__omniAppBackground();
    else window.__omniAppForeground();
  });
})();
