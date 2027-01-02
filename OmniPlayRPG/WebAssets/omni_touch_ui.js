/*
 * OmniPlay iOS Touch Controls, Joystick / 4-Button D-Pad Switcher, Pro Virtual Mouse,
 * Force-Landscape 90° Rotation (works even with iPhone Portrait Lock ON!), Fullscreen & Cheat Launcher.
 * Designed specifically for iPhone / iPad Safari & WKWebView (with iOS Safe Area insets).
 */
(function () {
  'use strict';
  if (window.__omniTouchUiLoaded) return;
  window.__omniTouchUiLoaded = true;

  var cfg = window.__OMNI_CONFIG || {};
  var dpadStyle = localStorage.getItem('omni_ios_dpad') || 'DPAD'; // 'DPAD' or 'JOYSTICK'
  var padVisible = localStorage.getItem('omni_ios_pad_vis') !== '0';
  var mouseVisible = false;
  var barCollapsed = false;
  var isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
  var isTouchMobile = isIOS || /Android/i.test(navigator.userAgent || '') || ('ontouchstart' in window && Math.min(screen.width || 9999, screen.height || 9999) <= 900);
  var rotMode = isTouchMobile ? 90 : 0; // Auto-landscape on mobile game launch (even with Portrait Lock ON!)
  var fullMode = false;
  var speeds = [1, 1.5, 2, 3, 5, 0.5];
  var speedIdx = 0;

  function getRawViewport() {
    var vv = window.visualViewport;
    var w = (vv && vv.width) ? Math.round(vv.width) : (window.innerWidth || document.documentElement.clientWidth || 390);
    var h = (vv && vv.height) ? Math.round(vv.height) : (window.innerHeight || document.documentElement.clientHeight || 760);
    return { w: Math.max(1, w), h: Math.max(1, h) };
  }

  function activeCssRot() {
    if (rotMode === 0) return 0;
    var v = getRawViewport();
    // Only apply CSS rotation when viewport is still physically Portrait (iPhone Portrait Lock ON)
    return (v.h > v.w) ? rotMode : 0;
  }

  window.__omniStageSize = function () {
    var v = getRawViewport();
    var r = activeCssRot();
    return r === 0 ? { w: v.w, h: v.h, rot: 0 } : { w: v.h, h: v.w, rot: r };
  };

  var safeProbe = null;
  function readRawSafeArea() {
    try {
      if (!safeProbe && document.body) {
        safeProbe = document.createElement('div');
        safeProbe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
        document.body.appendChild(safeProbe);
      }
      if (safeProbe) {
        var cs = getComputedStyle(safeProbe);
        return {
          t: Math.round(parseFloat(cs.paddingTop) || 0),
          r: Math.round(parseFloat(cs.paddingRight) || 0),
          b: Math.round(parseFloat(cs.paddingBottom) || 0),
          l: Math.round(parseFloat(cs.paddingLeft) || 0)
        };
      }
    } catch (e) {}
    return { t: 0, r: 0, b: 0, l: 0 };
  }

  function getStageSafeInsets() {
    var v = getRawViewport();
    var r = activeCssRot();
    var s = readRawSafeArea();
    if (r === 90) {
      // Physical top (iPhone 13 Notch 47pt / Clock / Battery % / Notification Center) is on Stage LEFT!
      return {
        left: Math.max(s.t, isIOS ? 54 : 18),
        right: Math.max(s.b, isIOS ? 24 : 12),
        top: Math.max(s.r, 12),
        bottom: Math.max(s.l, 12)
      };
    }
    if (r === -90) {
      // Physical top (iPhone 13 Notch 47pt / Clock / Battery % / Notification Center) is on Stage RIGHT!
      return {
        right: Math.max(s.t, isIOS ? 54 : 18),
        left: Math.max(s.b, isIOS ? 24 : 12),
        top: Math.max(s.l, 12),
        bottom: Math.max(s.r, 12)
      };
    }
    if (v.w > v.h) {
      // Hardware landscape (iPhone 13: 844×390 with 47pt side notch)
      return {
        top: Math.max(s.t, isIOS ? 20 : 10),
        bottom: Math.max(s.b, isIOS ? 20 : 10),
        left: Math.max(s.l, isIOS ? 50 : 12),
        right: Math.max(s.r, isIOS ? 50 : 12)
      };
    }
    // Portrait fallback
    return {
      top: Math.max(s.t, isIOS ? 56 : 12),
      bottom: Math.max(s.b, isIOS ? 26 : 12),
      left: Math.max(s.l, 12),
      right: Math.max(s.r, 12)
    };
  }
  window.__omniSafeInsets = getStageSafeInsets;

  // Compact edge insets specifically for bottom virtual controls (D-Pad, Z/X/Space/Shift & side custom buttons)
  // so controls hug the outer black side bars on wide iPhone 13 screens instead of crowding the 4:3 game box!
  function getControlEdgeInsets() {
    var v = getRawViewport();
    var r = activeCssRot();
    var s = readRawSafeArea();
    if (r === 90 || r === -90) {
      return {
        left: isIOS ? 14 : 8,
        right: isIOS ? 14 : 8,
        top: 12,
        bottom: 10
      };
    }
    if (v.w > v.h) {
      return {
        left: isIOS ? 12 : 8,
        right: isIOS ? 12 : 8,
        top: Math.max(s.t, isIOS ? 12 : 8),
        bottom: isIOS ? 12 : 8
      };
    }
    return {
      left: 10,
      right: 10,
      top: Math.max(s.t, isIOS ? 48 : 12),
      bottom: Math.max(s.b, isIOS ? 18 : 10)
    };
  }

  window.__omniToStage = function (clientX, clientY) {
    var v = getRawViewport();
    var r = activeCssRot();
    if (r === 90) return { x: clientY, y: v.w - clientX, w: v.h, h: v.w, rot: 90 };
    if (r === -90) return { x: v.h - clientY, y: clientX, w: v.h, h: v.w, rot: -90 };
    return { x: clientX, y: clientY, w: v.w, h: v.h, rot: 0 };
  };

  window.__omniToStageDelta = function (dx, dy) {
    var r = activeCssRot();
    if (r === 90) return { dx: dy, dy: -dx };
    if (r === -90) return { dx: -dy, dy: dx };
    return { dx: dx, dy: dy };
  };

  var hapticEnabled = localStorage.getItem('omni_ios_haptic') !== '0';
  function triggerHaptic(style) {
    if (!hapticEnabled) return;
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.omniNav) {
      try { window.webkit.messageHandlers.omniNav.postMessage(style === 'med' ? 'haptic_med' : 'haptic_light'); } catch (e) {}
    } else if (navigator && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(style === 'med' ? 14 : 8); } catch (e) {}
    }
  }

  var activeKeySources = {};
  var activeKeyMeta = {};
  function sendKey(code, key, keyCode, down) {
    if (typeof window.__omniRemoteKey === 'function') {
      window.__omniRemoteKey(code, key, keyCode, down);
    } else if (typeof window.__omniKey === 'function') {
      window.__omniKey(code, key, keyCode, down);
    }
  }
  function sendKeySource(sourceId, code, key, keyCode, down) {
    if (!code) { sendKey(code, key, keyCode, down); return; }
    var set = activeKeySources[code];
    if (down) {
      if (!set) { set = {}; activeKeySources[code] = set; }
      var wasEmpty = Object.keys(set).length === 0;
      set[sourceId] = true;
      activeKeyMeta[code] = { key: key, keyCode: keyCode };
      if (wasEmpty) sendKey(code, key, keyCode, true);
    } else if (set && set[sourceId]) {
      delete set[sourceId];
      if (Object.keys(set).length === 0) {
        delete activeKeySources[code];
        sendKey(code, key, keyCode, false);
      }
    }
  }
  function releaseSourcePrefix(prefix) {
    Object.keys(activeKeySources).forEach(function (code) {
      var set = activeKeySources[code];
      if (!set) return;
      Object.keys(set).forEach(function (sid) {
        if (sid === prefix || sid.indexOf(prefix) === 0) {
          var meta = activeKeyMeta[code] || { key: '', keyCode: 0 };
          sendKeySource(sid, code, meta.key, meta.keyCode, false);
        }
      });
    });
  }
  function releaseAllHeldKeys() {
    Object.keys(activeKeySources).forEach(function (code) {
      var set = activeKeySources[code];
      if (!set) return;
      Object.keys(set).forEach(function (sid) {
        var meta = activeKeyMeta[code] || { key: '', keyCode: 0 };
        sendKeySource(sid, code, meta.key, meta.keyCode, false);
      });
    });
  }

  function isScrollSkipTarget(el) {
    if (!el || !el.closest) return false;
    return !!el.closest('input[type="range"],select,textarea,input[type="text"],input[type="number"]');
  }

  function bindStageScroll(scrollEl) {
    if (!scrollEl || scrollEl.__omniScrollBound) return;
    scrollEl.__omniScrollBound = true;
    var activeId = null, lx = 0, ly = 0, totalDy = 0, scrolling = false;
    var lastVy = 0, lastT = 0, rafId = 0;

    function stopMomentum() {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    }
    function startMomentum(v0) {
      stopMomentum();
      var v = Math.max(-2.2, Math.min(2.2, v0));
      if (Math.abs(v) < 0.06) return;
      var prev = performance.now();
      function step(now) {
        var dt = Math.min(34, Math.max(8, now - prev));
        prev = now;
        var before = scrollEl.scrollTop;
        scrollEl.scrollTop = before - v * dt;
        v *= Math.pow(0.92, dt / 16);
        if (scrollEl.scrollTop === before || Math.abs(v) < 0.04) { rafId = 0; return; }
        rafId = requestAnimationFrame(step);
      }
      rafId = requestAnimationFrame(step);
    }

    scrollEl.addEventListener('touchstart', function (e) {
      stopMomentum();
      if (activeCssRot() === 0) return;
      if (e.touches.length !== 1) { activeId = null; return; }
      if (isScrollSkipTarget(e.target)) { activeId = null; return; }
      var t = e.touches[0];
      activeId = t.identifier;
      lx = t.clientX;
      ly = t.clientY;
      totalDy = 0;
      scrolling = false;
      lastVy = 0;
      lastT = performance.now();
    }, { passive: true });

    scrollEl.addEventListener('touchmove', function (e) {
      if (activeId === null || activeCssRot() === 0) return;
      var t = null;
      for (var i = 0; i < e.touches.length; i++) {
        if (e.touches[i].identifier === activeId) { t = e.touches[i]; break; }
      }
      if (!t) return;
      var d = window.__omniToStageDelta(t.clientX - lx, t.clientY - ly);
      lx = t.clientX;
      ly = t.clientY;
      var now = performance.now();
      var dt = Math.max(1, now - lastT);
      lastT = now;
      totalDy += d.dy;
      if (!scrolling && Math.abs(totalDy) > 6) {
        scrolling = true;
      }
      if (scrolling) {
        e.preventDefault();
        scrollEl.scrollTop -= d.dy;
        lastVy = (lastVy * 0.4) + ((d.dy / dt) * 0.6);
      }
    }, { passive: false });

    function onEnd() {
      if (scrolling && Math.abs(lastVy) > 0.06) {
        startMomentum(lastVy);
      }
      activeId = null;
      scrolling = false;
    }
    scrollEl.addEventListener('touchend', onEnd, { passive: true });
    scrollEl.addEventListener('touchcancel', function () { activeId = null; scrolling = false; stopMomentum(); }, { passive: true });
  }
  window.__omniBindStageScroll = bindStageScroll;

  function sendMouse(action, nx, ny, button, wheelDeltaY) {
    if (typeof window.__omniRemoteMouse === 'function') {
      window.__omniRemoteMouse(action, nx, ny, button, wheelDeltaY || 0);
    } else if (typeof window.__omniMouseNorm === 'function') {
      window.__omniMouseNorm(action, nx, ny, button, wheelDeltaY || 0);
    }
  }

  function mountUi() {
    if (document.getElementById('omni-ios-ui')) return;
    var st = document.createElement('style');
    st.textContent =
      'html.omni-immersive-fs,html.omni-immersive-fs body{width:100%;height:100%;margin:0;padding:0;overflow:hidden;background:#000}' +
      '#omni-ios-ui{position:fixed;inset:0;pointer-events:none;z-index:2147483640;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;font-family:-apple-system,BlinkMacSystemFont,sans-serif}' +
      '@keyframes omniPopIn{from{opacity:0;transform:scale(.94) translateY(-4px)}to{opacity:1;transform:scale(1) translateY(0)}}' +
      '#omni-ios-bar{position:fixed;z-index:5;top:max(8px,env(safe-area-inset-top));left:max(10px,env(safe-area-inset-left));max-width:calc(100% - 20px);overflow-x:auto;scrollbar-width:none;display:flex;gap:3px;align-items:center;padding:3px 5px;background:rgba(7,10,18,.58);border:1px solid rgba(255,255,255,.16);border-radius:99px;pointer-events:auto;backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);box-shadow:inset 0 1px 0 rgba(255,255,255,.12),0 8px 24px rgba(0,0,0,.42);opacity:.58;transition:opacity .2s ease;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}' +
      '#omni-ios-bar:hover,#omni-ios-bar:active,#omni-ios-bar.active-drag{opacity:.98}' +
      '#omni-ios-bar.collapsed{opacity:.42;touch-action:none;cursor:grab;padding:3px 7px}' +
      '#omni-ios-bar.collapsed:active{cursor:grabbing;opacity:.94}' +
      '#omni-ios-bar::-webkit-scrollbar{display:none}' +
      '#omni-ios-bar button{border:0;border-radius:99px;padding:4px 9px;font-size:11.5px;font-weight:600;color:#f1f5f9;background:rgba(30,41,59,.76);cursor:pointer;white-space:nowrap;flex:0 0 auto;transition:transform .08s ease,background .12s ease}' +
      '#omni-ios-bar button:active{transform:scale(.92)}' +
      '#omni-ios-bar button.on{background:linear-gradient(135deg,#2563eb,#3b82f6);color:#fff;box-shadow:0 0 12px rgba(59,130,246,.48)}' +
      '#omni-ios-bar button.cheat{background:linear-gradient(135deg,#9a3412,#ea580c);color:#fff}' +
      '#omni-ios-bar button.home{background:linear-gradient(135deg,#991b1b,#dc2626);color:#fff}' +
      '#omni-ios-toast{position:fixed;top:max(52px,calc(env(safe-area-inset-top) + 44px));left:50%;transform:translateX(-50%);max-width:min(90%,420px);padding:8px 16px;border-radius:99px;background:rgba(7,10,18,.92);border:1px solid rgba(255,255,255,.16);color:#f8fafc;font-size:12px;font-weight:600;line-height:1.35;text-align:center;z-index:2147483645;pointer-events:auto;display:none;box-shadow:inset 0 1px 0 rgba(255,255,255,.12),0 10px 30px rgba(0,0,0,.55);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);animation:omniPopIn .18s ease}' +
      '#omni-ios-toast.ok{border-color:rgba(52,211,153,.55);background:rgba(6,44,34,.92);color:#d1fae5;box-shadow:inset 0 1px 0 rgba(110,231,183,.25),0 10px 28px rgba(16,185,129,.28)}' +
      '#omni-ios-toast.warn{border-color:rgba(251,191,36,.55);background:rgba(69,26,3,.92);color:#fef3c7;box-shadow:inset 0 1px 0 rgba(252,211,77,.25),0 10px 28px rgba(217,119,6,.28)}' +
      '#omni-ios-pad{position:fixed;inset:0;pointer-events:none;transition:opacity .35s ease}' +
      '#omni-ios-pad.omni-faded{opacity:.24}' +
      '#omni-custom-layer{position:fixed;inset:0;pointer-events:none;z-index:2}' +
      '.omni-left-ctrl{position:fixed;z-index:3;left:max(18px,env(safe-area-inset-left));bottom:max(20px,env(safe-area-inset-bottom));width:136px;height:136px;pointer-events:auto;touch-action:none;opacity:.80;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}' +
      '.omni-dpad-grid{display:grid;grid-template-columns:1fr 1fr 1fr;grid-template-rows:1fr 1fr 1fr;width:100%;height:100%;gap:3px}' +
      '.omni-dpad-btn{background:linear-gradient(180deg,rgba(30,41,59,.62),rgba(15,23,42,.74));backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border:1.5px solid rgba(255,255,255,.22);border-radius:13px;color:rgba(248,250,252,.94);font-size:17px;font-weight:700;display:flex;align-items:center;justify-content:center;box-shadow:inset 0 1px 0 rgba(255,255,255,.16),0 4px 14px rgba(0,0,0,.35);transition:background .08s ease,border-color .08s ease,transform .08s ease}' +
      '.omni-dpad-btn.active{background:linear-gradient(180deg,rgba(59,130,246,.82),rgba(29,78,216,.88));border-color:rgba(191,219,254,.9);box-shadow:0 0 16px rgba(59,130,246,.65);transform:scale(.95)}' +
      '.omni-joy-base{width:100%;height:100%;border-radius:50%;background:radial-gradient(circle,rgba(15,23,42,.38),rgba(9,13,22,.64));backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border:1.5px solid rgba(255,255,255,.24);position:relative;box-shadow:inset 0 0 18px rgba(0,0,0,.42),0 6px 18px rgba(0,0,0,.32)}' +
      '.omni-joy-knob{width:50px;height:50px;border-radius:50%;background:radial-gradient(circle at 32% 28%,rgba(191,219,254,.9),rgba(37,99,235,.88));border:1.5px solid rgba(255,255,255,.6);position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);box-shadow:0 4px 14px rgba(37,99,235,.48)}' +
      '.omni-right-ctrl{position:fixed;z-index:3;right:max(18px,env(safe-area-inset-right));bottom:max(20px,env(safe-area-inset-bottom));display:grid;grid-template-columns:58px 58px;gap:9px;pointer-events:auto;touch-action:none;opacity:.84;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}' +
      '.omni-right-ctrl.vn-mode .omni-act-btn[data-k^="ShiftLeft|"],.omni-right-ctrl.vn-mode .omni-act-btn[data-k^="Space|"]{display:none!important}' +
      '#omni-more-menu{position:fixed;z-index:2147483643;top:52px;left:12px;display:none;grid-template-columns:repeat(2,minmax(118px,1fr));gap:6px;max-width:min(300px,calc(100% - 20px));padding:9px;border-radius:18px;background:rgba(7,10,18,.90);border:1px solid rgba(255,255,255,.16);backdrop-filter:blur(22px);-webkit-backdrop-filter:blur(22px);box-shadow:inset 0 1px 0 rgba(255,255,255,.1),0 16px 38px rgba(0,0,0,.62);pointer-events:auto}' +
      '#omni-more-menu.open{display:grid;animation:omniPopIn .16s ease}' +
      '#omni-more-menu button{border:1px solid rgba(255,255,255,.08);border-radius:12px;padding:9px 10px;font-size:12px;font-weight:600;color:#f1f5f9;background:rgba(30,41,59,.78);cursor:pointer;white-space:nowrap;text-align:left;transition:transform .08s ease,background .12s ease}' +
      '#omni-more-menu button:active{transform:scale(.95)}' +
      '#omni-more-menu button.on{background:linear-gradient(135deg,#2563eb,#4f46e5);border-color:rgba(147,197,253,.45);color:#fff}' +
      '.omni-act-btn{width:58px;height:58px;border-radius:50%;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border:1.5px solid rgba(255,255,255,.26);color:#f8fafc;font-size:11px;font-weight:700;letter-spacing:.2px;display:flex;align-items:center;justify-content:center;text-align:center;box-shadow:inset 0 1.5px 0 rgba(255,255,255,.2),0 5px 14px rgba(0,0,0,.38);transform:scale(var(--btn-sc,1));transition:transform .08s ease,filter .08s ease;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}' +
      '.omni-act-btn.active{transform:scale(calc(var(--btn-sc,1) * .92));filter:brightness(1.3);border-color:rgba(255,255,255,.78);box-shadow:0 0 16px rgba(255,255,255,.4)}' +
      '#omni-ios-mouse{position:fixed;inset:0;display:none;pointer-events:auto;touch-action:none;z-index:1}' +
      '#omni-ios-cursor{position:fixed;display:none;width:24px;height:24px;pointer-events:none;z-index:2147483642;left:50%;top:50%;filter:drop-shadow(0 2px 4px rgba(0,0,0,.65));transition:transform .08s ease}' +
      '#omni-cursor-ring{position:fixed;display:none;width:28px;height:28px;border-radius:50%;pointer-events:none;z-index:2147483641;left:50%;top:50%;transform:translate(-50%,-50%) scale(.4);border:2px solid #34d399;background:rgba(16,185,129,.18);opacity:0;transition:opacity .12s ease,transform .18s ease}' +
      '#omni-cursor-ring.dragging{opacity:1;transform:translate(-50%,-50%) scale(1.05);border-color:#34d399;background:rgba(16,185,129,.22);box-shadow:0 0 14px rgba(52,211,153,.55)}' +
      '#omni-cursor-ring.tap-l{opacity:1;transform:translate(-50%,-50%) scale(1.35);border-color:#60a5fa;background:rgba(59,130,246,.22)}' +
      '#omni-cursor-ring.tap-r{opacity:1;transform:translate(-50%,-50%) scale(1.35);border-color:#c084fc;background:rgba(139,92,246,.22)}' +
      '#omni-ios-mdock{position:fixed;z-index:6;bottom:max(10px,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);display:none;align-items:center;gap:4px;padding:4px 6px;background:rgba(9,13,22,.82);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border:1px solid rgba(255,255,255,.2);border-radius:99px;box-shadow:0 8px 26px rgba(0,0,0,.55);pointer-events:auto;touch-action:none}' +
      '#omni-ios-mdock .mdock-grip{display:inline-flex;align-items:center;justify-content:center;padding:4px 6px;color:#94a3b8;font-size:15px;line-height:1;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none}' +
      '#omni-ios-mdock .mdock-grip:active{cursor:grabbing;color:#f8fafc}' +
      '#omni-ios-mdock.dragging{border-color:rgba(96,165,250,.75);box-shadow:0 0 18px rgba(59,130,246,.45)}' +
      '#omni-ios-mdock button{border:0;border-radius:99px;min-width:36px;height:32px;padding:0 11px;font-size:12px;font-weight:700;color:#f1f5f9;background:rgba(30,41,59,.78);display:inline-flex;align-items:center;justify-content:center;gap:3px;transition:transform .08s ease,background .12s ease}' +
      '#omni-ios-mdock button:active{transform:scale(.92)}' +
      '#omni-ios-mdock button.ml{background:rgba(37,99,235,.72)}' +
      '#omni-ios-mdock button.mr{background:rgba(124,58,237,.72)}' +
      '#omni-ios-mdock button.mdrag.on{background:#059669;color:#fff;box-shadow:0 0 12px rgba(16,185,129,.55)}' +
      '#omni-ios-mdock button.mclose{background:rgba(239,68,68,.26);color:#fca5a5;min-width:30px;padding:0 8px}' +
      '.omni-panel{position:fixed;top:max(54px,calc(env(safe-area-inset-top) + 46px));left:max(10px,env(safe-area-inset-left));width:min(350px,calc(100% - 20px));max-height:calc(100% - 76px);display:none;flex-direction:column;overflow:hidden;padding:0;border-radius:20px;background:rgba(7,10,18,.92);border:1px solid rgba(255,255,255,.16);color:#f1f5f9;font-size:12.5px;z-index:2147483644;pointer-events:auto;touch-action:pan-y;backdrop-filter:blur(22px);-webkit-backdrop-filter:blur(22px);box-shadow:inset 0 1px 0 rgba(255,255,255,.1),0 18px 42px rgba(0,0,0,.66)}' +
      '.omni-panel.open{display:flex;animation:omniPopIn .16s ease}' +
      '.omni-panel h4{margin:0;padding:10px 12px;border-bottom:1px solid rgba(255,255,255,.1);font-size:13px;color:#bfdbfe;display:flex;justify-content:space-between;align-items:center;gap:6px;cursor:grab;touch-action:none;flex:0 0 auto;user-select:none;-webkit-user-select:none;background:linear-gradient(135deg,rgba(30,58,138,.45),rgba(88,28,135,.32))}' +
      '.omni-panel h4:active{cursor:grabbing}' +
      '.omni-panel .op-title{display:inline-flex;align-items:center;gap:5px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.omni-panel .op-grip{color:#64748b;font-size:14px;line-height:1;letter-spacing:-1px}' +
      '.omni-panel .op-hbtns{display:inline-flex;align-items:center;gap:4px;flex:0 0 auto}' +
      '.omni-panel .op-body{flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y;overscroll-behavior:contain;padding:10px 12px 18px;scrollbar-width:thin;scrollbar-color:#475569 transparent}' +
      '.omni-panel .op-body::-webkit-scrollbar{width:5px}' +
      '.omni-panel .op-body::-webkit-scrollbar-thumb{background:#475569;border-radius:4px}' +
      '.omni-panel .op-close{border:0;background:#334155;color:#fff;border-radius:8px;padding:3px 7px;font-size:12px;font-weight:700;cursor:pointer}' +
      '.omni-panel .op-row{display:flex;gap:6px;align-items:center;margin-bottom:8px;flex-wrap:wrap}' +
      '.omni-panel input[type=text]{flex:1;min-width:130px;border:1px solid #475569;border-radius:10px;padding:7px 10px;background:#0f172a;color:#fff;font-size:14px;user-select:text;-webkit-user-select:text}' +
      '.omni-panel input[type=range]{flex:1;accent-color:#3b82f6;touch-action:pan-x;height:6px;border-radius:99px}' +
      '.omni-panel input[type=range]::-webkit-slider-thumb{box-shadow:0 0 8px rgba(59,130,246,.65)}' +
      '.omni-panel .op-btn{border:0;border-radius:10px;padding:7px 10px;background:#1e293b;color:#fff;font-size:12px;font-weight:600;cursor:pointer}' +
      '.omni-panel .op-btn.on,.omni-panel .op-btn.pri{background:#2563eb}' +
      '.omni-panel .op-btn.ok{background:#059669}' +
      '.omni-panel .op-btn.warn{background:#b45309}' +
      '.omni-panel .op-btn.err{background:#b91c1c}' +
      '.omni-panel .op-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:4px}' +
      '.omni-panel .op-lbl{font-size:11.5px;color:#cbd5e1;min-width:86px}' +
      '#omni-edit-banner{position:fixed;top:max(52px,calc(env(safe-area-inset-top) + 44px));left:50%;transform:translateX(-50%);max-width:calc(100% - 16px);overflow-x:auto;display:none;gap:5px;align-items:center;padding:6px 10px;border-radius:16px;background:rgba(5,150,105,.96);border:1px solid #6ee7b7;color:#fff;font-size:12px;font-weight:600;z-index:2147483645;pointer-events:auto;white-space:nowrap}' +
      '#omni-edit-banner button{border:0;border-radius:10px;padding:4px 8px;font-size:11.5px;font-weight:700;color:#fff;background:#0f172a;cursor:pointer;flex:0 0 auto}' +
      '.omni-editing{outline:2px dashed #34d399!important;outline-offset:4px;background:rgba(16,185,129,.16)!important;border-radius:14px}' +
      '.omni-selected{outline:2.5px solid #facc15!important;outline-offset:2px;box-shadow:0 0 12px rgba(250,204,21,.75)!important}' +
      '.omni-cbtn{position:fixed;z-index:2;min-width:50px;height:40px;padding:0 11px;border-radius:20px;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border:1.5px solid rgba(255,255,255,.26);color:#f8fafc;font-size:11.5px;font-weight:700;display:flex;align-items:center;justify-content:center;text-align:center;pointer-events:auto;touch-action:none;box-shadow:inset 0 1px 0 rgba(255,255,255,.16),0 4px 12px rgba(0,0,0,.35);transform-origin:top left;transform:scale(var(--omni-sc,1));-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}' +
      '.omni-cbtn.omni-editing{z-index:4}' +
      '.omni-cbtn.active{transform:scale(calc(var(--omni-sc,1) * .92));filter:brightness(1.28);border-color:#fde047}' +
      '.omni-chip{display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border-radius:12px;font-size:11.5px;font-weight:600;color:#fff;background:#1e293b;border:1px solid rgba(148,163,184,.45)}' +
      '.omni-chip button{border:0;background:transparent;color:#fca5a5;font-weight:800;font-size:12px;padding:0 2px;cursor:pointer}' +
      '.omni-panel select{border:1px solid #475569;border-radius:8px;padding:6px;background:#0f172a;color:#fff;font-size:12px}';
    (document.head || document.documentElement).appendChild(st);

    var root = document.createElement('div');
    root.id = 'omni-ios-ui';
    root.innerHTML =
      '<div id="omni-ios-mouse"></div>' +
      '<div id="omni-cursor-ring"></div>' +
      '<svg id="omni-ios-cursor" viewBox="0 0 24 24"><path d="M2 2 L2 20 L7.5 14.5 L12 22 L15 20.5 L10.5 13 L18 13 Z" fill="#fff" stroke="#0f172a" stroke-width="2" stroke-linejoin="round"/></svg>' +
      '<div id="omni-ios-mdock">' +
        '<span class="mdock-grip" id="om-grip" title="Kéo di chuyển thanh chuột ảo (chạm đúp để về giữa)">⠿</span>' +
        '<button id="om-l" class="ml">L</button>' +
        '<button id="om-drag" class="mdrag">✊ Kéo</button>' +
        '<button id="om-r" class="mr">R</button>' +
        '<button id="om-wu">▲</button>' +
        '<button id="om-wd">▼</button>' +
        '<button id="om-x" class="mclose" title="Đóng chuột ảo">✕</button>' +
      '</div>' +
      '<div id="omni-ios-pad">' +
        '<div id="omni-custom-layer"></div>' +
        '<div class="omni-left-ctrl" id="omni-left-host"></div>' +
        '<div class="omni-right-ctrl">' +
          '<div class="omni-act-btn" data-k="ShiftLeft|Shift|16" data-rpg="ShiftLeft|Shift|16|Shift" data-unity="ShiftLeft|Shift|16|Shift" style="background:linear-gradient(180deg,rgba(139,92,246,.52),rgba(88,28,135,.64))">Shift</div>' +
          '<div class="omni-act-btn" data-k="Space| |32" data-rpg="Space| |32|Space" data-unity="Space| |32|Space" style="background:linear-gradient(180deg,rgba(16,185,129,.52),rgba(6,95,70,.64))">Space</div>' +
          '<div class="omni-act-btn" data-k="Escape|Escape|27" data-rpg="Escape|Escape|27|X / Esc" data-unity="Escape|Escape|27|Esc" style="background:linear-gradient(180deg,rgba(239,68,68,.55),rgba(153,27,27,.66))">X / Esc</div>' +
          '<div class="omni-act-btn" data-k="Enter|Enter|13" data-rpg="Enter|Enter|13|Z / OK" data-unity="KeyE|e|69|E / OK" style="background:linear-gradient(180deg,rgba(59,130,246,.58),rgba(29,78,216,.70))">Z / OK</div>' +
        '</div>' +
      '</div>' +
      '<div id="omni-ios-toast"></div>' +
      '<div id="omni-edit-banner"><span id="oe-label">✋ Chạm nút để chỉnh cỡ / kéo</span><button id="oe-sz-minus">➖</button><span id="oe-sz-val" style="min-width:34px;text-align:center">100%</span><button id="oe-sz-plus">➕</button><button id="oe-reset">↺</button><button id="oe-done" style="background:#1d4ed8">✅ Xong</button></div>' +
      '<div class="omni-panel" id="omni-kbd-panel">' +
        '<h4 data-drag-panel="omni-kbd-panel"><span class="op-title"><span class="op-grip">⠿</span>⌨️ Phím tắt &amp; Nhập chữ</span><span class="op-hbtns"><button class="op-close" id="ok-scr-up" title="Cuộn lên">▲</button><button class="op-close" id="ok-scr-dn" title="Cuộn xuống">▼</button><button class="op-close" id="ok-pos-reset" title="Đặt lại vị trí">⌖</button><button class="op-close" id="ok-close">✕</button></span></h4>' +
        '<div class="op-body">' +
        '<div class="op-row">' +
          '<input id="ok-input" type="text" placeholder="Nhập tên nhân vật / chữ…" autocomplete="off" autocorrect="off" autocapitalize="none">' +
          '<button class="op-btn pri" id="ok-send">Gửi</button>' +
        '</div>' +
        '<div class="op-grid">' +
          '<button class="op-btn" data-tap="F1|F1|112">F1 Cấu hình</button>' +
          '<button class="op-btn" data-tap="F12|F12|123">F12 Reset</button>' +
          '<button class="op-btn" data-tap="F5|F5|116">F5</button>' +
          '<button class="op-btn" id="ok-alt-enter">Alt+Enter</button>' +
          '<button class="op-btn" id="ok-ctrl-hold">Ctrl (Bỏ thoại)</button>' +
          '<button class="op-btn" data-tap="Tab|Tab|9">Tab</button>' +
          '<button class="op-btn" data-tap="KeyQ|q|81">Q / L</button>' +
          '<button class="op-btn" data-tap="KeyW|w|87">W / R</button>' +
          '<button class="op-btn" data-tap="Backspace|Backspace|8">⌫ Xóa</button>' +
          '<button class="op-btn" data-tap="PageUp|PageUp|33">PgUp</button>' +
          '<button class="op-btn" data-tap="PageDown|PageDown|34">PgDn</button>' +
          '<button class="op-btn" data-tap="Escape|Escape|27">Esc Menu</button>' +
        '</div>' +
        '</div>' +
      '</div>' +
      '<div class="omni-panel" id="omni-cfg-panel">' +
        '<h4 data-drag-panel="omni-cfg-panel"><span class="op-title"><span class="op-grip">⠿</span>⚙️ Cài đặt &amp; Bố cục nút</span><span class="op-hbtns"><button class="op-close" id="oc-scr-up" title="Cuộn lên">▲</button><button class="op-close" id="oc-scr-dn" title="Cuộn xuống">▼</button><button class="op-close" id="oc-pos-reset" title="Đặt lại vị trí">⌖</button><button class="op-close" id="oc-close">✕</button></span></h4>' +
        '<div class="op-body">' +
        '<div id="oc-audio-sec">' +
          '<div id="oc-audio-stat" style="font-size:11px;color:#93c5fd;margin-bottom:6px"></div>' +
          '<div class="op-row">' +
            '<span class="op-lbl">🔊 Âm lượng</span>' +
            '<input id="oc-vol" type="range" min="0" max="200" step="5" value="100">' +
            '<span id="oc-vol-val" style="min-width:46px;text-align:right">100%</span>' +
          '</div>' +
          '<div class="op-row" id="oc-eq-row" style="gap:4px">' +
            '<button class="op-btn pri" data-eq="flat" style="flex:1;padding:6px 4px;font-size:11px">⚖️ Cân bằng</button>' +
            '<button class="op-btn" data-eq="voice" style="flex:1;padding:6px 4px;font-size:11px">🗣 Rõ thoại</button>' +
            '<button class="op-btn" data-eq="warm" style="flex:1;padding:6px 4px;font-size:11px">🎵 Nhạc ấm</button>' +
            '<button class="op-btn" data-eq="crisp" style="flex:1;padding:6px 4px;font-size:11px">✨ Sắc nét</button>' +
          '</div>' +
          '<div class="op-row">' +
            '<button class="op-btn ok" id="oc-laptop-mute" style="width:100%">🔇 Đang tắt tiếng Laptop (chỉ iPhone nghe)</button>' +
          '</div>' +
        '</div>' +
        '<div class="op-row">' +
          '<span class="op-lbl">📐 Cỡ tổng thể</span>' +
          '<input id="oc-scale" type="range" min="50" max="260" step="5" value="100">' +
          '<span id="oc-scale-val" style="min-width:40px;text-align:right">100%</span>' +
        '</div>' +
        '<div class="op-row">' +
          '<span class="op-lbl">👁 Độ mờ nút</span>' +
          '<input id="oc-alpha" type="range" min="25" max="100" step="5" value="80">' +
          '<span id="oc-alpha-val" style="min-width:40px;text-align:right">80%</span>' +
        '</div>' +
        '<div class="op-row">' +
          '<span class="op-lbl">🎛 Cỡ cụm/nút</span>' +
          '<select id="oc-btn-sz-sel" style="flex:1;min-width:110px"></select>' +
          '<button class="op-btn warn" id="oc-btn-sz-rst" title="Đưa cỡ cụm/nút này về 100%" style="padding:5px 8px">↺</button>' +
        '</div>' +
        '<div class="op-row">' +
          '<input id="oc-btn-sz-rng" type="range" min="50" max="260" step="5" value="100">' +
          '<span id="oc-btn-sz-val" style="min-width:42px;text-align:right">100%</span>' +
        '</div>' +
        '<div class="op-row" style="gap:4px">' +
          '<button class="op-btn pri" id="oc-pre-rpg" style="flex:1;padding:7px 4px;font-size:11.5px">🎮 RPG</button>' +
          '<button class="op-btn" id="oc-pre-unity" style="flex:1;padding:7px 4px;font-size:11.5px">🧩 Unity / PC</button>' +
          '<button class="op-btn" id="oc-pre-vn" style="flex:1;padding:7px 4px;font-size:11.5px">📖 VN</button>' +
        '</div>' +
        '<div class="op-row">' +
          '<button class="op-btn ok" id="oc-haptic" style="flex:1">📳 Rung phản hồi: BẬT</button>' +
          '<button class="op-btn" id="oc-zoom" style="flex:1">🔍 Khung: Fit</button>' +
        '</div>' +
        '<div class="op-row">' +
          '<button class="op-btn ok" id="oc-autofade" style="flex:1">🌫 Tự mờ nút 3s: BẬT</button>' +
          '<button class="op-btn" id="oc-fps" style="flex:1">📊 FPS: Làm mờ</button>' +
        '</div>' +
        '<div class="op-row">' +
          '<button class="op-btn pri" id="oc-edit" style="flex:1">✋ Kéo thả vị trí nút</button>' +
          '<button class="op-btn warn" id="oc-reset">↺ Mặc định</button>' +
        '</div>' +
        '<hr style="border:0;border-top:1px solid #334155;margin:10px 0">' +
        '<div style="font-size:12px;font-weight:700;color:#93c5fd;margin-bottom:6px">🎮 Nút riêng cho game này</div>' +
        '<div class="op-row" id="oc-custom-chips" style="gap:4px"></div>' +
        '<div class="op-row">' +
          '<input id="oc-btn-lbl" type="text" placeholder="Tên nút (vd: Skip, A, Map)" style="min-width:110px">' +
          '<select id="oc-btn-key"></select>' +
        '</div>' +
        '<div class="op-row" style="margin-bottom:0">' +
          '<select id="oc-btn-mode"><option value="0">Bấm giữ</option><option value="1">Bật/Tắt giữ</option></select>' +
          '<select id="oc-btn-col">' +
            '<option value="#0284c7">Xanh dương</option>' +
            '<option value="#d97706">Cam</option>' +
            '<option value="#059669">Xanh lá</option>' +
            '<option value="#7c3aed">Tím</option>' +
            '<option value="#dc2626">Đỏ</option>' +
          '</select>' +
          '<button class="op-btn ok" id="oc-btn-add">➕ Thêm</button>' +
        '</div>' +
        '<div class="op-row" style="margin-top:6px;margin-bottom:0">' +
          '<button class="op-btn pri" id="oc-btn-scan" style="flex:1">✨ Tự đọc game &amp; thêm nút</button>' +
          '<button class="op-btn warn" id="oc-btn-tidy" title="Xếp gọn không chồng lên D-Pad/Z-X">📐 Xếp gọn</button>' +
          '<button class="op-btn err" id="oc-btn-clear" title="Xóa toàn bộ nút riêng">🗑 Xóa hết</button>' +
        '</div>' +
        '</div>' +
      '</div>' +
      '<div id="omni-more-menu">' +
        '<button id="ob-style">➕ 4 Nút</button>' +
        '<button id="ob-mouse">🖱 Chuột ảo</button>' +
        '<button id="ob-kbd">⌨️ Phím tắt</button>' +
        '<button id="ob-rot">🔄 Ngang</button>' +
        '<button id="ob-fs">⛶ Toàn màn</button>' +
        '<button id="ob-zoom">🔍 Khung: Fit</button>' +
      '</div>' +
      '<div id="omni-ios-bar">' +
        '<button id="ob-col">‹</button>' +
        '<button id="ob-pad" class="on">🎮</button>' +
        '<button id="ob-skip" title="Giữ Ctrl bỏ thoại">⏩</button>' +
        '<button id="ob-audio" class="on">🔊</button>' +
        '<button id="ob-spd">1×</button>' +
        '<button id="ob-cheat" class="cheat">🪄</button>' +
        '<button id="ob-cfg">⚙️</button>' +
        '<button id="ob-more">⋯</button>' +
        '<button id="ob-home" class="home">🏠</button>' +
      '</div>';
    document.body.appendChild(root);

    var bar = root.querySelector('#omni-ios-bar');
    var moreMenu = root.querySelector('#omni-more-menu');
    var pad = root.querySelector('#omni-ios-pad');
    var leftHost = root.querySelector('#omni-left-host');
    var rightCtrl = root.querySelector('.omni-right-ctrl');
    var customLayer = root.querySelector('#omni-custom-layer');
    var mouseLayer = root.querySelector('#omni-ios-mouse');
    var mouseDock = root.querySelector('#omni-ios-mdock');
    var mouseGrip = root.querySelector('#om-grip');
    var cursorEl = root.querySelector('#omni-ios-cursor');
    var cursorRing = root.querySelector('#omni-cursor-ring');
    var toastEl = root.querySelector('#omni-ios-toast');
    var kbdPanel = root.querySelector('#omni-kbd-panel');
    var cfgPanel = root.querySelector('#omni-cfg-panel');
    var editBanner = root.querySelector('#omni-edit-banner');
    var toastTimer = null;

    var isUnityEngine = (cfg.engine === 'WIN_PC_STREAM') || /unity/i.test(cfg.engineLabel || '');
    var gameKey = String(cfg.gameId || (location.pathname + location.search)).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
    var layoutStorageKey = 'omni_ios_layout_v2_' + gameKey;
    var hasSavedLayout = false;
    try { hasSavedLayout = !!localStorage.getItem(layoutStorageKey); } catch (e) {}
    var DEFAULT_LAYOUT = {
      preset: isUnityEngine ? 'unity' : 'rpg', // 'rpg' | 'unity' | 'vn'
      scale: 1.0,
      opacity: 0.8,
      barX: null,
      barY: null,
      mdockX: null,
      mdockY: null,
      leftX: null,
      leftY: null,
      rightX: null,
      rightY: null,
      leftScale: 1.0,
      rightScale: 1.0
    };
    var layout = Object.assign({}, DEFAULT_LAYOUT);
    try {
      var rawLay = localStorage.getItem(layoutStorageKey) || localStorage.getItem('omni_ios_layout_v1');
      if (rawLay) {
        var pLay = JSON.parse(rawLay);
        layout = Object.assign({}, DEFAULT_LAYOUT, pLay);
        if (!hasSavedLayout && isUnityEngine) layout.preset = 'unity';
        // Migrate old per-button right-pad scales into a single uniform cluster scale so buttons never overlap
        if ((typeof pLay.rightScale !== 'number' || !isFinite(pLay.rightScale)) && pLay && pLay.actScales) {
          var vals = Object.keys(pLay.actScales).map(function (k) { return parseFloat(pLay.actScales[k]); }).filter(function (n) { return isFinite(n) && n > 0; });
          if (vals.length) {
            layout.rightScale = Math.round((vals.reduce(function (a, b) { return a + b; }, 0) / vals.length) * 100) / 100;
          }
        }
        delete layout.actScales;
      }
    } catch (e) {}
    var editMode = false;
    var ctrlHeld = false;
    var skipHeld = false;
    var selectedBtnTarget = { kind: 'left', label: 'D-Pad' };
    var clampBtnScale = function (v) { return Math.max(0.5, Math.min(2.6, Math.round((parseFloat(v) || 1.0) * 100) / 100)); };
    // Auto-compensate control size when a game uses a huge viewport (>960px, e.g. 1280x720 / 1920x1080)
    // so controls never shrink into tiny dots!
    function getAutoViewportScale(st) {
      if (!isTouchMobile || !st) return 1.0;
      var maxDim = Math.max(st.w || 0, st.h || 0);
      return maxDim > 960 ? Math.min(2.4, maxDim / 844) : 1.0;
    }
    function getBaseCtrlScale(st) {
      return clampBtnScale(layout.scale || 1.0) * getAutoViewportScale(st);
    }

    // Per-game custom buttons store
    var btnsStorageKey = 'omni_ios_game_btns_v1_' + gameKey;
    var gameBtns = { initialized: false, buttons: [] };
    try {
      var rawGb = localStorage.getItem(btnsStorageKey);
      if (rawGb) {
        var parsedGb = JSON.parse(rawGb);
        if (parsedGb && Array.isArray(parsedGb.buttons)) {
          gameBtns = { initialized: !!parsedGb.initialized, buttons: parsedGb.buttons };
        }
      }
    } catch (e) {}
    function saveGameBtns() {
      try { localStorage.setItem(btnsStorageKey, JSON.stringify(gameBtns)); } catch (e) {}
    }

    var KEY_CATALOG = [
      ['KeyQ', 'q', 81, 'Q (L)'], ['KeyW', 'w', 87, 'W (R)'],
      ['KeyA', 'a', 65, 'A'], ['KeyS', 's', 83, 'S'], ['KeyD', 'd', 68, 'D'],
      ['KeyE', 'e', 69, 'E'], ['KeyF', 'f', 70, 'F'], ['KeyM', 'm', 77, 'M'],
      ['KeyI', 'i', 73, 'I'], ['KeyC', 'c', 67, 'C'], ['KeyZ', 'z', 90, 'Z'], ['KeyX', 'x', 88, 'X'],
      ['ControlLeft', 'Control', 17, 'Ctrl'], ['ShiftLeft', 'Shift', 16, 'Shift'],
      ['AltLeft', 'Alt', 18, 'Alt'], ['Tab', 'Tab', 9, 'Tab'],
      ['Space', ' ', 32, 'Space'], ['Enter', 'Enter', 13, 'Enter'],
      ['Escape', 'Escape', 27, 'Esc'], ['Backspace', 'Backspace', 8, 'Backspace'],
      ['PageUp', 'PageUp', 33, 'PageUp'], ['PageDown', 'PageDown', 34, 'PageDown'],
      ['COMBO_ALT_ENTER', 'AltEnter', 13, 'Alt+Enter'],
      ['F1', 'F1', 112, 'F1'], ['F2', 'F2', 113, 'F2'], ['F3', 'F3', 114, 'F3'], ['F4', 'F4', 115, 'F4'],
      ['F5', 'F5', 116, 'F5'], ['F6', 'F6', 117, 'F6'], ['F7', 'F7', 118, 'F7'], ['F8', 'F8', 119, 'F8'],
      ['F9', 'F9', 120, 'F9'], ['F10', 'F10', 121, 'F10'], ['F11', 'F11', 122, 'F11'], ['F12', 'F12', 123, 'F12'],
      ['Digit1', '1', 49, '1'], ['Digit2', '2', 50, '2'], ['Digit3', '3', 51, '3'],
      ['Digit4', '4', 52, '4'], ['Digit5', '5', 53, '5'], ['Digit0', '0', 48, '0']
    ];
    'BGHJKLNOPRTUVY'.split('').forEach(function (ch) {
      KEY_CATALOG.push(['Key' + ch, ch.toLowerCase(), ch.charCodeAt(0), ch]);
    });
    var MAX_CUSTOM_BTNS = 16;

    function rectsOverlap(a, b, pad) {
      var p = pad || 0;
      return !(a.x + a.w + p <= b.x || b.x + b.w + p <= a.x || a.y + a.h + p <= b.y || b.y + b.h + p <= a.y);
    }

    function getStageElementRect(el, fallback) {
      if (!el) return fallback;
      var rc = el.getBoundingClientRect();
      if (!rc || (rc.width < 2 && rc.height < 2)) return fallback;
      var tl = window.__omniToStage(rc.left, rc.top);
      var tr = window.__omniToStage(rc.right, rc.top);
      var bl = window.__omniToStage(rc.left, rc.bottom);
      var br = window.__omniToStage(rc.right, rc.bottom);
      var minX = Math.min(tl.x, tr.x, bl.x, br.x);
      var minY = Math.min(tl.y, tr.y, bl.y, br.y);
      var maxX = Math.max(tl.x, tr.x, bl.x, br.x);
      var maxY = Math.max(tl.y, tr.y, bl.y, br.y);
      return { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) };
    }

    function getReservedRects(st, sc) {
      var ins = getStageSafeInsets();
      var cIns = getControlEdgeInsets();
      var lsc = clampBtnScale(layout.leftScale || 1.0);
      var rsc = clampBtnScale(layout.rightScale || 1.0);
      var lw = 136 * sc * lsc, lh = 136 * sc * lsc;
      var rw = 125 * sc * rsc, rh = 125 * sc * rsc;
      var topH = ins.top + 46;
      var defLeft = {
        x: layout.leftX !== null ? Math.max(0, Math.min(st.w - lw, layout.leftX)) : cIns.left,
        y: layout.leftY !== null ? Math.max(0, Math.min(st.h - lh, layout.leftY)) : Math.max(topH, st.h - cIns.bottom - lh),
        w: lw, h: lh
      };
      var defRight = {
        x: layout.rightX !== null ? Math.max(0, Math.min(st.w - rw, layout.rightX)) : Math.max(0, st.w - cIns.right - rw),
        y: layout.rightY !== null ? Math.max(0, Math.min(st.h - rh, layout.rightY)) : Math.max(topH, st.h - cIns.bottom - rh),
        w: rw, h: rh
      };
      var leftR = getStageElementRect(leftHost, defLeft);
      var rightR = getStageElementRect(rightCtrl, defRight);
      return {
        topBar: { x: 0, y: 0, w: st.w, h: topH },
        leftCtrl: leftR,
        rightCtrl: rightR,
        ins: ins,
        cIns: cIns
      };
    }

    function findSafeCustomPos(occupiedRects, bw, bh, st, sc) {
      var res = getReservedRects(st, sc);
      var ins = res.ins || getStageSafeInsets();
      var cIns = res.cIns || getControlEdgeInsets();
      var allBlocked = [res.topBar, res.leftCtrl, res.rightCtrl].concat(occupiedRects || []);
      var padCtrl = 8;
      var startY = ins.top + 50;
      var maxY = Math.max(startY, st.h - cIns.bottom - bh - 4);
      var minX = cIns.left;
      var maxX = Math.max(minX, st.w - cIns.right - bw);

      // 1st priority on wide landscape screens: park custom buttons cleanly in the outer left/right wings
      // above Z/X and D-Pad so the central 4:3 game viewport stays 100% unobstructed!
      if (st.w > st.h) {
        var sideCols = [
          Math.max(minX, maxX),
          Math.max(minX, maxX - bw - 8),
          minX,
          Math.min(maxX, minX + bw + 8)
        ];
        var wingStepY = Math.max(44, bh + 7);
        for (var wy = startY; wy <= maxY; wy += wingStepY) {
          for (var ci = 0; ci < sideCols.length; ci++) {
            var wc = { x: sideCols[ci], y: wy, w: bw, h: bh };
            var wHit = false;
            for (var wi = 0; wi < allBlocked.length; wi++) {
              var wp = wi < 3 ? padCtrl : 5;
              if (rectsOverlap(wc, allBlocked[wi], wp)) { wHit = true; break; }
            }
            if (!wHit) return { x: wc.x, y: wc.y };
          }
        }
      }

      var stepX = Math.max(56, bw + 8);
      var stepY = Math.max(46, bh + 8);
      // 2nd pass: clean upper & middle zones away from bottom corners (D-Pad / Z-X)
      for (var y = startY; y <= maxY; y += stepY) {
        for (var x = maxX; x >= minX; x -= stepX) {
          var cand = { x: x, y: y, w: bw, h: bh };
          var hit = false;
          for (var i = 0; i < allBlocked.length; i++) {
            var pad = i < 3 ? padCtrl : 5;
            if (rectsOverlap(cand, allBlocked[i], pad)) { hit = true; break; }
          }
          if (!hit) return { x: x, y: y };
        }
      }
      // 3rd pass: tighter scan avoiding ONLY default D-Pad / Z-X / top bar
      var defOnly = [res.topBar, res.leftCtrl, res.rightCtrl];
      for (var y2 = startY; y2 <= maxY; y2 += Math.max(24, Math.floor(bh * 0.6))) {
        for (var x2 = minX; x2 <= maxX; x2 += Math.max(28, Math.floor(bw * 0.6))) {
          var c2 = { x: x2, y: y2, w: bw, h: bh };
          if (!rectsOverlap(c2, defOnly[0], 4) && !rectsOverlap(c2, defOnly[1], 4) && !rectsOverlap(c2, defOnly[2], 4)) {
            var dup = occupiedRects.some(function (r) { return Math.abs(r.x - c2.x) < 18 && Math.abs(r.y - c2.y) < 14; });
            if (!dup) return { x: x2, y: y2 };
          }
        }
      }
      // Absolute last resort: top-center strip below bar (never on D-Pad or Z-X!)
      var idx = (occupiedRects || []).length;
      return {
        x: Math.max(minX, Math.min(maxX, Math.round(st.w * 0.5 - bw * 0.5 + ((idx % 3) - 1) * (bw + 6)))),
        y: Math.max(startY, Math.min(maxY, startY + Math.floor(idx / 3) * (bh + 6)))
      };
    }

    function saveLayout() {
      try { localStorage.setItem(layoutStorageKey, JSON.stringify(layout)); } catch (e) {}
    }

    function applyCtrlLayout() {
      var st = window.__omniStageSize();
      var ins = getStageSafeInsets();
      var sc = getBaseCtrlScale(st);
      var op = Math.max(0.25, Math.min(1.0, parseFloat(layout.opacity) || 0.8));
      var lsc = clampBtnScale(layout.leftScale || 1.0);
      var rsc = clampBtnScale(layout.rightScale || 1.0);
      var effLeftSc = sc * lsc;
      var effRightSc = sc * rsc;
      var topGuard = ins.top + 46;

      // Position #omni-ios-bar (freely dragged barX/barY or default safe top-left)
      var hudReserve = (cfg.isRemoteStream && st.w >= 560 && layout.barX === null && !barCollapsed) ? 154 : 0;
      bar.style.maxWidth = Math.max(120, st.w - (layout.barX !== null ? 4 : (ins.left + ins.right + hudReserve))) + 'px';
      var barW = bar.offsetWidth || 120;
      var barH = bar.offsetHeight || 36;
      var effBarX, effBarY;
      if (layout.barX !== null && layout.barY !== null) {
        effBarX = Math.max(2, Math.min(Math.max(2, st.w - barW - 2), layout.barX));
        effBarY = Math.max(2, Math.min(Math.max(2, st.h - barH - 2), layout.barY));
        bar.style.left = effBarX + 'px';
        bar.style.top = effBarY + 'px';
      } else {
        effBarX = ins.left;
        effBarY = ins.top;
        bar.style.top = ins.top + 'px';
        bar.style.left = ins.left + 'px';
      }
      // Smartly place #omni-more-menu below or above the bar depending on screen position
      if (effBarY > st.h * 0.55) {
        moreMenu.style.top = 'auto';
        moreMenu.style.bottom = Math.max(8, st.h - effBarY + 6) + 'px';
      } else {
        moreMenu.style.bottom = 'auto';
        moreMenu.style.top = Math.min(st.h - 60, effBarY + barH + 6) + 'px';
      }
      moreMenu.style.left = Math.max(6, Math.min(Math.max(6, st.w - 220), effBarX)) + 'px';
      toastEl.style.top = (ins.top + 42) + 'px';
      editBanner.style.top = (ins.top + 42) + 'px';

      var isVn = (layout.preset === 'vn');
      leftHost.style.display = isVn ? 'none' : '';
      rightCtrl.classList.toggle('vn-mode', isVn);

      leftHost.style.opacity = String(op);
      rightCtrl.style.opacity = String(op);
      leftHost.style.transformOrigin = layout.leftX === null ? 'bottom left' : 'top left';
      rightCtrl.style.transformOrigin = layout.rightX === null ? 'bottom right' : 'top left';
      leftHost.style.transform = 'scale(' + effLeftSc + ')';
      rightCtrl.style.transform = 'scale(' + effRightSc + ')';

      // Keep all 4 buttons inside the right cluster strictly uniform so they scale evenly & NEVER overlap!
      root.querySelectorAll('.omni-act-btn').forEach(function (ab) {
        ab.style.setProperty('--btn-sc', '1');
      });

      // Default positions hug outer screen edges (outside the 4:3 game viewport on iPhone 13!);
      // user-dragged positions can be placed ANYWHERE on screen!
      var cIns = getControlEdgeInsets();
      if (layout.leftX !== null && layout.leftY !== null) {
        var lw = (leftHost.offsetWidth || 136) * effLeftSc;
        var lh = (leftHost.offsetHeight || 136) * effLeftSc;
        var lx = Math.max(0, Math.min(Math.max(0, st.w - lw), layout.leftX));
        var ly = Math.max(0, Math.min(Math.max(0, st.h - lh), layout.leftY));
        leftHost.style.left = lx + 'px';
        leftHost.style.top = ly + 'px';
        leftHost.style.bottom = 'auto';
        leftHost.style.right = 'auto';
      } else {
        leftHost.style.left = cIns.left + 'px';
        leftHost.style.bottom = cIns.bottom + 'px';
        leftHost.style.top = 'auto';
        leftHost.style.right = 'auto';
      }

      if (layout.rightX !== null && layout.rightY !== null) {
        var rw = (rightCtrl.offsetWidth || 125) * effRightSc;
        var rh = (rightCtrl.offsetHeight || 125) * effRightSc;
        var rx = Math.max(0, Math.min(Math.max(0, st.w - rw), layout.rightX));
        var ry = Math.max(0, Math.min(Math.max(0, st.h - rh), layout.rightY));
        rightCtrl.style.left = rx + 'px';
        rightCtrl.style.top = ry + 'px';
        rightCtrl.style.bottom = 'auto';
        rightCtrl.style.right = 'auto';
      } else {
        rightCtrl.style.right = cIns.right + 'px';
        rightCtrl.style.bottom = cIns.bottom + 'px';
        rightCtrl.style.top = 'auto';
        rightCtrl.style.left = 'auto';
      }

      if (customLayer) {
        var res = getReservedRects(st, sc);
        var placedRects = [];
        customLayer.querySelectorAll('.omni-cbtn').forEach(function (el) {
          var b = gameBtns.buttons.find(function (it) { return it.id === el.dataset.bid; });
          if (!b) return;
          var effSc = sc * clampBtnScale(b.scale || 1.0);
          el.style.opacity = String(op);
          el.style.setProperty('--omni-sc', String(effSc));
          var bw = (el.offsetWidth || 60) * effSc;
          var bh = (el.offsetHeight || 40) * effSc;
          var minBx = b.userPlaced ? 0 : cIns.left;
          var maxBx = Math.max(minBx, b.userPlaced ? (st.w - bw) : (st.w - cIns.right - bw));
          var minBy = b.userPlaced ? 0 : (ins.top + 46);
          var maxBy = Math.max(minBy, b.userPlaced ? (st.h - bh) : (st.h - cIns.bottom - bh));
          var rawX = (typeof b.rx === 'number') ? (b.rx * st.w) : (typeof b.x === 'number' ? b.x : NaN);
          var rawY = (typeof b.ry === 'number') ? (b.ry * st.h) : (typeof b.y === 'number' ? b.y : NaN);
          var bx = isFinite(rawX) ? Math.max(minBx, Math.min(maxBx, rawX)) : NaN;
          var by = isFinite(rawY) ? Math.max(minBy, Math.min(maxBy, rawY)) : NaN;

          var rect = { x: bx, y: by, w: bw, h: bh };
          // Only run auto overlap guard on buttons the user has NOT manually dragged to a custom spot!
          if (!b.userPlaced) {
            var hitOther = placedRects.some(function (pr) { return rectsOverlap(rect, pr, 4); });
            var badPos = !isFinite(bx) || !isFinite(by) ||
              (!editMode && (hitOther || rectsOverlap(rect, res.leftCtrl, 4) || rectsOverlap(rect, res.rightCtrl, 4) || rectsOverlap(rect, res.topBar, 0)));
            if (badPos) {
              var safe = findSafeCustomPos(placedRects, bw, bh, st, sc);
              bx = safe.x;
              by = safe.y;
              rect = { x: bx, y: by, w: bw, h: bh };
            }
          }
          placedRects.push(rect);
          el.style.left = bx + 'px';
          el.style.top = by + 'px';
        });
      }
    }

    function showToast(msg, ms, kind) {
      toastEl.textContent = msg;
      toastEl.className = (kind === 'ok' || kind === 'warn') ? kind : '';
      toastEl.style.display = 'block';
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { toastEl.style.display = 'none'; }, ms || 2600);
    }
    window.__omniShowToast = showToast;
    toastEl.onclick = function () { toastEl.style.display = 'none'; };

    function stopEvt(e) { e.stopPropagation(); }
    function stopAndBlock(e) { e.preventDefault(); e.stopPropagation(); }
    ['touchstart', 'touchmove', 'touchend', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'pointermove', 'click', 'keydown', 'keyup'].forEach(function (ev) {
      bar.addEventListener(ev, stopEvt, false);
      moreMenu.addEventListener(ev, stopEvt, false);
      toastEl.addEventListener(ev, stopEvt, false);
      kbdPanel.addEventListener(ev, stopEvt, false);
      cfgPanel.addEventListener(ev, stopEvt, false);
      editBanner.addEventListener(ev, stopEvt, false);
    });
    ['pointerdown', 'pointerup', 'pointermove', 'mousedown', 'mouseup', 'click'].forEach(function (ev) {
      leftHost.addEventListener(ev, stopEvt, false);
      rightCtrl.addEventListener(ev, stopEvt, false);
      customLayer.addEventListener(ev, stopEvt, false);
    });
    ['contextmenu', 'dblclick', 'selectstart'].forEach(function (ev) {
      pad.addEventListener(ev, stopAndBlock, false);
      leftHost.addEventListener(ev, stopAndBlock, false);
      rightCtrl.addEventListener(ev, stopAndBlock, false);
      customLayer.addEventListener(ev, stopAndBlock, false);
    });

    // Pro Virtual Mouse state (stored in stage coordinates 0..st.w, 0..st.h)
    var initSt = window.__omniStageSize();
    var curX = initSt.w * 0.5, curY = initSt.h * 0.5;
    var mLastX = 0, mLastY = 0, mDownTime = 0, mTotalMove = 0, mMaxFingers = 0, mDragLocked = false, mLastMoveSent = 0;
    var mLastTapAt = 0, mTapDragActive = false, mRingTimer = null, mPrimaryTid = null;

    function applyMouseDockPos() {
      if (!mouseDock) return;
      var st = window.__omniStageSize();
      if (layout.mdockX !== null && layout.mdockY !== null && isFinite(layout.mdockX) && isFinite(layout.mdockY)) {
        var dw = mouseDock.offsetWidth || 260;
        var dh = mouseDock.offsetHeight || 40;
        var cx = Math.max(0, Math.min(Math.max(0, st.w - dw), layout.mdockX));
        var cy = Math.max(0, Math.min(Math.max(0, st.h - dh), layout.mdockY));
        layout.mdockX = cx;
        layout.mdockY = cy;
        mouseDock.style.left = cx + 'px';
        mouseDock.style.top = cy + 'px';
        mouseDock.style.bottom = 'auto';
        mouseDock.style.transform = 'none';
      } else {
        mouseDock.style.left = '50%';
        mouseDock.style.top = '';
        mouseDock.style.bottom = 'max(10px,env(safe-area-inset-bottom))';
        mouseDock.style.transform = 'translateX(-50%)';
      }
    }

    function setMouseVisible(on) {
      mouseVisible = !!on;
      if (!mouseVisible && (mDragLocked || mTapDragActive)) {
        mTapDragActive = false;
        setMouseDragLock(false);
      }
      mouseLayer.style.display = mouseVisible ? 'block' : 'none';
      cursorEl.style.display = mouseVisible ? 'block' : 'none';
      if (cursorRing) cursorRing.style.display = mouseVisible ? 'block' : 'none';
      if (mouseDock) mouseDock.style.display = mouseVisible ? 'flex' : 'none';
      if (mouseBtn) mouseBtn.classList.toggle('on', mouseVisible);
      if (mouseVisible) {
        updateCursorPos();
        applyMouseDockPos();
      }
    }

    function pulseCursorRing(kind) {
      if (!cursorRing) return;
      if (mRingTimer) { clearTimeout(mRingTimer); mRingTimer = null; }
      cursorRing.classList.remove('tap-l', 'tap-r');
      void cursorRing.offsetWidth;
      cursorRing.classList.add(kind === 2 ? 'tap-r' : 'tap-l');
      mRingTimer = setTimeout(function () {
        cursorRing.classList.remove('tap-l', 'tap-r');
      }, 200);
    }

    function syncCursorDragVisual() {
      var draggingNow = mDragLocked || mTapDragActive;
      if (cursorRing) cursorRing.classList.toggle('dragging', draggingNow);
      if (cursorEl) cursorEl.style.transform = draggingNow ? 'scale(.92)' : '';
    }

    function updateCursorPos() {
      var s = window.__omniStageSize();
      curX = Math.max(0, Math.min(s.w - 2, curX));
      curY = Math.max(0, Math.min(s.h - 2, curY));
      cursorEl.style.left = curX + 'px';
      cursorEl.style.top = curY + 'px';
      if (cursorRing) {
        cursorRing.style.left = curX + 'px';
        cursorRing.style.top = curY + 'px';
      }
    }

    function applyStageLayout() {
      var v = getRawViewport();
      var r = activeCssRot();
      var body = document.body;
      if (r === 90) {
        body.style.position = 'fixed';
        body.style.top = '0px';
        body.style.left = v.w + 'px';
        body.style.width = v.h + 'px';
        body.style.height = v.w + 'px';
        body.style.margin = '0';
        body.style.overflow = 'hidden';
        body.style.transformOrigin = '0 0';
        body.style.transform = 'rotate(90deg)';
      } else if (r === -90) {
        body.style.position = 'fixed';
        body.style.top = v.h + 'px';
        body.style.left = '0px';
        body.style.width = v.h + 'px';
        body.style.height = v.w + 'px';
        body.style.margin = '0';
        body.style.overflow = 'hidden';
        body.style.transformOrigin = '0 0';
        body.style.transform = 'rotate(-90deg)';
      } else {
        body.style.position = '';
        body.style.top = '';
        body.style.left = '';
        body.style.width = '';
        body.style.height = '';
        body.style.transformOrigin = '';
        body.style.transform = '';
      }
      updateCursorPos();
      applyMouseDockPos();
      applyCtrlLayout();
      clampPanels();
      if (typeof window.__omniOnStageResize === 'function') {
        try { window.__omniOnStageResize(window.__omniStageSize()); } catch (e) {}
      }
    }

    var panelPosMap = {};
    function clampPanelPos(panelEl) {
      var st = window.__omniStageSize();
      var ins = getStageSafeInsets();
      var landscape = st.w > st.h;
      var availW = Math.max(240, st.w - ins.left - ins.right);
      var defTop = ins.top + 44;
      panelEl.style.maxHeight = Math.max(150, st.h - defTop - ins.bottom) + 'px';
      panelEl.style.maxWidth = availW + 'px';
      panelEl.style.width = landscape ? Math.min(430, availW) + 'px' : Math.min(350, availW) + 'px';
      var pos = panelPosMap[panelEl.id];
      if (pos) {
        pos.x = Math.max(ins.left, Math.min(Math.max(ins.left, st.w - ins.right - 90), pos.x));
        pos.y = Math.max(defTop, Math.min(Math.max(defTop, st.h - ins.bottom - 54), pos.y));
        panelEl.style.left = pos.x + 'px';
        panelEl.style.top = pos.y + 'px';
        var availH = Math.max(140, st.h - pos.y - ins.bottom);
        panelEl.style.maxHeight = availH + 'px';
      } else {
        panelEl.style.left = ins.left + 'px';
        panelEl.style.top = defTop + 'px';
      }
    }
    function clampPanels() {
      [kbdPanel, cfgPanel].forEach(function (p) { if (p) clampPanelPos(p); });
    }
    function resetPanelPos(panelEl) {
      delete panelPosMap[panelEl.id];
      panelEl.style.left = '';
      panelEl.style.top = '';
      clampPanelPos(panelEl);
    }
    function bindPanelDrag(panelEl, handleEl, resetBtnEl) {
      var dragging = false, lx = 0, ly = 0, lastTap = 0;
      function startPosIfUnset() {
        if (!panelPosMap[panelEl.id]) {
          var rc = panelEl.getBoundingClientRect();
          var tl = window.__omniToStage(rc.left, rc.top);
          var tr = window.__omniToStage(rc.right, rc.top);
          var bl = window.__omniToStage(rc.left, rc.bottom);
          var br = window.__omniToStage(rc.right, rc.bottom);
          panelPosMap[panelEl.id] = {
            x: Math.min(tl.x, tr.x, bl.x, br.x),
            y: Math.min(tl.y, tr.y, bl.y, br.y)
          };
        }
      }
      handleEl.addEventListener('touchstart', function (e) {
        if (e.target.closest && e.target.closest('button')) return;
        e.preventDefault(); e.stopPropagation();
        var now = Date.now();
        if (now - lastTap < 300) { resetPanelPos(panelEl); lastTap = 0; return; }
        lastTap = now;
        startPosIfUnset();
        dragging = true;
        lx = e.touches[0].clientX;
        ly = e.touches[0].clientY;
      }, { passive: false });
      handleEl.addEventListener('touchmove', function (e) {
        if (!dragging) return;
        e.preventDefault(); e.stopPropagation();
        var t = e.touches[0];
        var d = window.__omniToStageDelta(t.clientX - lx, t.clientY - ly);
        lx = t.clientX; ly = t.clientY;
        panelPosMap[panelEl.id].x += d.dx;
        panelPosMap[panelEl.id].y += d.dy;
        clampPanelPos(panelEl);
      }, { passive: false });
      handleEl.addEventListener('touchend', function () { dragging = false; });
      handleEl.addEventListener('touchcancel', function () { dragging = false; });

      handleEl.addEventListener('mousedown', function (e) {
        if (e.target.closest && e.target.closest('button')) return;
        e.preventDefault(); e.stopPropagation();
        startPosIfUnset();
        dragging = true;
        lx = e.clientX; ly = e.clientY;
        var onMove = function (ev) {
          if (!dragging) return;
          var d = window.__omniToStageDelta(ev.clientX - lx, ev.clientY - ly);
          lx = ev.clientX; ly = ev.clientY;
          panelPosMap[panelEl.id].x += d.dx;
          panelPosMap[panelEl.id].y += d.dy;
          clampPanelPos(panelEl);
        };
        var onUp = function () {
          dragging = false;
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      });
      handleEl.addEventListener('dblclick', function (e) {
        if (e.target.closest && e.target.closest('button')) return;
        resetPanelPos(panelEl);
      });
      if (resetBtnEl) {
        resetBtnEl.onclick = function () { resetPanelPos(panelEl); };
      }
    }
    bindPanelDrag(kbdPanel, kbdPanel.querySelector('h4'), root.querySelector('#ok-pos-reset'));
    bindPanelDrag(cfgPanel, cfgPanel.querySelector('h4'), root.querySelector('#oc-pos-reset'));
    var kbdBody = kbdPanel.querySelector('.op-body');
    var cfgBody = cfgPanel.querySelector('.op-body');
    bindStageScroll(kbdBody);
    bindStageScroll(cfgBody);
    function bindScrollStepBtns(bodyEl, upId, dnId) {
      var u = root.querySelector(upId), d = root.querySelector(dnId);
      if (u) u.onclick = function () { bodyEl.scrollTop = Math.max(0, bodyEl.scrollTop - 150); };
      if (d) d.onclick = function () { bodyEl.scrollTop = bodyEl.scrollTop + 150; };
    }
    bindScrollStepBtns(kbdBody, '#ok-scr-up', '#ok-scr-dn');
    bindScrollStepBtns(cfgBody, '#oc-scr-up', '#oc-scr-dn');

    window.addEventListener('resize', applyStageLayout);
    window.addEventListener('orientationchange', function () { setTimeout(applyStageLayout, 120); });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', applyStageLayout);
    }

    // Action buttons with dynamic preset mappings (RPG vs Unity/PC), touch identifier tracking & 90ms anti-bounce
    var actBtnRefs = [];
    root.querySelectorAll('.omni-act-btn').forEach(function (btn, idx) {
      var spec = { btn: btn, code: '', key: '', kc: 0, srcId: 'act_' + idx, heldTouchId: null, lastReleaseAt: 0 };
      function syncSpec() {
        var raw = (layout.preset === 'unity' && btn.dataset.unity) ? btn.dataset.unity : (btn.dataset.rpg || btn.dataset.k);
        var parts = raw.split('|');
        spec.code = parts[0];
        spec.key = parts[1];
        spec.kc = parseInt(parts[2], 10);
        btn.dataset.k = parts[0] + '|' + parts[1] + '|' + parts[2];
        if (parts[3]) btn.textContent = parts[3];
      }
      spec.syncSpec = syncSpec;
      syncSpec();
      actBtnRefs.push(spec);
      function releaseBtn() {
        if (spec.heldTouchId !== null) spec.lastReleaseAt = performance.now();
        spec.heldTouchId = null;
        btn.classList.remove('active');
        sendKeySource(spec.srcId, spec.code, spec.key, spec.kc, false);
      }
      btn.addEventListener('touchstart', function (e) {
        if (editMode) {
          selectEditTarget({ kind: 'right', label: 'Cụm 4 nút' });
          return;
        }
        e.preventDefault(); e.stopPropagation();
        var now = performance.now();
        if (spec.heldTouchId === null && (now - spec.lastReleaseAt >= 90) && e.changedTouches.length > 0) {
          spec.heldTouchId = e.changedTouches[0].identifier;
          btn.classList.add('active');
          triggerHaptic('med');
          sendKeySource(spec.srcId, spec.code, spec.key, spec.kc, true);
        }
      }, { passive: false });
      btn.addEventListener('touchend', function (e) {
        if (editMode) return;
        e.preventDefault(); e.stopPropagation();
        for (var i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === spec.heldTouchId) { releaseBtn(); break; }
        }
      }, { passive: false });
      btn.addEventListener('touchcancel', function () { if (!editMode) releaseBtn(); });
    });
    function applyActionPresetMappings() {
      actBtnRefs.forEach(function (s) { s.syncSpec(); });
    }

    // Drag-to-reposition handler (works accurately in 0°, +90°, -90° stage modes!)
    function bindDrag(el, xKey, yKey) {
      var dragging = false, dragTid = null, lx = 0, ly = 0;
      el.addEventListener('touchstart', function (e) {
        if (!editMode) return;
        e.preventDefault(); e.stopPropagation();
        if (el === leftHost) {
          selectEditTarget({ kind: 'left', label: 'D-Pad' });
        } else if (el === rightCtrl) {
          selectEditTarget({ kind: 'right', label: 'Cụm 4 nút' });
        }
        if (layout[xKey] === null || layout[yKey] === null) {
          var rc = el.getBoundingClientRect();
          var tl = window.__omniToStage(rc.left, rc.top);
          var tr = window.__omniToStage(rc.right, rc.top);
          var bl = window.__omniToStage(rc.left, rc.bottom);
          var br = window.__omniToStage(rc.right, rc.bottom);
          layout[xKey] = Math.min(tl.x, tr.x, bl.x, br.x);
          layout[yKey] = Math.min(tl.y, tr.y, bl.y, br.y);
        }
        var t = e.changedTouches[0];
        dragTid = t.identifier;
        dragging = true;
        lx = t.clientX;
        ly = t.clientY;
      }, { passive: false, capture: true });
      el.addEventListener('touchmove', function (e) {
        if (!editMode || !dragging) return;
        e.preventDefault(); e.stopPropagation();
        var t = null;
        for (var i = 0; i < e.touches.length; i++) {
          if (e.touches[i].identifier === dragTid) { t = e.touches[i]; break; }
        }
        if (!t) return;
        var d = window.__omniToStageDelta(t.clientX - lx, t.clientY - ly);
        lx = t.clientX; ly = t.clientY;
        var st = window.__omniStageSize();
        var sc = getBaseCtrlScale(st) * (el === leftHost ? clampBtnScale(layout.leftScale || 1.0) : clampBtnScale(layout.rightScale || 1.0));
        var ew = (el.offsetWidth || 136) * sc;
        var eh = (el.offsetHeight || 136) * sc;
        // Free placement anywhere on screen!
        layout[xKey] = Math.max(0, Math.min(Math.max(0, st.w - ew), (layout[xKey] || 0) + d.dx));
        layout[yKey] = Math.max(0, Math.min(Math.max(0, st.h - eh), (layout[yKey] || 0) + d.dy));
        applyCtrlLayout();
      }, { passive: false, capture: true });
      function endDrag(e) {
        if (!editMode || !dragging) return;
        e.preventDefault(); e.stopPropagation();
        dragging = false;
        dragTid = null;
        saveLayout();
      }
      el.addEventListener('touchend', endDrag, { passive: false, capture: true });
      el.addEventListener('touchcancel', endDrag, { passive: false, capture: true });
    }
    bindDrag(leftHost, 'leftX', 'leftY');
    bindDrag(rightCtrl, 'rightX', 'rightY');

    // Left movement controller (Strict 4-Button Hit-Test D-Pad OR 4-Way Cardinal Joystick — zero diagonal / zero gap movement!)
    var dirState = { u: false, d: false, l: false, r: false };
    var lastDirReleaseAt = { u: 0, d: 0, l: 0, r: 0 };
    function setDirs(u, d, l, r) {
      var now = performance.now();
      var want = { u: !!u, d: !!d, l: !!l, r: !!r };
      var keyMap = (layout.preset === 'unity')
        ? {
            u: ['KeyW', 'w', 87],
            d: ['KeyS', 's', 83],
            l: ['KeyA', 'a', 65],
            r: ['KeyD', 'd', 68]
          }
        : {
            u: ['ArrowUp', 'ArrowUp', 38],
            d: ['ArrowDown', 'ArrowDown', 40],
            l: ['ArrowLeft', 'ArrowLeft', 37],
            r: ['ArrowRight', 'ArrowRight', 39]
          };
      ['u', 'd', 'l', 'r'].forEach(function (k) {
        if (want[k] === dirState[k]) return;
        if (want[k]) {
          // 90ms anti-bounce on re-pressing the exact same direction right after lifting
          if (now - lastDirReleaseAt[k] < 90) return;
          dirState[k] = true;
          triggerHaptic('light');
          sendKeySource('dpad', keyMap[k][0], keyMap[k][1], keyMap[k][2], true);
        } else {
          dirState[k] = false;
          lastDirReleaseAt[k] = now;
          sendKeySource('dpad', keyMap[k][0], keyMap[k][1], keyMap[k][2], false);
        }
      });
    }

    function hitTestRect(rc, x, y) {
      return x >= rc.left && x <= rc.right && y >= rc.top && y <= rc.bottom;
    }

    function renderLeftController() {
      leftHost.innerHTML = '';
      var styleBtn = root.querySelector('#ob-style');
      styleBtn.textContent = dpadStyle === 'DPAD' ? '➕ 4 Nút' : '🕹 Joystick';

      if (dpadStyle === 'DPAD') {
        leftHost.innerHTML =
          '<div class="omni-dpad-grid">' +
            '<div></div><div class="omni-dpad-btn" id="dp-u">▲</div><div></div>' +
            '<div class="omni-dpad-btn" id="dp-l">◀</div><div style="background:rgba(15,23,42,.5);border-radius:8px"></div><div class="omni-dpad-btn" id="dp-r">▶</div>' +
            '<div></div><div class="omni-dpad-btn" id="dp-d">▼</div><div></div>' +
          '</div>';
        var bU = leftHost.querySelector('#dp-u'), bD = leftHost.querySelector('#dp-d'), bL = leftHost.querySelector('#dp-l'), bR = leftHost.querySelector('#dp-r');
        function syncDpadVisual() {
          bU.classList.toggle('active', dirState.u);
          bD.classList.toggle('active', dirState.d);
          bL.classList.toggle('active', dirState.l);
          bR.classList.toggle('active', dirState.r);
        }
        function updateDpadFromTouch(t) {
          if (!t) { setDirs(false, false, false, false); syncDpadVisual(); return; }
          var x = t.clientX, y = t.clientY;
          if (hitTestRect(bU.getBoundingClientRect(), x, y)) setDirs(true, false, false, false);
          else if (hitTestRect(bD.getBoundingClientRect(), x, y)) setDirs(false, true, false, false);
          else if (hitTestRect(bL.getBoundingClientRect(), x, y)) setDirs(false, false, true, false);
          else if (hitTestRect(bR.getBoundingClientRect(), x, y)) setDirs(false, false, false, true);
          else setDirs(false, false, false, false); // center & corners/gaps between 2 buttons NEVER move!
          syncDpadVisual();
        }
        leftHost.ontouchstart = function (e) { if (editMode) return; e.preventDefault(); e.stopPropagation(); updateDpadFromTouch(e.targetTouches[0]); };
        leftHost.ontouchmove = function (e) { if (editMode) return; e.preventDefault(); e.stopPropagation(); updateDpadFromTouch(e.targetTouches[0]); };
        leftHost.ontouchend = leftHost.ontouchcancel = function (e) {
          if (editMode) return;
          e.preventDefault(); e.stopPropagation();
          if (e.targetTouches && e.targetTouches.length > 0 && e.type === 'touchend') {
            updateDpadFromTouch(e.targetTouches[0]);
          } else {
            setDirs(false, false, false, false);
            syncDpadVisual();
          }
        };
      } else {
        leftHost.innerHTML = '<div class="omni-joy-base"><div class="omni-joy-knob"></div></div>';
        var knob = leftHost.querySelector('.omni-joy-knob');
        function updateJoy(t) {
          if (!t) { knob.style.transform = 'translate(-50%,-50%)'; setDirs(false, false, false, false); return; }
          var rc = leftHost.getBoundingClientRect();
          var rawDx = t.clientX - (rc.left + rc.width / 2);
          var rawDy = t.clientY - (rc.top + rc.height / 2);
          var d = window.__omniToStageDelta(rawDx, rawDy);
          var dx = d.dx, dy = d.dy;
          var maxR = Math.min(rc.width, rc.height) * 0.32;
          var dist = Math.hypot(dx, dy);
          if (dist > maxR) { dx = dx / dist * maxR; dy = dy / dist * maxR; }
          knob.style.transform = 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px))';
          if (dist < maxR * 0.35) {
            setDirs(false, false, false, false);
          } else if (Math.abs(dx) >= Math.abs(dy)) {
            setDirs(false, false, dx < 0, dx > 0);
          } else {
            setDirs(dy < 0, dy > 0, false, false);
          }
        }
        leftHost.ontouchstart = function (e) { if (editMode) return; e.preventDefault(); e.stopPropagation(); updateJoy(e.targetTouches[0]); };
        leftHost.ontouchmove = function (e) { if (editMode) return; e.preventDefault(); e.stopPropagation(); updateJoy(e.targetTouches[0]); };
        leftHost.ontouchend = leftHost.ontouchcancel = function (e) {
          if (editMode) return;
          e.preventDefault(); e.stopPropagation();
          if (e.targetTouches && e.targetTouches.length > 0 && e.type === 'touchend') {
            updateJoy(e.targetTouches[0]);
          } else {
            knob.style.transform = 'translate(-50%,-50%)';
            setDirs(false, false, false, false);
          }
        };
      }
    }

    function emitMouse(action, btn, wheel) {
      var now = performance.now();
      if ((action === 'mousemove' || action === 'mousedrag') && now - mLastMoveSent < 16) return;
      if (action === 'mousemove' || action === 'mousedrag') mLastMoveSent = now;
      var s = window.__omniStageSize();
      sendMouse(action, curX / Math.max(1, s.w), curY / Math.max(1, s.h), btn || 0, wheel || 0);
    }

    // Multi-touch isolated Virtual Mouse trackpad (uses e.targetTouches so D-Pad/Buttons work SIMULTANEOUSLY!)
    function findTargetTouch(touchList, tid) {
      if (!touchList) return null;
      for (var i = 0; i < touchList.length; i++) {
        if (touchList[i].identifier === tid) return touchList[i];
      }
      return null;
    }

    mouseLayer.addEventListener('touchstart', function (e) {
      e.preventDefault(); e.stopPropagation();
      var tt = e.targetTouches;
      mMaxFingers = Math.max(mMaxFingers, tt.length);
      if (tt.length === 1) {
        var t0 = tt[0];
        var nowMs = Date.now();
        mPrimaryTid = t0.identifier;
        mLastX = t0.clientX; mLastY = t0.clientY;
        mDownTime = nowMs; mTotalMove = 0; mMaxFingers = 1;
        // MacBook Trackpad-style double-tap & hold to drag smoothly with 1 finger!
        if (!mDragLocked && (nowMs - mLastTapAt < 260)) {
          mTapDragActive = true;
          syncCursorDragVisual();
          triggerHaptic('light');
          emitMouse('mousedown', 0);
        }
      } else if (tt.length >= 2 && mPrimaryTid === null) {
        mPrimaryTid = tt[0].identifier;
        mLastX = tt[0].clientX; mLastY = tt[0].clientY;
      }
    }, { passive: false });

    mouseLayer.addEventListener('touchmove', function (e) {
      e.preventDefault(); e.stopPropagation();
      var tt = e.targetTouches;
      if (!tt || !tt.length) return;
      var t = findTargetTouch(tt, mPrimaryTid) || tt[0];
      mPrimaryTid = t.identifier;
      var rawDx = t.clientX - mLastX;
      var rawDy = t.clientY - mLastY;
      mLastX = t.clientX;
      mLastY = t.clientY;
      var d = window.__omniToStageDelta(rawDx, rawDy);
      if (tt.length >= 2) {
        mTotalMove += Math.abs(d.dy);
        emitMouse('wheel', 0, -d.dy * 2.2);
      } else if (tt.length === 1) {
        var dist = Math.hypot(d.dx, d.dy);
        mTotalMove += dist;
        // Smooth precision curve: 0.85x slow for tiny buttons, up to 2.2x on fast swipes
        var accel = dist < 3 ? 0.85 : Math.min(2.2, 0.9 + dist * 0.045);
        curX += d.dx * accel; curY += d.dy * accel;
        updateCursorPos();
        emitMouse((mDragLocked || mTapDragActive) ? 'mousedrag' : 'mousemove', 0);
      }
    }, { passive: false });

    function finishMouseTouch(e) {
      e.preventDefault(); e.stopPropagation();
      var tt = e.targetTouches;
      if (tt && tt.length > 0) {
        // Primary finger lifted while another finger remains on trackpad -> smooth handoff (no jump!)
        if (!findTargetTouch(tt, mPrimaryTid)) {
          mPrimaryTid = tt[0].identifier;
          mLastX = tt[0].clientX;
          mLastY = tt[0].clientY;
        }
        return;
      }
      mPrimaryTid = null;
      if (mTapDragActive) {
        mTapDragActive = false;
        syncCursorDragVisual();
        emitMouse('mouseup', 0);
        mLastTapAt = 0;
        return;
      }
      if (Date.now() - mDownTime < 250 && mTotalMove < 12) {
        var btn = mMaxFingers >= 2 ? 2 : 0;
        mLastTapAt = (btn === 0) ? Date.now() : 0;
        pulseCursorRing(btn);
        triggerHaptic(btn === 2 ? 'med' : 'light');
        emitMouse('mousedown', btn);
        emitMouse('mouseup', btn);
      }
    }
    mouseLayer.addEventListener('touchend', finishMouseTouch, { passive: false });
    mouseLayer.addEventListener('touchcancel', finishMouseTouch, { passive: false });

    // Draggable Virtual Mouse Dock (drag via grip ⠿ or non-button background; double-tap grip to reset center)
    (function bindMouseDockDrag() {
      if (!mouseDock) return;
      var dragging = false, dragTid = null, lx = 0, ly = 0, lastTap = 0;
      function initDockXY() {
        if (layout.mdockX === null || layout.mdockY === null || !isFinite(layout.mdockX) || !isFinite(layout.mdockY)) {
          var rc = mouseDock.getBoundingClientRect();
          var tl = window.__omniToStage(rc.left, rc.top);
          var tr = window.__omniToStage(rc.right, rc.top);
          var bl = window.__omniToStage(rc.left, rc.bottom);
          var br = window.__omniToStage(rc.right, rc.bottom);
          layout.mdockX = Math.min(tl.x, tr.x, bl.x, br.x);
          layout.mdockY = Math.min(tl.y, tr.y, bl.y, br.y);
        }
      }
      function resetDockPos() {
        layout.mdockX = null;
        layout.mdockY = null;
        saveLayout();
        applyMouseDockPos();
        showToast('⌖ Đã đưa thanh chuột ảo về giữa đáy.', 1500);
      }
      mouseDock.addEventListener('touchstart', function (e) {
        if (e.target.closest && e.target.closest('button')) return;
        e.preventDefault(); e.stopPropagation();
        var now = Date.now();
        if (mouseGrip && e.target === mouseGrip && now - lastTap < 300) {
          resetDockPos();
          lastTap = 0;
          return;
        }
        lastTap = now;
        initDockXY();
        dragging = true;
        dragTid = e.changedTouches[0].identifier;
        lx = e.changedTouches[0].clientX;
        ly = e.changedTouches[0].clientY;
        mouseDock.classList.add('dragging');
      }, { passive: false });
      mouseDock.addEventListener('touchmove', function (e) {
        if (!dragging) return;
        e.preventDefault(); e.stopPropagation();
        var t = findTargetTouch(e.touches, dragTid) || e.touches[0];
        if (!t) return;
        var d = window.__omniToStageDelta(t.clientX - lx, t.clientY - ly);
        lx = t.clientX; ly = t.clientY;
        layout.mdockX = (layout.mdockX || 0) + d.dx;
        layout.mdockY = (layout.mdockY || 0) + d.dy;
        applyMouseDockPos();
      }, { passive: false });
      function endDockDrag(e) {
        if (!dragging) return;
        if (e) { e.preventDefault(); e.stopPropagation(); }
        dragging = false;
        dragTid = null;
        mouseDock.classList.remove('dragging');
        saveLayout();
      }
      mouseDock.addEventListener('touchend', endDockDrag, { passive: false });
      mouseDock.addEventListener('touchcancel', endDockDrag, { passive: false });
      mouseDock.addEventListener('mousedown', function (e) {
        if (e.target.closest && e.target.closest('button')) return;
        e.preventDefault(); e.stopPropagation();
        initDockXY();
        dragging = true;
        lx = e.clientX; ly = e.clientY;
        mouseDock.classList.add('dragging');
        var onMove = function (ev) {
          if (!dragging) return;
          var d = window.__omniToStageDelta(ev.clientX - lx, ev.clientY - ly);
          lx = ev.clientX; ly = ev.clientY;
          layout.mdockX = (layout.mdockX || 0) + d.dx;
          layout.mdockY = (layout.mdockY || 0) + d.dy;
          applyMouseDockPos();
        };
        var onUp = function () {
          dragging = false;
          mouseDock.classList.remove('dragging');
          saveLayout();
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      });
      if (mouseGrip) {
        mouseGrip.addEventListener('dblclick', function (e) {
          e.preventDefault(); e.stopPropagation();
          resetDockPos();
        });
      }
    })();

    var btnL = root.querySelector('#om-l'), btnR = root.querySelector('#om-r'), btnDrag = root.querySelector('#om-drag'), btnCloseM = root.querySelector('#om-x');
    function setMouseDragLock(on) {
      mDragLocked = !!on;
      btnDrag.classList.toggle('on', mDragLocked);
      btnDrag.textContent = mDragLocked ? '✊ Đang kéo' : '✊ Kéo';
      syncCursorDragVisual();
      emitMouse(mDragLocked ? 'mousedown' : 'mouseup', 0);
    }
    btnL.ontouchstart = function (e) { e.preventDefault(); e.stopPropagation(); pulseCursorRing(0); triggerHaptic('light'); emitMouse('mousedown', 0); };
    btnL.ontouchend = function (e) { e.preventDefault(); e.stopPropagation(); emitMouse('mouseup', 0); };
    btnR.ontouchstart = function (e) { e.preventDefault(); e.stopPropagation(); pulseCursorRing(2); triggerHaptic('med'); emitMouse('mousedown', 2); };
    btnR.ontouchend = function (e) { e.preventDefault(); e.stopPropagation(); emitMouse('mouseup', 2); };
    btnDrag.onclick = function () {
      triggerHaptic('med');
      setMouseDragLock(!mDragLocked);
    };
    root.querySelector('#om-wu').onclick = function () { emitMouse('wheel', 0, -140); };
    root.querySelector('#om-wd').onclick = function () { emitMouse('wheel', 0, 140); };
    if (btnCloseM) {
      btnCloseM.onclick = function () { setMouseVisible(false); };
    }

    // Top bar actions
    var colBtn = root.querySelector('#ob-col');
    var padBtn = root.querySelector('#ob-pad');
    var skipBtn = root.querySelector('#ob-skip');
    var styleBtn = root.querySelector('#ob-style');
    var mouseBtn = root.querySelector('#ob-mouse');
    var rotBtn = root.querySelector('#ob-rot');
    var fsBtn = root.querySelector('#ob-fs');
    var zoomBtn = root.querySelector('#ob-zoom');
    var audioBtn = root.querySelector('#ob-audio');
    var kbdBtn = root.querySelector('#ob-kbd');
    var cfgBtn = root.querySelector('#ob-cfg');
    var moreBtn = root.querySelector('#ob-more');
    var spdBtn = root.querySelector('#ob-spd');
    var cheatBtn = root.querySelector('#ob-cheat');
    var homeBtn = root.querySelector('#ob-home');
    var ocZoomBtn = root.querySelector('#oc-zoom');
    var ocHapticBtn = root.querySelector('#oc-haptic');
    var ocAutoFadeBtn = root.querySelector('#oc-autofade');
    var ocFpsBtn = root.querySelector('#oc-fps');
    var ocPreRpg = root.querySelector('#oc-pre-rpg');
    var ocPreUnity = root.querySelector('#oc-pre-unity');
    var ocPreVn = root.querySelector('#oc-pre-vn');
    var ocEqBtns = root.querySelectorAll('#oc-eq-row [data-eq]');
    var autoFadeEnabled = localStorage.getItem('omni_ios_autofade') !== '0';
    var idleFadeTimer = null;

    function syncFpsHudUi() {
      if (!ocFpsBtn) return;
      if (!cfg.isRemoteStream) { ocFpsBtn.style.display = 'none'; return; }
      var m = (typeof window.__omniGetHudMode === 'function') ? window.__omniGetHudMode() : (localStorage.getItem('omni_ios_hud_mode') || 'dim');
      if (m === 'off') {
        ocFpsBtn.textContent = '📊 FPS: Tắt';
        ocFpsBtn.className = 'op-btn';
      } else if (m === 'on') {
        ocFpsBtn.textContent = '📊 FPS: Hiện rõ';
        ocFpsBtn.className = 'op-btn pri';
      } else {
        ocFpsBtn.textContent = '📊 FPS: Làm mờ';
        ocFpsBtn.className = 'op-btn warn';
      }
    }
    if (ocFpsBtn) {
      ocFpsBtn.onclick = function () {
        var next = (typeof window.__omniCycleHudMode === 'function') ? window.__omniCycleHudMode() : 'dim';
        syncFpsHudUi();
        showToast(next === 'off' ? '📊 Đã tắt khung hiển thị FPS.' : (next === 'on' ? '📊 Đã hiện rõ khung FPS.' : '📊 Đã làm mờ khung FPS (36%).'), 1600);
      };
    }
    syncFpsHudUi();

    function isUiOverlayOpen() {
      return !!(editMode || cfgPanel.classList.contains('open') || kbdPanel.classList.contains('open') || moreMenu.classList.contains('open'));
    }
    function syncAutoFadeUi() {
      if (!ocAutoFadeBtn) return;
      ocAutoFadeBtn.textContent = autoFadeEnabled ? '🌫 Tự mờ nút sau 3s: BẬT' : '🌫 Tự mờ nút sau 3s: TẮT';
      ocAutoFadeBtn.className = 'op-btn ' + (autoFadeEnabled ? 'ok' : '');
    }
    function bumpIdleFade() {
      pad.classList.remove('omni-faded');
      if (idleFadeTimer) { clearTimeout(idleFadeTimer); idleFadeTimer = null; }
      if (!autoFadeEnabled || !padVisible || isUiOverlayOpen()) return;
      idleFadeTimer = setTimeout(function () {
        if (autoFadeEnabled && padVisible && !isUiOverlayOpen()) {
          pad.classList.add('omni-faded');
        }
      }, 3000);
    }
    if (ocAutoFadeBtn) {
      ocAutoFadeBtn.onclick = function () {
        autoFadeEnabled = !autoFadeEnabled;
        try { localStorage.setItem('omni_ios_autofade', autoFadeEnabled ? '1' : '0'); } catch (e) {}
        syncAutoFadeUi();
        bumpIdleFade();
      };
    }
    syncAutoFadeUi();
    document.addEventListener('touchstart', bumpIdleFade, { passive: true });
    document.addEventListener('pointerdown', bumpIdleFade, { passive: true });

    var webZoomMode = localStorage.getItem('omni_ios_vzoom') || 'fit';
    function zoomLabel(m) {
      if (m === 'zoom115') return '🔍 Khung: 115%';
      if (m === 'stretch') return '🔍 Khung: Full 16:9';
      if (m === 'fill') return '🔍 Khung: Lấp đầy';
      return '🔍 Khung: Fit 4:3';
    }
    function syncZoomUi() {
      var m = (typeof window.__omniGetVideoZoom === 'function') ? window.__omniGetVideoZoom() : webZoomMode;
      var lbl = zoomLabel(m);
      if (zoomBtn) zoomBtn.textContent = lbl;
      if (ocZoomBtn) ocZoomBtn.textContent = lbl;
    }
    function cycleZoom() {
      var next;
      if (typeof window.__omniCycleVideoZoom === 'function') {
        next = window.__omniCycleVideoZoom();
      } else {
        var order = ['fit', 'zoom115', 'stretch', 'fill'];
        var idx = order.indexOf(webZoomMode);
        next = order[(idx + 1) % order.length];
        webZoomMode = next;
        try { localStorage.setItem('omni_ios_vzoom', next); } catch (e) {}
        var gc = document.getElementById('GameCanvas') || document.querySelector('canvas');
        if (gc) {
          gc.style.transformOrigin = 'center center';
          gc.style.transform = next === 'zoom115' ? 'scale(1.15)' : (next === 'fill' ? 'scale(1.33)' : (next === 'stretch' ? 'scaleX(1.33)' : ''));
        }
      }
      syncZoomUi();
      var msg = next === 'zoom115'
        ? '🔍 Đã phóng to 115% (giữ đúng tỷ lệ).'
        : (next === 'stretch'
          ? '🔍 Chế độ Full 16:9 (không cắt mép trên/dưới!).'
          : (next === 'fill'
            ? '🔍 Chế độ Lấp đầy (Cover toàn màn hình).'
            : '🔍 Đã đưa về vừa khung chuẩn (Fit 4:3).'));
      showToast(msg, 1800);
    }
    if (zoomBtn) zoomBtn.onclick = function () { cycleZoom(); moreMenu.classList.remove('open'); moreBtn.classList.remove('on'); };
    if (ocZoomBtn) ocZoomBtn.onclick = cycleZoom;
    syncZoomUi();

    function syncHapticUi() {
      if (!ocHapticBtn) return;
      ocHapticBtn.textContent = hapticEnabled ? '📳 Rung phản hồi: BẬT' : '📴 Rung phản hồi: TẮT';
      ocHapticBtn.className = 'op-btn ' + (hapticEnabled ? 'ok' : '');
    }
    if (ocHapticBtn) {
      ocHapticBtn.onclick = function () {
        hapticEnabled = !hapticEnabled;
        try { localStorage.setItem('omni_ios_haptic', hapticEnabled ? '1' : '0'); } catch (e) {}
        if (hapticEnabled) triggerHaptic('med');
        syncHapticUi();
      };
    }
    syncHapticUi();

    function syncPresetUi() {
      var cur = layout.preset || 'rpg';
      if (ocPreRpg) ocPreRpg.className = 'op-btn ' + (cur === 'rpg' ? 'pri' : '');
      if (ocPreUnity) ocPreUnity.className = 'op-btn ' + (cur === 'unity' ? 'pri' : '');
      if (ocPreVn) ocPreVn.className = 'op-btn ' + (cur === 'vn' ? 'pri' : '');
    }
    function switchPreset(preset, openMouse) {
      releaseAllHeldKeys();
      dirState.u = dirState.d = dirState.l = dirState.r = false;
      layout.preset = preset;
      saveLayout();
      applyActionPresetMappings();
      applyCtrlLayout();
      syncPresetUi();
      if (openMouse && !mouseVisible) {
        setMouseVisible(true);
      }
    }
    if (ocPreRpg) {
      ocPreRpg.onclick = function () {
        switchPreset('rpg', false);
        showToast('🎮 Bố cục RPG Maker (Mũi tên + Z/X/Space/Shift).', 1800);
      };
    }
    if (ocPreUnity) {
      ocPreUnity.onclick = function () {
        switchPreset('unity', true);
        showToast('🧩 Bố cục Unity/PC (Chuột ảo + WASD + E/Esc/Space/Shift).', 2100);
      };
    }
    if (ocPreVn) {
      ocPreVn.onclick = function () {
        switchPreset('vn', false);
        showToast('📖 Bố cục Visual Novel (chỉ giữ Z/X gọn gàng).', 1900);
      };
    }
    syncPresetUi();

    if (skipBtn) {
      skipBtn.onclick = function () {
        skipHeld = !skipHeld;
        skipBtn.classList.toggle('on', skipHeld);
        triggerHaptic('med');
        sendKeySource('bar_skip', 'ControlLeft', 'Control', 17, skipHeld);
        showToast(skipHeld ? '⏩ Đang giữ Ctrl (tua nhanh thoại).' : '⏸ Đã thả Ctrl bỏ thoại.', 1400);
      };
    }

    if (moreBtn) {
      moreBtn.onclick = function () {
        var show = !moreMenu.classList.contains('open');
        moreMenu.classList.toggle('open', show);
        moreBtn.classList.toggle('on', show);
        if (show) {
          cfgPanel.classList.remove('open'); cfgBtn.classList.remove('on');
          kbdPanel.classList.remove('open'); kbdBtn.classList.remove('on');
        }
        bumpIdleFade();
      };
    }

    if (cfg.isRemoteStream) {
      spdBtn.style.display = 'none';
    } else {
      audioBtn.style.display = 'none';
      root.querySelector('#oc-audio-sec').style.display = 'none';
    }

    var barDragging = false, barDragTid = null, barLx = 0, barLy = 0, barTotalMove = 0, suppressColClick = false;
    function startBarDrag(cx, cy, tid) {
      if (layout.barX === null || layout.barY === null) {
        var brc = getStageElementRect(bar, { x: getStageSafeInsets().left, y: getStageSafeInsets().top, w: bar.offsetWidth || 120, h: bar.offsetHeight || 36 });
        layout.barX = brc.x;
        layout.barY = brc.y;
      }
      barDragging = true;
      barDragTid = tid;
      barLx = cx;
      barLy = cy;
      barTotalMove = 0;
    }
    function moveBarDrag(cx, cy) {
      var d = window.__omniToStageDelta(cx - barLx, cy - barLy);
      barLx = cx; barLy = cy;
      barTotalMove += Math.hypot(d.dx, d.dy);
      if (barTotalMove >= 8) {
        suppressColClick = true;
        bar.classList.add('active-drag');
        var st = window.__omniStageSize();
        var bw = bar.offsetWidth || 80;
        var bh = bar.offsetHeight || 34;
        layout.barX = Math.max(2, Math.min(Math.max(2, st.w - bw - 2), (layout.barX || 0) + d.dx));
        layout.barY = Math.max(2, Math.min(Math.max(2, st.h - bh - 2), (layout.barY || 0) + d.dy));
        applyCtrlLayout();
      }
    }
    function endBarDrag() {
      if (!barDragging) return;
      barDragging = false;
      barDragTid = null;
      bar.classList.remove('active-drag');
      if (barTotalMove >= 8) saveLayout();
    }
    bar.addEventListener('touchstart', function (e) {
      if (!barCollapsed && !(e.target && e.target.closest && e.target.closest('#ob-col'))) return;
      var t = e.changedTouches[0];
      if (t) startBarDrag(t.clientX, t.clientY, t.identifier);
    }, { passive: true });
    bar.addEventListener('touchmove', function (e) {
      if (!barDragging) return;
      var t = null;
      for (var i = 0; i < e.touches.length; i++) {
        if (e.touches[i].identifier === barDragTid) { t = e.touches[i]; break; }
      }
      if (!t) return;
      moveBarDrag(t.clientX, t.clientY);
      if (barTotalMove >= 8) e.preventDefault();
    }, { passive: false });
    bar.addEventListener('touchend', endBarDrag, { passive: true });
    bar.addEventListener('touchcancel', endBarDrag, { passive: true });
    bar.addEventListener('mousedown', function (e) {
      if (!barCollapsed && !(e.target && e.target.closest && e.target.closest('#ob-col'))) return;
      startBarDrag(e.clientX, e.clientY, 'mouse');
      var onM = function (ev) { if (barDragging) moveBarDrag(ev.clientX, ev.clientY); };
      var onU = function () { endBarDrag(); window.removeEventListener('mousemove', onM); window.removeEventListener('mouseup', onU); };
      window.addEventListener('mousemove', onM);
      window.addEventListener('mouseup', onU);
    });

    colBtn.onclick = function () {
      if (suppressColClick) { suppressColClick = false; return; }
      barCollapsed = !barCollapsed;
      bar.classList.toggle('collapsed', barCollapsed);
      colBtn.textContent = barCollapsed ? '› 🎮' : '‹';
      if (barCollapsed) { moreMenu.classList.remove('open'); moreBtn.classList.remove('on'); }
      [padBtn, skipBtn, audioBtn, spdBtn, cheatBtn, cfgBtn, moreBtn, homeBtn].forEach(function (b) {
        if (!b) return;
        if (cfg.isRemoteStream && b === spdBtn) return;
        if (!cfg.isRemoteStream && b === audioBtn) return;
        b.style.display = barCollapsed ? 'none' : '';
      });
      applyCtrlLayout();
      bumpIdleFade();
    };

    // Feature #3: Shortcuts & Virtual Keyboard Drawer
    function sendTap(code, key, kc) {
      sendKey(code, key, kc, true);
      setTimeout(function () { sendKey(code, key, kc, false); }, 55);
    }
    function sendTextString(txt) {
      if (!txt) return;
      if (typeof window.__omniRemoteText === 'function') {
        window.__omniRemoteText(txt);
      } else {
        for (var i = 0; i < txt.length; i++) {
          var ch = txt[i];
          var kc = ch.toUpperCase().charCodeAt(0);
          sendKey('', ch, kc, true);
          sendKey('', ch, kc, false);
        }
      }
    }
    var okInput = root.querySelector('#ok-input');
    var okCtrlBtn = root.querySelector('#ok-ctrl-hold');
    kbdBtn.onclick = function () {
      moreMenu.classList.remove('open');
      if (moreBtn) moreBtn.classList.remove('on');
      var show = !kbdPanel.classList.contains('open');
      kbdPanel.classList.toggle('open', show);
      cfgPanel.classList.remove('open');
      kbdBtn.classList.toggle('on', show);
      cfgBtn.classList.remove('on');
      if (show) clampPanelPos(kbdPanel);
      bumpIdleFade();
    };
    root.querySelector('#ok-close').onclick = function () {
      kbdPanel.classList.remove('open');
      kbdBtn.classList.remove('on');
      bumpIdleFade();
    };
    root.querySelector('#ok-send').onclick = function () {
      var val = okInput.value || '';
      if (!val) return;
      sendTextString(val);
      okInput.value = '';
      showToast('⌨️ Đã gửi "' + val + '" vào game.', 1600);
    };
    okInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        root.querySelector('#ok-send').click();
      }
    });
    kbdPanel.querySelectorAll('[data-tap]').forEach(function (b) {
      var p = b.dataset.tap.split('|');
      b.onclick = function () {
        sendTap(p[0], p[1], parseInt(p[2], 10));
        showToast('⌨️ Đã bấm ' + b.textContent, 1100);
      };
    });
    root.querySelector('#ok-alt-enter').onclick = function () {
      sendKey('AltLeft', 'Alt', 18, true);
      setTimeout(function () {
        sendKey('Enter', 'Enter', 13, true);
        setTimeout(function () {
          sendKey('Enter', 'Enter', 13, false);
          sendKey('AltLeft', 'Alt', 18, false);
        }, 65);
      }, 35);
      showToast('⌨️ Đã gửi tổ hợp Alt+Enter (toàn màn hình game).', 1800);
    };
    okCtrlBtn.onclick = function () {
      ctrlHeld = !ctrlHeld;
      okCtrlBtn.classList.toggle('on', ctrlHeld);
      okCtrlBtn.textContent = ctrlHeld ? 'Ctrl (Đang giữ)' : 'Ctrl (Bỏ thoại)';
      sendKeySource('kbd_ctrl', 'ControlLeft', 'Control', 17, ctrlHeld);
    };

    // Feature #2 & #5: Audio Volume, Laptop Mute & Touch Layout Customizer
    var ocVol = root.querySelector('#oc-vol');
    var ocVolVal = root.querySelector('#oc-vol-val');
    var ocLaptopMute = root.querySelector('#oc-laptop-mute');
    var ocScale = root.querySelector('#oc-scale');
    var ocScaleVal = root.querySelector('#oc-scale-val');
    var ocAlpha = root.querySelector('#oc-alpha');
    var ocAlphaVal = root.querySelector('#oc-alpha-val');
    var ocAudioStat = root.querySelector('#oc-audio-stat');
    var audioStatTimer = null;

    function refreshAudioStat() {
      if (!cfg.isRemoteStream || !ocAudioStat) return;
      if (typeof window.__omniAudioStatus === 'function') {
        ocAudioStat.textContent = window.__omniAudioStatus();
      }
    }

    var ocBtnSzSel = root.querySelector('#oc-btn-sz-sel');
    var ocBtnSzRng = root.querySelector('#oc-btn-sz-rng');
    var ocBtnSzVal = root.querySelector('#oc-btn-sz-val');
    var ocBtnSzRst = root.querySelector('#oc-btn-sz-rst');
    var oeLabel = root.querySelector('#oe-label');
    var oeSzVal = root.querySelector('#oe-sz-val');

    function encodeTarget(t) {
      if (!t || t.kind === 'left') return 'left';
      if (t.kind === 'right') return 'right';
      return 'custom:' + t.id;
    }
    function decodeTarget(val) {
      if (!val || val === 'left') return { kind: 'left', label: 'D-Pad' };
      if (val === 'right') return { kind: 'right', label: 'Cụm 4 nút' };
      var id = val.slice(7);
      var b = gameBtns.buttons.find(function (it) { return it.id === id; });
      return b ? { kind: 'custom', id: b.id, label: b.label } : { kind: 'left', label: 'D-Pad' };
    }
    function getTargetScale(t) {
      if (!t || t.kind === 'left') return clampBtnScale(layout.leftScale || 1.0);
      if (t.kind === 'right') return clampBtnScale(layout.rightScale || 1.0);
      var b = gameBtns.buttons.find(function (it) { return it.id === t.id; });
      return b ? clampBtnScale(b.scale || 1.0) : 1.0;
    }
    function setTargetScale(t, val) {
      var s = clampBtnScale(val);
      if (!t || t.kind === 'left') {
        layout.leftScale = s;
        saveLayout();
      } else if (t.kind === 'right') {
        layout.rightScale = s;
        saveLayout();
      } else {
        var b = gameBtns.buttons.find(function (it) { return it.id === t.id; });
        if (b) { b.scale = s; saveGameBtns(); }
      }
      applyCtrlLayout();
      syncPerBtnSizeUi();
    }
    function refreshSelectedHighlight() {
      leftHost.classList.remove('omni-selected');
      rightCtrl.classList.remove('omni-selected');
      root.querySelectorAll('.omni-act-btn,.omni-cbtn').forEach(function (el) { el.classList.remove('omni-selected'); });
      if (!editMode || !selectedBtnTarget) return;
      if (selectedBtnTarget.kind === 'left') {
        leftHost.classList.add('omni-selected');
      } else if (selectedBtnTarget.kind === 'right') {
        rightCtrl.classList.add('omni-selected');
      } else if (selectedBtnTarget.kind === 'custom') {
        var cb = customLayer.querySelector('.omni-cbtn[data-bid="' + selectedBtnTarget.id + '"]');
        if (cb) cb.classList.add('omni-selected');
      }
    }
    function populateBtnSizeSelect() {
      if (!ocBtnSzSel) return;
      var prev = encodeTarget(selectedBtnTarget);
      ocBtnSzSel.innerHTML = '';
      var fixed = [
        ['left', 'D-Pad / Joystick (Cả cụm)'],
        ['right', 'Cụm 4 nút (Z / X / Space / Shift)']
      ];
      fixed.forEach(function (f) {
        var o = document.createElement('option');
        o.value = f[0]; o.textContent = f[1];
        ocBtnSzSel.appendChild(o);
      });
      gameBtns.buttons.forEach(function (b) {
        var o = document.createElement('option');
        o.value = 'custom:' + b.id;
        o.textContent = 'Riêng: ' + b.label;
        ocBtnSzSel.appendChild(o);
      });
      var exists = Array.prototype.some.call(ocBtnSzSel.options, function (o) { return o.value === prev; });
      ocBtnSzSel.value = exists ? prev : 'left';
      selectedBtnTarget = decodeTarget(ocBtnSzSel.value);
    }
    function syncPerBtnSizeUi() {
      var pct = Math.round(getTargetScale(selectedBtnTarget) * 100);
      if (ocBtnSzRng) ocBtnSzRng.value = String(pct);
      if (ocBtnSzVal) ocBtnSzVal.textContent = pct + '%';
      if (oeSzVal) oeSzVal.textContent = pct + '%';
      if (oeLabel) oeLabel.textContent = '✋ ' + (selectedBtnTarget ? selectedBtnTarget.label : 'Nút');
      refreshSelectedHighlight();
    }
    function selectEditTarget(t) {
      selectedBtnTarget = t;
      if (ocBtnSzSel) ocBtnSzSel.value = encodeTarget(t);
      syncPerBtnSizeUi();
    }
    ocBtnSzSel.onchange = function () {
      selectedBtnTarget = decodeTarget(ocBtnSzSel.value);
      syncPerBtnSizeUi();
    };
    ocBtnSzRng.oninput = function () {
      setTargetScale(selectedBtnTarget, (parseInt(ocBtnSzRng.value, 10) || 100) / 100);
    };
    ocBtnSzRst.onclick = function () { setTargetScale(selectedBtnTarget, 1.0); };
    root.querySelector('#oe-sz-minus').onclick = function () {
      setTargetScale(selectedBtnTarget, getTargetScale(selectedBtnTarget) - 0.1);
    };
    root.querySelector('#oe-sz-plus').onclick = function () {
      setTargetScale(selectedBtnTarget, getTargetScale(selectedBtnTarget) + 0.1);
    };

    function syncEqUi() {
      if (!ocEqBtns || !ocEqBtns.length) return;
      var cur = (typeof window.__omniGetEq === 'function') ? window.__omniGetEq() : (localStorage.getItem('omni_ios_eq') || 'flat');
      ocEqBtns.forEach(function (b) {
        b.className = 'op-btn ' + (b.dataset.eq === cur ? 'pri' : '');
      });
    }
    if (ocEqBtns && ocEqBtns.length) {
      ocEqBtns.forEach(function (b) {
        b.onclick = function () {
          var preset = b.dataset.eq || 'flat';
          if (typeof window.__omniSetEq === 'function') window.__omniSetEq(preset);
          syncEqUi();
          showToast('🎛 EQ âm thanh: ' + b.textContent, 1400);
        };
      });
    }
    function syncCfgUi() {
      refreshAudioStat();
      if (cfg.isRemoteStream && typeof window.__omniGetVolume === 'function') {
        var pct = Math.round(window.__omniGetVolume() * 100);
        ocVol.value = String(pct);
        ocVolVal.textContent = pct > 100 ? (pct + '% ⚡') : (pct + '%');
      }
      if (cfg.isRemoteStream) syncEqUi();
      if (cfg.isRemoteStream && typeof window.__omniGetLaptopMute === 'function') {
        var lm = window.__omniGetLaptopMute();
        ocLaptopMute.textContent = lm ? '🔇 Đang tắt tiếng Laptop (chỉ iPhone nghe)' : '🔊 Đang phát tiếng cả Laptop & iPhone';
        ocLaptopMute.className = 'op-btn ' + (lm ? 'ok' : 'warn');
      }
      var scPct = Math.round((layout.scale || 1) * 100);
      var opPct = Math.round((layout.opacity || 0.8) * 100);
      ocScale.value = String(scPct);
      ocScaleVal.textContent = scPct + '%';
      ocAlpha.value = String(opPct);
      ocAlphaVal.textContent = opPct + '%';
      populateBtnSizeSelect();
      syncPerBtnSizeUi();
      syncZoomUi();
      syncHapticUi();
      syncAutoFadeUi();
      syncFpsHudUi();
      syncPresetUi();
    }

    cfgBtn.onclick = function () {
      moreMenu.classList.remove('open');
      if (moreBtn) moreBtn.classList.remove('on');
      var show = !cfgPanel.classList.contains('open');
      cfgPanel.classList.toggle('open', show);
      kbdPanel.classList.remove('open');
      cfgBtn.classList.toggle('on', show);
      kbdBtn.classList.remove('on');
      if (audioStatTimer) { clearInterval(audioStatTimer); audioStatTimer = null; }
      if (show) {
        syncCfgUi();
        clampPanelPos(cfgPanel);
        if (cfg.isRemoteStream) audioStatTimer = setInterval(refreshAudioStat, 1000);
      }
      bumpIdleFade();
    };
    root.querySelector('#oc-close').onclick = function () {
      cfgPanel.classList.remove('open');
      cfgBtn.classList.remove('on');
      if (audioStatTimer) { clearInterval(audioStatTimer); audioStatTimer = null; }
      bumpIdleFade();
    };
    ocVol.oninput = function () {
      var pct = parseInt(ocVol.value, 10) || 0;
      ocVolVal.textContent = pct > 100 ? (pct + '% ⚡') : (pct + '%');
      if (typeof window.__omniSetVolume === 'function') window.__omniSetVolume(pct / 100);
    };
    ocLaptopMute.onclick = function () {
      var cur = typeof window.__omniGetLaptopMute === 'function' ? window.__omniGetLaptopMute() : true;
      var next = !cur;
      if (typeof window.__omniSetLaptopMute === 'function') window.__omniSetLaptopMute(next);
      syncCfgUi();
      showToast(next ? '🔇 Đã tắt tiếng game trên loa Laptop.' : '🔊 Đã bật lại tiếng game trên loa Laptop.', 2000);
    };
    ocScale.oninput = function () {
      var pct = parseInt(ocScale.value, 10) || 100;
      ocScaleVal.textContent = pct + '%';
      layout.scale = pct / 100;
      applyCtrlLayout();
      saveLayout();
    };
    ocAlpha.oninput = function () {
      var pct = parseInt(ocAlpha.value, 10) || 80;
      ocAlphaVal.textContent = pct + '%';
      layout.opacity = pct / 100;
      applyCtrlLayout();
      saveLayout();
    };
    function setEditMode(on) {
      editMode = !!on;
      editBanner.style.display = editMode ? 'flex' : 'none';
      leftHost.classList.toggle('omni-editing', editMode);
      rightCtrl.classList.toggle('omni-editing', editMode);
      if (editMode) {
        releaseAllHeldKeys();
        dirState.u = dirState.d = dirState.l = dirState.r = false;
        ctrlHeld = false;
        if (okCtrlBtn) { okCtrlBtn.classList.remove('on'); okCtrlBtn.textContent = 'Ctrl (Bỏ thoại)'; }
        padVisible = true;
        pad.style.display = '';
        padBtn.classList.add('on');
        cfgPanel.classList.remove('open');
        cfgBtn.classList.remove('on');
      }
      applyCtrlLayout();
      bumpIdleFade();
    }
    function resetLayout() {
      releaseAllHeldKeys();
      dirState.u = dirState.d = dirState.l = dirState.r = false;
      layout = Object.assign({}, DEFAULT_LAYOUT);
      layout.preset = isUnityEngine ? 'unity' : 'rpg';
      gameBtns.buttons.forEach(function (b) { b.scale = 1.0; });
      saveGameBtns();
      saveLayout();
      applyActionPresetMappings();
      applyCtrlLayout();
      applyMouseDockPos();
      syncCfgUi();
      showToast('↺ Đã đặt lại vị trí, kích thước (tất cả cụm/nút) và độ mờ mặc định.', 1800);
    }
    root.querySelector('#oc-edit').onclick = function () { setEditMode(true); };
    root.querySelector('#oc-reset').onclick = resetLayout;
    root.querySelector('#oe-reset').onclick = resetLayout;
    root.querySelector('#oe-done').onclick = function () { setEditMode(false); showToast('✅ Đã lưu bố cục nút vừa tay!', 1500); };

    // Per-game custom button rendering, dragging, manual builder & auto-scanner
    var ocBtnKey = root.querySelector('#oc-btn-key');
    var ocBtnLbl = root.querySelector('#oc-btn-lbl');
    var ocBtnMode = root.querySelector('#oc-btn-mode');
    var ocBtnCol = root.querySelector('#oc-btn-col');
    var ocChips = root.querySelector('#oc-custom-chips');
    KEY_CATALOG.forEach(function (k) {
      var opt = document.createElement('option');
      opt.value = k[0] + '|' + k[1] + '|' + k[2] + '|' + k[3];
      opt.textContent = k[3];
      ocBtnKey.appendChild(opt);
    });

    function defaultCustomPos(idx, existingList) {
      var st = window.__omniStageSize();
      var sc = getBaseCtrlScale(st);
      var bw = 66 * sc, bh = 40 * sc;
      var occupied = [];
      (existingList || gameBtns.buttons).forEach(function (it) {
        var rx = typeof it.rx === 'number' ? it.rx * st.w : it.x;
        var ry = typeof it.ry === 'number' ? it.ry * st.h : it.y;
        if (isFinite(rx) && isFinite(ry)) occupied.push({ x: rx, y: ry, w: bw, h: bh });
      });
      return findSafeCustomPos(occupied, bw, bh, st, sc);
    }

    function tidyCustomButtons() {
      var st = window.__omniStageSize();
      var sc = getBaseCtrlScale(st);
      var bw = 66 * sc, bh = 40 * sc;
      var occupied = [];
      gameBtns.buttons.forEach(function (b) {
        var pos = findSafeCustomPos(occupied, bw, bh, st, sc);
        b.x = pos.x; b.y = pos.y;
        b.rx = pos.x / Math.max(1, st.w);
        b.ry = pos.y / Math.max(1, st.h);
        b.userPlaced = false;
        occupied.push({ x: pos.x, y: pos.y, w: bw, h: bh });
      });
      saveGameBtns();
      renderCustomButtons();
      showToast('📐 Đã xếp gọn ' + gameBtns.buttons.length + ' nút (không đè lên D-Pad / Z-X)!', 1800);
    }

    function renderCustomButtons() {
      // Always release any held custom keys BEFORE wiping DOM to avoid stuck keys!
      releaseSourcePrefix('cbtn_');
      customLayer.innerHTML = '';
      ocChips.innerHTML = '';
      if (!gameBtns.buttons.length) {
        ocChips.innerHTML = '<span style="font-size:11.5px;color:#94a3b8">Chưa có nút riêng nào. Bấm ✨ Tự đọc game hoặc ➕ Thêm bên dưới.</span>';
      }
      var stNow = window.__omniStageSize();
      var placedSeed = [];
      gameBtns.buttons.forEach(function (b) {
        if (typeof b.rx !== 'number' && typeof b.x === 'number' && typeof b.y === 'number') {
          b.rx = b.x / Math.max(1, stNow.w);
          b.ry = b.y / Math.max(1, stNow.h);
        }
        if (typeof b.rx !== 'number' || typeof b.ry !== 'number') {
          var p = defaultCustomPos(placedSeed.length, placedSeed);
          b.x = p.x; b.y = p.y;
          b.rx = p.x / Math.max(1, stNow.w);
          b.ry = p.y / Math.max(1, stNow.h);
        }
        placedSeed.push(b);
        var el = document.createElement('div');
        el.className = 'omni-cbtn' + (editMode ? ' omni-editing' : '');
        el.dataset.bid = b.id;
        el.style.background = b.color || '#0284c7';
        el.textContent = b.label;
        var held = false;
        var srcId = 'cbtn_' + b.id;

        function fireComboAltEnter() {
          sendKey('AltLeft', 'Alt', 18, true);
          setTimeout(function () {
            sendKey('Enter', 'Enter', 13, true);
            setTimeout(function () {
              sendKey('Enter', 'Enter', 13, false);
              sendKey('AltLeft', 'Alt', 18, false);
            }, 65);
          }, 35);
        }

        // Dragging during editMode with dedicated touch identifier + 55ms anti-bounce
        var dragging = false, dragTid = null, lx = 0, ly = 0;
        var pressTid = null, lastReleaseAt = 0;
        el.addEventListener('touchstart', function (e) {
          e.preventDefault(); e.stopPropagation();
          var t = e.changedTouches[0];
          if (editMode) {
            selectEditTarget({ kind: 'custom', id: b.id, label: b.label });
            dragging = true;
            dragTid = t.identifier;
            lx = t.clientX;
            ly = t.clientY;
            var curRc = getStageElementRect(el, { x: b.x || 0, y: b.y || 58, w: 60, h: 40 });
            b.x = curRc.x; b.y = curRc.y;
            return;
          }
          if (b.code === 'COMBO_ALT_ENTER') {
            var nowC = performance.now();
            if (nowC - lastReleaseAt < 180) return;
            lastReleaseAt = nowC;
            el.classList.add('active');
            fireComboAltEnter();
            setTimeout(function () { el.classList.remove('active'); }, 150);
            return;
          }
          if (b.toggle) {
            held = !held;
            el.classList.toggle('active', held);
            triggerHaptic('med');
            sendKeySource(srcId, b.code, b.key, b.keyCode, held);
          } else if (pressTid === null && (performance.now() - lastReleaseAt >= 90)) {
            pressTid = t.identifier;
            el.classList.add('active');
            triggerHaptic('med');
            sendKeySource(srcId, b.code, b.key, b.keyCode, true);
          }
        }, { passive: false });

        el.addEventListener('touchmove', function (e) {
          if (!editMode || !dragging) return;
          e.preventDefault(); e.stopPropagation();
          var t = null;
          for (var i = 0; i < e.touches.length; i++) {
            if (e.touches[i].identifier === dragTid) { t = e.touches[i]; break; }
          }
          if (!t) return;
          var d = window.__omniToStageDelta(t.clientX - lx, t.clientY - ly);
          lx = t.clientX; ly = t.clientY;
          var st = window.__omniStageSize();
          var sc = getBaseCtrlScale(st) * clampBtnScale(b.scale || 1.0);
          var bw = (el.offsetWidth || 60) * sc;
          var bh = (el.offsetHeight || 40) * sc;
          // Free placement anywhere on screen once user drags it!
          b.userPlaced = true;
          b.x = Math.max(0, Math.min(Math.max(0, st.w - bw), (b.x || 0) + d.dx));
          b.y = Math.max(0, Math.min(Math.max(0, st.h - bh), (b.y || 58) + d.dy));
          b.rx = b.x / Math.max(1, st.w);
          b.ry = b.y / Math.max(1, st.h);
          applyCtrlLayout();
        }, { passive: false });

        function endBtnTouch(e) {
          if (e) { e.preventDefault(); e.stopPropagation(); }
          if (editMode) {
            if (dragging) { dragging = false; dragTid = null; saveGameBtns(); }
            return;
          }
          if (!b.toggle && b.code !== 'COMBO_ALT_ENTER' && pressTid !== null) {
            var match = !e;
            if (e) {
              for (var i = 0; i < e.changedTouches.length; i++) {
                if (e.changedTouches[i].identifier === pressTid) { match = true; break; }
              }
            }
            if (match) {
              pressTid = null;
              lastReleaseAt = performance.now();
              el.classList.remove('active');
              sendKeySource(srcId, b.code, b.key, b.keyCode, false);
            }
          }
        }
        el.addEventListener('touchend', endBtnTouch, { passive: false });
        el.addEventListener('touchcancel', function () { endBtnTouch(null); });
        customLayer.appendChild(el);

        // Chip inside settings drawer
        var chip = document.createElement('span');
        chip.className = 'omni-chip';
        chip.style.borderColor = b.color || '#0284c7';
        chip.appendChild(document.createTextNode(b.label + (b.toggle ? ' ⟳' : '')));
        var del = document.createElement('button');
        del.textContent = '✕';
        del.onclick = function () {
          releaseSourcePrefix(srcId);
          gameBtns.buttons = gameBtns.buttons.filter(function (it) { return it.id !== b.id; });
          saveGameBtns();
          renderCustomButtons();
        };
        chip.appendChild(del);
        ocChips.appendChild(chip);
      });
      applyCtrlLayout();
      populateBtnSizeSelect();
      syncPerBtnSizeUi();
    }

    var origSetEditMode = setEditMode;
    setEditMode = function (on) {
      origSetEditMode(on);
      customLayer.querySelectorAll('.omni-cbtn').forEach(function (el) {
        el.classList.toggle('omni-editing', !!on);
      });
      applyCtrlLayout();
      syncPerBtnSizeUi();
    };

    root.querySelector('#oc-btn-add').onclick = function () {
      if (gameBtns.buttons.length >= MAX_CUSTOM_BTNS) {
        showToast('⚠ Tối đa ' + MAX_CUSTOM_BTNS + ' nút riêng để không che màn hình & nút mặc định. Hãy xóa bớt nút cũ.', 2600);
        return;
      }
      var parts = (ocBtnKey.value || '').split('|');
      if (parts.length < 4) return;
      var code = parts[0], key = parts[1], kc = parseInt(parts[2], 10), defLbl = parts[3];
      var lbl = (ocBtnLbl.value || '').trim() || defLbl;
      var st = window.__omniStageSize();
      var pos = defaultCustomPos(gameBtns.buttons.length);
      gameBtns.initialized = true;
      gameBtns.buttons.push({
        id: 'u_' + Date.now() + '_' + Math.floor(Math.random() * 999),
        label: lbl.slice(0, 12),
        code: code,
        key: key,
        keyCode: kc,
        color: ocBtnCol.value || '#0284c7',
        toggle: ocBtnMode.value === '1',
        x: pos.x,
        y: pos.y,
        rx: pos.x / Math.max(1, st.w),
        ry: pos.y / Math.max(1, st.h)
      });
      ocBtnLbl.value = '';
      saveGameBtns();
      renderCustomButtons();
      showToast('✅ Đã thêm nút "' + lbl + '" vào vùng trống an toàn.', 1800);
    };
    root.querySelector('#oc-btn-tidy').onclick = tidyCustomButtons;
    root.querySelector('#oc-btn-clear').onclick = function () {
      releaseSourcePrefix('cbtn_');
      gameBtns.initialized = true;
      gameBtns.buttons = [];
      saveGameBtns();
      renderCustomButtons();
      showToast('🗑 Đã xóa toàn bộ nút riêng (các nút mặc định giữ nguyên).', 1800);
    };

    function mergeDetected(list, maxAdd) {
      var added = 0;
      var st = window.__omniStageSize();
      (list || []).forEach(function (d) {
        if (maxAdd && added >= maxAdd) return;
        if (gameBtns.buttons.length >= MAX_CUSTOM_BTNS) return;
        if (gameBtns.buttons.some(function (b) { return b.code === d.code; })) return;
        var pos = defaultCustomPos(gameBtns.buttons.length);
        gameBtns.buttons.push({
          id: d.id || ('a_' + d.code + '_' + Date.now() + '_' + added),
          label: String(d.label || d.code).slice(0, 12),
          code: d.code,
          key: d.key,
          keyCode: d.keyCode,
          color: d.color || '#0284c7',
          toggle: !!d.toggle,
          x: pos.x,
          y: pos.y,
          rx: pos.x / Math.max(1, st.w),
          ry: pos.y / Math.max(1, st.h)
        });
        added++;
      });
      return added;
    }

    function detectOfflineMvMzKeys() {
      var out = [];
      try {
        var km = window.Input && window.Input.keyMapper;
        if (km) {
          Object.keys(km).forEach(function (k) {
            var kc = parseInt(k, 10);
            var nm = String(km[k] || '');
            if (kc >= 65 && kc <= 90 && kc !== 90 && kc !== 88) {
              var ch = String.fromCharCode(kc);
              out.push({ id: 'mv_' + ch, label: ch + (nm && nm.toLowerCase() !== ch.toLowerCase() ? ' (' + nm.slice(0, 5) + ')' : ''), code: 'Key' + ch, key: ch.toLowerCase(), keyCode: kc, color: '#0284c7', toggle: false });
            } else if (kc === 17) {
              out.push({ id: 'mv_ctrl', label: 'Ctrl Skip', code: 'ControlLeft', key: 'Control', keyCode: 17, color: '#d97706', toggle: true });
            }
          });
        }
      } catch (e) {}
      return out.slice(0, 6);
    }

    function autoDetectGameButtons(isManual) {
      if (!isManual && gameBtns.initialized) return;
      function finish(list) {
        var added = mergeDetected(list, isManual ? 8 : 4);
        gameBtns.initialized = true;
        saveGameBtns();
        renderCustomButtons();
        if (added > 0) {
          showToast('✨ Đã tự thêm ' + added + ' nút phù hợp cho game (vào ⚙️ để chỉnh/xóa).', 2800);
        } else if (isManual) {
          showToast('Không tìm thấy thêm phím mới nào trong game.', 2000);
        }
      }
      if (cfg.controlsApiUrl) {
        fetch(cfg.controlsApiUrl, { cache: 'no-store' })
          .then(function (r) { return r.json(); })
          .then(function (d) { finish((d && d.detected) || []); })
          .catch(function () { if (isManual) finish([]); });
      } else {
        setTimeout(function () { finish(detectOfflineMvMzKeys()); }, isManual ? 50 : 1200);
      }
    }
    root.querySelector('#oc-btn-scan').onclick = function () { autoDetectGameButtons(true); };

    audioBtn.onclick = function () {
      var on = typeof window.__omniToggleAudio === 'function' ? window.__omniToggleAudio() : false;
      audioBtn.textContent = on ? '🔊' : '🔇';
      audioBtn.classList.toggle('on', on);
      var stat = (on && typeof window.__omniAudioStatus === 'function') ? ('\n' + window.__omniAudioStatus()) : '';
      showToast((on ? '🔊 Đã bật tiếng game trên iPhone (Laptop im lặng).' : '🔇 Đã tắt tiếng game trên iPhone.') + stat, 2600);
      refreshAudioStat();
    };

    padBtn.onclick = function () {
      padVisible = !padVisible;
      if (!padVisible) {
        releaseAllHeldKeys();
        dirState.u = dirState.d = dirState.l = dirState.r = false;
      }
      localStorage.setItem('omni_ios_pad_vis', padVisible ? '1' : '0');
      pad.style.display = padVisible ? '' : 'none';
      padBtn.classList.toggle('on', padVisible);
      bumpIdleFade();
    };

    styleBtn.onclick = function () {
      dpadStyle = (dpadStyle === 'DPAD') ? 'JOYSTICK' : 'DPAD';
      localStorage.setItem('omni_ios_dpad', dpadStyle);
      padVisible = true;
      pad.style.display = '';
      padBtn.classList.add('on');
      renderLeftController();
    };

    mouseBtn.onclick = function () {
      setMouseVisible(!mouseVisible);
    };

    // Force-Landscape Rotation Button (works EVEN when iPhone Portrait Orientation Lock is ON!)
    rotBtn.onclick = function () {
      rotMode = (rotMode === 0) ? 90 : (rotMode === 90 ? -90 : 0);
      rotBtn.classList.toggle('on', rotMode !== 0);
      rotBtn.textContent = rotMode === 90 ? '🔄 Ngang ↻' : (rotMode === -90 ? '🔄 Ngang ↺' : '🔄 Ngang');

      // In OmniPlay .ipa, ask native UIKit to override Portrait Lock into real hardware landscape!
      if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.omniNav) {
        var navCmd = rotMode === 90 ? 'landscape_right' : (rotMode === -90 ? 'landscape_left' : 'orientation_auto');
        try { window.webkit.messageHandlers.omniNav.postMessage(navCmd); } catch (e) {}
      }

      applyStageLayout();
      setTimeout(applyStageLayout, 250);

      if (rotMode === 90) {
        showToast('🔄 Đã xoay ngang (không cần tắt Khóa dọc!). Bấm lần nữa để đảo chiều 180°.', 2400);
      } else if (rotMode === -90) {
        showToast('🔄 Đã đảo chiều ngang 180° (bấm lần nữa để trả về hướng mặc định).', 2000);
      } else {
        showToast('📱 Đã trả về hướng màn hình mặc định.', 1600);
      }
    };

    // Fullscreen Button (Native Fullscreen API where supported + Immersive Safari Maximize)
    fsBtn.onclick = function () {
      var docEl = document.documentElement;
      var nativeFs = document.fullscreenElement || document.webkitFullscreenElement;
      fullMode = !fullMode;

      if (fullMode) {
        var reqFs = docEl.requestFullscreen || docEl.webkitRequestFullscreen;
        if (reqFs && !nativeFs) {
          try {
            var p = reqFs.call(docEl);
            if (p && typeof p.catch === 'function') p.catch(function () {});
          } catch (e) {}
        }
      } else if (nativeFs) {
        var exitFs = document.exitFullscreen || document.webkitExitFullscreen;
        if (exitFs) {
          try { exitFs.call(document); } catch (e) {}
        }
      }

      docEl.classList.toggle('omni-immersive-fs', fullMode);
      fsBtn.classList.toggle('on', fullMode);
      try { window.scrollTo(0, 1); } catch (e) {}
      applyStageLayout();
      window.dispatchEvent(new CustomEvent('omni-fullscreen', { detail: { active: fullMode } }));

      var isIpa = !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.omniNav);
      var isStandalone = !!window.navigator.standalone;
      if (fullMode && !isIpa && !isStandalone && !(document.fullscreenElement || document.webkitFullscreenElement)) {
        showToast('⛶ Đã mở rộng khung hình tối đa! Mẹo Safari iPhone: bấm nút Aa / ⋯ → Ẩn thanh công cụ (hoặc Chia sẻ ⬆ → Thêm vào MH chính) để ẩn 100% thanh địa chỉ.', 4800);
      }
    };

    spdBtn.onclick = function () {
      speedIdx = (speedIdx + 1) % speeds.length;
      var s = speeds[speedIdx];
      spdBtn.textContent = s + '×';
      if (window.__omniSetSpeed) window.__omniSetSpeed(s);
    };

    cheatBtn.onclick = function () {
      if (window.__omniCheat) { window.__omniCheat.toggle(); return; }
      var s = document.createElement('script');
      s.src = (cfg.cheatScriptUrl || '/__omni__/omni_cheat.js') + '?' + Date.now();
      (document.head || document.documentElement).appendChild(s);
    };

    homeBtn.onclick = function () {
      var doExit = function () {
        if (typeof window.__omniQuitRemote === 'function') {
          window.__omniQuitRemote();
        }
        if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.omniNav) {
          window.webkit.messageHandlers.omniNav.postMessage('close');
        } else {
          location.href = cfg.backUrl || '/';
        }
      };
      if (typeof window.__omniFlushSaves === 'function') {
        window.__omniFlushSaves().then(doExit, doExit);
      } else {
        doExit();
      }
    };

    pad.style.display = padVisible ? '' : 'none';
    padBtn.classList.toggle('on', padVisible);
    // Sync auto-landscape button UI & request hardware landscape inside .ipa on game open
    rotBtn.classList.toggle('on', rotMode !== 0);
    rotBtn.textContent = rotMode === 90 ? '🔄 Ngang ↻' : (rotMode === -90 ? '🔄 Ngang ↺' : '🔄 Ngang');
    if (rotMode === 90 && window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.omniNav) {
      try { window.webkit.messageHandlers.omniNav.postMessage('landscape_right'); } catch (e) {}
    }
    renderLeftController();
    applyActionPresetMappings();
    renderCustomButtons();
    applyStageLayout();
    setTimeout(applyStageLayout, 220);
    applyCtrlLayout();
    if (!hasSavedLayout && isUnityEngine) {
      setMouseVisible(true);
      showToast('🧩 Tự bật bố cục Unity/PC (Chuột ảo + WASD + E/Esc)', 2800);
    }
    autoDetectGameButtons(false);
    bumpIdleFade();
  }

  if (document.body) mountUi();
  else document.addEventListener('DOMContentLoaded', mountUi);
})();
