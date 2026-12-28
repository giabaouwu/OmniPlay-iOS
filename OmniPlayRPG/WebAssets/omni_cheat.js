/*
 * OmniPlay Ultimate Cheat Menu v1.2.0
 * Multi-engine in-game cheat & state editor for:
 * - RPG Maker MV & RPG Maker MZ (11 comprehensive tabs: Quick/God/One-Hit/Free-Shop, Custom Item/Weapon/Armor Spawner,
 *   Gold + Lock, Party/Add-Remove Actors/Exact 8-Stats/States/Equips, Skills Learn/Forget, Variables + Lock,
 *   Switches + Lock, Cheat-Engine Exact Value Scanner & Snapshot/Diff, Battle/Map-Events/Self-Switches/CommonEvents, Teleport)
 * - TyranoBuilder / TyranoScript (f.*, sf.*, tf.* variable editor + Smart Tags + Snapshot/Diff & Value Scanner)
 * - Twine / SugarCube HTML5 (State.variables live editor)
 * - Construct 2/3, Ruffle Flash & General HTML5 (Speed Hack 0.5x..5x + localStorage Inspector & Editor)
 */
(function () {
  'use strict';

  if (window.__omniCheat) {
    window.__omniCheat.toggle();
    return;
  }

  var STORE_PREFIX = 'omni_cheat_v2_' + (location.pathname || 'default') + '_';

  function loadPref(k, defVal) {
    try {
      var raw = localStorage.getItem(STORE_PREFIX + k);
      return raw ? JSON.parse(raw) : defVal;
    } catch (e) {
      return defVal;
    }
  }

  function savePref(k, val) {
    try {
      localStorage.setItem(STORE_PREFIX + k, JSON.stringify(val));
    } catch (e) {}
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function toNum(v, fallback) {
    var cleaned = String(v == null ? '' : v).trim().replace(/,/g, '');
    if (cleaned === '') return fallback !== undefined ? fallback : 0;
    var n = Number(cleaned);
    return isFinite(n) ? n : (fallback !== undefined ? fallback : 0);
  }

  function fmtVal(v) {
    if (v === undefined) return 'undefined';
    if (v === null) return 'null';
    if (typeof v === 'object') {
      try { return JSON.stringify(v); } catch (e) { return '[Object]'; }
    }
    return String(v);
  }

  function detectMode() {
    var cfg = window.__OMNI_CONFIG || {};
    if (cfg.isRemoteStream && cfg.cheatApiUrl) {
      return 'REMOTE_RGSS';
    }
    if (window.SceneManager && window.DataManager && window.Game_Variables) {
      var inGame = !!(window.$gameParty && window.$gameVariables && window.$gameSwitches && window.$dataSystem &&
        !(window.Scene_Title && SceneManager._scene instanceof Scene_Title) &&
        !(window.Scene_Boot && SceneManager._scene instanceof Scene_Boot));
      return inGame ? 'RM' : 'RM_TITLE';
    }
    if (window.TYRANO && TYRANO.kag && TYRANO.kag.stat) return 'TYRANO';
    if ((window.SugarCube && SugarCube.State && SugarCube.State.variables) ||
        (window.State && window.State.variables && typeof window.State.variables === 'object')) {
      return 'SUGARCUBE';
    }
    return 'WEB';
  }

  function getSugarVars() {
    if (window.SugarCube && SugarCube.State && SugarCube.State.variables) return SugarCube.State.variables;
    if (window.State && window.State.variables) return window.State.variables;
    return null;
  }

  var S = {
    open: false,
    tab: 'quick',
    q: '',
    page: 0,
    invKind: 'items',      // items | keyItems | weapons | armors | owned
    namedOnly: true,       // filter out blank / divider / dummy items by default
    varNamedOnly: true,
    swNamedOnly: true,
    spawnQty: 1,
    actorIdx: 0,
    skillFilter: 'all',    // all | learned
    varFilter: 'all',      // all | nonzero | locked
    swFilter: 'all',       // all | on | locked
    diffFilter: 'all',     // all | inc | dec
    speed: 1,
    moveSpeedLock: 0,      // 0 = off, 1..7 = locked move speed
    noclip: false,
    noEnc: false,
    goldLock: null,
    instantText: false,
    oneHitKill: false,
    infMpTp: false,
    alwaysEscape: false,
    godActors: {},
    varLocks: loadPref('vl', {}),
    swLocks: loadPref('sl', {}),
    places: loadPref('places', []),
    snap: null,
    diffList: null,
    scanCandidates: null,
    scanInput: '',
    tpFixPending: false,
    rc: {
      loading: false,
      saving: false,
      loadedOnce: false,
      error: '',
      data: null,
      slot: '',
      invKind: 'items',
      varKind: 'vars',     // vars | sw
      backups: [],
      bakLoading: false,
      bakLoaded: false,
      pending: { gold: null, items: {}, weapons: {}, armors: {}, actors: {}, switches: {}, variables: {} }
    }
  };

  // =========================================================================
  // RPG Maker MV / MZ Engine Hooks
  // =========================================================================
  var rmHooked = false;
  function ensureRmHooks() {
    if (rmHooked || !(window.SceneManager && window.Game_Player && window.Game_BattlerBase)) return;
    rmHooked = true;

    // 1. Pause scene updates while Cheat Menu is open so enemies/timers don't run in background
    if (SceneManager.updateScene) {
      var origUpdateScene = SceneManager.updateScene;
      SceneManager.updateScene = function () {
        if (S.open) return;
        return origUpdateScene.apply(this, arguments);
      };
    }

    // 2. No-Clip & Move Speed Lock & Post-Teleport Safe Tile Snap
    var gp = Game_Player.prototype;
    if (gp.isThrough) {
      var origThrough = gp.isThrough;
      gp.isThrough = function () {
        return S.noclip || origThrough.call(this);
      };
    }
    if (gp.canEncounter) {
      var origCanEnc = gp.canEncounter;
      gp.canEncounter = function () {
        return !S.noEnc && origCanEnc.call(this);
      };
    }
    if (gp.realMoveSpeed) {
      var origMoveSpd = gp.realMoveSpeed;
      gp.realMoveSpeed = function () {
        if (S.moveSpeedLock > 0) return S.moveSpeedLock;
        return origMoveSpd.call(this);
      };
    }
    if (gp.performTransfer) {
      var origTransfer = gp.performTransfer;
      gp.performTransfer = function () {
        var res = origTransfer.apply(this, arguments);
        if (S.tpFixPending) {
          S.tpFixPending = false;
          try { snapPlayerToPassableTile(); } catch (e) {}
        }
        return res;
      };
    }

    // 3. Gold Lock (prevent losing gold when buying or from events)
    if (window.Game_Party && Game_Party.prototype.loseGold) {
      var origLoseGold = Game_Party.prototype.loseGold;
      Game_Party.prototype.loseGold = function (amount) {
        if (S.goldLock !== null) return;
        return origLoseGold.call(this, amount);
      };
    }

    // 4. Variable & Switch Freeze Locks
    if (window.Game_Variables && Game_Variables.prototype.setValue) {
      var origSetVar = Game_Variables.prototype.setValue;
      Game_Variables.prototype.setValue = function (id, val) {
        if (Object.prototype.hasOwnProperty.call(S.varLocks, id)) {
          val = S.varLocks[id];
        }
        return origSetVar.call(this, id, val);
      };
    }
    if (window.Game_Switches && Game_Switches.prototype.setValue) {
      var origSetSw = Game_Switches.prototype.setValue;
      Game_Switches.prototype.setValue = function (id, val) {
        if (Object.prototype.hasOwnProperty.call(S.swLocks, id)) {
          val = S.swLocks[id];
        }
        return origSetSw.call(this, id, val);
      };
    }

    // 5. God Mode (HP never drops) & Infinite MP/TP (0 skill cost)
    var gbb = Game_BattlerBase.prototype;
    if (gbb.setHp) {
      var origSetHp = gbb.setHp;
      gbb.setHp = function (hp) {
        if (this.isActor && this.isActor() && S.godActors[this.actorId()]) {
          hp = this.mhp;
        }
        return origSetHp.call(this, hp);
      };
    }
    if (gbb.setMp) {
      var origSetMp = gbb.setMp;
      gbb.setMp = function (mp) {
        if (this.isActor && this.isActor() && (S.godActors[this.actorId()] || S.infMpTp)) {
          mp = this.mmp;
        }
        return origSetMp.call(this, mp);
      };
    }
    if (gbb.paySkillCost) {
      var origPayCost = gbb.paySkillCost;
      gbb.paySkillCost = function (skill) {
        if (S.infMpTp && this.isActor && this.isActor()) return;
        return origPayCost.call(this, skill);
      };
    }

    // 6. One-Hit Kill (Party attacks deal massive fatal damage to enemies; God actors take 0 damage)
    if (window.Game_Action && Game_Action.prototype.makeDamageValue) {
      var origMakeDmg = Game_Action.prototype.makeDamageValue;
      Game_Action.prototype.makeDamageValue = function (target, critical) {
        var val = origMakeDmg.call(this, target, critical);
        try {
          var subj = this.subject ? this.subject() : null;
          if (S.oneHitKill && subj && subj.isActor && subj.isActor() && target && target.isEnemy && target.isEnemy() && val >= 0 && !this.isRecover()) {
            return Math.max(val, (target.mhp || 999999) + 99999);
          }
          if (target && target.isActor && target.isActor() && S.godActors[target.actorId()] && val > 0 && !this.isRecover()) {
            return 0;
          }
        } catch (e) {}
        return val;
      };
    }

    // 7. 100% Escape Success
    if (window.BattleManager && BattleManager.processEscape) {
      var origEscape = BattleManager.processEscape;
      BattleManager.processEscape = function () {
        if (S.alwaysEscape) this._escapeRatio = 999;
        return origEscape.apply(this, arguments);
      };
    }

    // 8. Instant Dialogue Text
    if (window.Window_Message && Window_Message.prototype) {
      var wm = Window_Message.prototype;
      var origShowFast = wm.updateShowFast;
      wm.updateShowFast = function () {
        if (S.instantText) this._showFast = true;
        return origShowFast ? origShowFast.apply(this, arguments) : undefined;
      };
    }
  }

  function isOnMap() {
    return !!(window.Scene_Map && window.SceneManager && SceneManager._scene instanceof Scene_Map && window.$gameMap && window.$gamePlayer);
  }

  function isTileStandable(x, y) {
    if (!window.$gameMap || !$gameMap.isValid(x, y)) return false;
    var prev = S.noclip;
    S.noclip = false;
    try {
      return [2, 4, 6, 8].some(function (dir) { return $gamePlayer.canPass(x, y, dir); });
    } finally {
      S.noclip = prev;
    }
  }

  function snapPlayerToPassableTile() {
    if (!window.$gameMap || !window.$gamePlayer) return;
    var w = $gameMap.width(), h = $gameMap.height();
    var x = Math.max(0, Math.min(w - 1, $gamePlayer.x));
    var y = Math.max(0, Math.min(h - 1, $gamePlayer.y));
    if (!isTileStandable(x, y)) {
      outer: for (var r = 1; r < 22; r++) {
        for (var dx = -r; dx <= r; dx++) {
          for (var dy = -r; dy <= r; dy++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            if (isTileStandable(x + dx, y + dy)) {
              x += dx;
              y += dy;
              break outer;
            }
          }
        }
      }
    }
    if (x !== $gamePlayer.x || y !== $gamePlayer.y) {
      $gamePlayer.locate(x, y);
    }
  }

  function allPartyGod() {
    if (!window.$gameParty) return false;
    var mem = $gameParty.members();
    return mem.length > 0 && mem.every(function (a) { return !!S.godActors[a.actorId()]; });
  }

  function lockTotalCount() {
    return Object.keys(S.varLocks).length + Object.keys(S.swLocks).length;
  }

  function resetAllCheats() {
    if (S.noclip && isOnMap() && !isTileStandable($gamePlayer.x, $gamePlayer.y)) {
      snapPlayerToPassableTile();
    }
    S.noclip = false;
    S.noEnc = false;
    S.goldLock = null;
    S.instantText = false;
    S.oneHitKill = false;
    S.infMpTp = false;
    S.alwaysEscape = false;
    S.moveSpeedLock = 0;
    S.godActors = {};
    S.varLocks = {};
    S.swLocks = {};
    savePref('vl', S.varLocks);
    savePref('sl', S.swLocks);
    applyGameSpeed(1);
    showToast('Đã tắt toàn bộ Cheat & mở khóa toàn bộ biến/công tắc!');
  }

  function applyGameSpeed(spd) {
    S.speed = spd;
    if (window.__omniSetSpeed) window.__omniSetSpeed(spd);
  }

  function openUniversalFreeShop() {
    if (!window.SceneManager || !window.Scene_Shop) {
      showToast('Game này không hỗ trợ Scene_Shop mặc định.');
      return;
    }
    var goods = [];
    if (window.$dataItems) {
      for (var i = 1; i < $dataItems.length; i++) {
        if ($dataItems[i] && isRealNamedItem($dataItems[i].name)) goods.push([0, i, 1, 0]);
      }
    }
    if (window.$dataWeapons) {
      for (var w = 1; w < $dataWeapons.length; w++) {
        if ($dataWeapons[w] && isRealNamedItem($dataWeapons[w].name)) goods.push([1, w, 1, 0]);
      }
    }
    if (window.$dataArmors) {
      for (var a = 1; a < $dataArmors.length; a++) {
        if ($dataArmors[a] && isRealNamedItem($dataArmors[a].name)) goods.push([2, a, 1, 0]);
      }
    }
    if (!goods.length) {
      showToast('Không tìm thấy dữ liệu vật phẩm để mở Shop.');
      return;
    }
    toggle(false);
    setTimeout(function () {
      try {
        SceneManager.push(Scene_Shop);
        SceneManager.prepareNextScene(goods, false);
      } catch (e) {
        showToast('Không mở được Shop tại cảnh này: ' + e.message);
      }
    }, 50);
  }

  // =========================================================================
  // UI Styling & DOM Construction
  // =========================================================================
  var CSS =
    '#omnic{position:fixed;inset:0;z-index:2147483645;background:rgba(10,13,22,.95);color:#f1f5f9;font:13.5px/1.42 system-ui,-apple-system,sans-serif;display:none;flex-direction:column;user-select:none;-webkit-user-select:none}' +
    '#omnic *{box-sizing:border-box}' +
    '#omnic .hd{display:flex;align-items:center;gap:6px;padding:7px 10px;background:#151b2e;border-bottom:1px solid #283352}' +
    '#omnic .brand{font-weight:700;color:#7ca6ff;font-size:13.5px;white-space:nowrap;margin-right:4px}' +
    '#omnic .tabs{display:flex;gap:5px;overflow-x:auto;flex:1;scrollbar-width:none;-webkit-overflow-scrolling:touch;touch-action:pan-x}' +
    '#omnic .tabs::-webkit-scrollbar{display:none}' +
    '#omnic .tb{flex:0 0 auto;padding:6px 11px;border-radius:16px;background:#222b45;color:#cbd5e1;border:1px solid #303d60;font-size:12.5px;font-weight:600;cursor:pointer}' +
    '#omnic .tb.on{background:#2563eb;border-color:#60a5fa;color:#fff}' +
    '#omnic .close{flex:0 0 auto;padding:6px 12px;border-radius:10px;border:0;background:#dc2626;color:#fff;font-weight:700;font-size:13px;cursor:pointer}' +
    '#omnic .bd{flex:1;min-height:0;overflow-y:auto;padding:10px 14px 28px;-webkit-overflow-scrolling:touch;touch-action:pan-y;overscroll-behavior:contain}' +
    '#omnic .rc-bar{position:sticky;top:-10px;z-index:5;background:#111827;border:1px solid #334155;border-radius:10px;padding:7px 9px;margin:0 0 8px;display:flex;gap:6px;flex-wrap:wrap;align-items:center;box-shadow:0 4px 12px rgba(0,0,0,.4)}' +
    '#omnic .pill{display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border-radius:14px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;font-size:12px;font-weight:600;cursor:pointer}' +
    '#omnic .pill.on{background:#065f46;border-color:#34d399;color:#ecfdf5}' +
    '@media (max-height:460px){#omnic .hd{padding:4px 8px}#omnic .tb{padding:4px 9px;font-size:11.5px}#omnic .close{padding:4px 9px;font-size:12px}#omnic .bd{padding:7px 10px 20px}#omnic h4{margin:8px 0 4px;font-size:12.5px}#omnic .row{padding:5px 3px}}' +
    '#omnic h4{margin:12px 0 6px;font-size:13.5px;color:#fbbf24;border-left:3px solid #fbbf24;padding-left:8px}' +
    '#omnic .card{background:#161d31;border:1px solid #263252;border-radius:10px;padding:8px 10px;margin-bottom:8px}' +
    '#omnic .row{display:flex;align-items:center;gap:7px;padding:7px 4px;border-bottom:1px solid #1f2942;flex-wrap:wrap}' +
    '#omnic .row:last-child{border-bottom:0}' +
    '#omnic .nm{flex:1;min-width:125px;word-break:break-word}' +
    '#omnic .sub{display:block;font-size:11.5px;color:#94a3b8;margin-top:1px}' +
    '#omnic .id{color:#7ca6ff;font-size:12px;font-weight:600;min-width:38px}' +
    '#omnic .badge{display:inline-block;padding:2px 7px;border-radius:6px;background:#1e293b;color:#38bdf8;font-size:11.5px;font-weight:600}' +
    '#omnic input[type=text],#omnic input[type=number],#omnic select{background:#0d1220;color:#fff;border:1px solid #3b4b75;border-radius:8px;padding:6px 8px;font-size:13.5px;user-select:text;-webkit-user-select:text}' +
    '#omnic input.num{width:88px;text-align:center}' +
    '#omnic input.num-sm{width:68px;text-align:center}' +
    '#omnic .btn{padding:6px 10px;border-radius:8px;border:0;background:#2563eb;color:#fff;font-size:12.5px;font-weight:600;cursor:pointer}' +
    '#omnic .btn.sec{background:#283454;color:#e2e8f0}' +
    '#omnic .btn.ok{background:#059669}' +
    '#omnic .btn.warn{background:#d97706}' +
    '#omnic .btn.red{background:#dc2626}' +
    '#omnic .btn.purp{background:#7c3aed}' +
    '#omnic .btn:disabled{opacity:.45;cursor:default}' +
    '#omnic .tool{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:8px}' +
    '#omnic .sw{width:46px;height:26px;border-radius:13px;border:0;background:#334155;position:relative;cursor:pointer;flex:0 0 auto}' +
    '#omnic .sw.on{background:#10b981}' +
    '#omnic .sw:after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;transition:left .14s}' +
    '#omnic .sw.on:after{left:23px}' +
    '#omnic .lk{font-size:12px;color:#cbd5e1;display:inline-flex;align-items:center;gap:4px;cursor:pointer}' +
    '#omnic .note{color:#94a3b8;font-size:12px;margin:4px 0 8px}' +
    '#omnic .chg{color:#fbbf24;font-weight:600}';

  var rootEl = null;
  var tabsEl = null;
  var bodyEl = null;
  var searchTimer = null;

  function ensureDom() {
    if (rootEl) return;
    var st = document.createElement('style');
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);

    rootEl = document.createElement('div');
    rootEl.id = 'omnic';
    rootEl.innerHTML =
      '<div class="hd">' +
        '<span class="brand">🪄 Cheat Pro</span>' +
        '<div class="tabs"></div>' +
        '<button class="close" data-a="close">✕ Đóng</button>' +
      '</div>' +
      '<div class="bd"></div>';
    (document.body || document.documentElement).appendChild(rootEl);

    tabsEl = rootEl.querySelector('.tabs');
    bodyEl = rootEl.querySelector('.bd');
    if (typeof window.__omniBindStageScroll === 'function') {
      window.__omniBindStageScroll(bodyEl);
    }

    // Prevent clicks, touches, keys, or mouse wheel inside Cheat Menu from leaking into the underlying game canvas!
    ['mousedown', 'mouseup', 'mousemove', 'touchstart', 'touchmove', 'touchend',
     'pointerdown', 'pointerup', 'pointermove', 'wheel', 'keydown', 'keyup', 'click', 'contextmenu']
      .forEach(function (evName) {
        rootEl.addEventListener(evName, function (e) { e.stopPropagation(); }, false);
      });

    rootEl.addEventListener('click', onRootClick);
    rootEl.addEventListener('change', onRootChange);
    rootEl.addEventListener('input', function (e) {
      var el = e.target;
      if (!el || !el.dataset) return;
      if (el.dataset.a === 'q') {
        S.q = el.value;
        S.page = 0;
        clearTimeout(searchTimer);
        searchTimer = setTimeout(function () { render(true); }, 180);
      } else if (el.dataset.a === 'spawnQtyLive') {
        S.spawnQty = Math.max(1, Math.min(9999, Math.round(toNum(el.value, 1))));
      } else if (el.dataset.a === 'scanValInput') {
        S.scanInput = el.value;
      }
    });
  }

  function swHtml(on, action, val) {
    return '<button class="sw' + (on ? ' on' : '') + '" data-a="' + action + '" data-v="' + esc(val) + '"></button>';
  }

  function searchBarHtml(placeholder) {
    return '<div class="tool"><input type="text" data-a="q" placeholder="' + esc(placeholder) + '" value="' + esc(S.q) + '" style="flex:1;min-width:170px">' +
      (S.q ? '<button class="btn sec" data-a="clearQ">✕ Xóa lọc</button>' : '') + '</div>';
  }

  function pagerHtml(total, perPage) {
    var pages = Math.max(1, Math.ceil(total / perPage));
    if (S.page >= pages) S.page = pages - 1;
    if (pages <= 1) return '<div class="note">Tìm thấy <b>' + total + '</b> mục.</div>';
    return '<div class="tool">' +
      '<button class="btn sec" data-a="pg" data-v="-1"' + (S.page <= 0 ? ' disabled' : '') + '>‹ Trang trước</button>' +
      '<span class="badge">Trang ' + (S.page + 1) + ' / ' + pages + ' (' + total + ' mục)</span>' +
      '<button class="btn sec" data-a="pg" data-v="1"' + (S.page >= pages - 1 ? ' disabled' : '') + '>Trang sau ›</button>' +
      '</div>';
  }

  function matchesQuery(id, name, desc) {
    var q = S.q.trim().toLowerCase();
    if (!q) return true;
    if (String(id) === q || ('#' + id) === q) return true;
    if (name && String(name).toLowerCase().indexOf(q) >= 0) return true;
    if (desc && String(desc).toLowerCase().indexOf(q) >= 0) return true;
    return false;
  }

  function cleanRmText(s) {
    return String(s == null ? '' : s).replace(/\\[A-Za-z]+\[\d+\]/g, '').replace(/\\[{}|.^!><]/g, '').replace(/^[\s\u3000]+|[\s\u3000]+$/g, '');
  }

  var PLACEHOLDER_NAMES = {
    unused: 1, dummy: 1, none: 1, empty: 1, 'no name': 1, noname: 1, 'null': 1, test: 1,
    reserved: 1, temp: 1, placeholder: 1, 'n/a': 1, tbd: 1,
    'なし': 1, '空き': 1, '未使用': 1, '予約': 1, 'ダミー': 1, 'テスト': 1, '未設定': 1
  };
  var DIVIDER_RE = /^[-=_*~─━═・./\\|+#<>()\[\]{}「」【】『』◆◇■□●○★☆\s\u3000]+$/;

  function isRealNamedItem(rawName) {
    var s = cleanRmText(rawName);
    if (!s) return false;
    if (DIVIDER_RE.test(s)) return false;
    var low = s.toLowerCase();
    if (PLACEHOLDER_NAMES[low]) return false;
    if (/^[-=_*~]+.*[-=_*~]+$/.test(s)) {
      var inner = s.replace(/[-=_*~\s\u3000]/g, '').toLowerCase();
      if (!inner || PLACEHOLDER_NAMES[inner] || (inner.length <= 12 && /^[a-z0-9]+$/.test(inner))) {
        return false;
      }
    }
    return true;
  }

  // =========================================================================
  // Tab Definitions per Engine Mode
  // =========================================================================
  function getTabsForMode(mode) {
    if (mode === 'REMOTE_RGSS') {
      return [
        ['rc_quick', '💰 Tiền & Nhanh'],
        ['rc_inv', '🎒 Vật phẩm & Đồ'],
        ['rc_party', '🦸 Nhân vật'],
        ['rc_vars', '🔢 Biến & Công tắc'],
        ['rc_bak', '🗂 Sao lưu']
      ];
    }
    if (mode === 'RM') {
      return [
        ['quick', '⚡ Nhanh'],
        ['inv', '🎒 Vật phẩm & Đồ'],
        ['gold', '💰 Tiền'],
        ['party', '🦸 Nhân vật & Chỉ số'],
        ['skills', '🔥 Kỹ năng'],
        ['vars', '🔢 Biến'],
        ['sw', '🔘 Công tắc'],
        ['scan', '🔍 Dò biến'],
        ['battle', '⚔ Trận & Sự kiện'],
        ['tp', '🗺 Dịch chuyển'],
        ['storage', '💾 Lưu trữ']
      ];
    }
    if (mode === 'TYRANO') {
      return [
        ['ty_vars', '📜 Biến Tyrano'],
        ['scan', '🔍 Dò biến'],
        ['ty_quick', '⚡ Tốc độ & Tiện ích'],
        ['storage', '💾 Lưu trữ']
      ];
    }
    if (mode === 'SUGARCUBE') {
      return [
        ['sc_vars', '📜 Biến Twine/SugarCube'],
        ['web_quick', '⚡ Tốc độ'],
        ['storage', '💾 Lưu trữ']
      ];
    }
    return [
      ['web_quick', '⚡ Tốc độ & Công cụ'],
      ['storage', '💾 Biến LocalStorage']
    ];
  }

  function render(preserveSearchFocus) {
    if (!rootEl) return;
    var mode = detectMode();
    if (mode === 'RM') ensureRmHooks();

    var tabs = getTabsForMode(mode);
    if (!tabs.some(function (t) { return t[0] === S.tab; })) {
      S.tab = tabs[0][0];
      S.page = 0;
    }

    tabsEl.innerHTML = tabs.map(function (t) {
      return '<button class="tb' + (S.tab === t[0] ? ' on' : '') + '" data-a="tab" data-v="' + t[0] + '">' + t[1] + '</button>';
    }).join('');

    var html = '';
    try {
      html = renderTabBody(mode, S.tab);
    } catch (e) {
      html = '<div class="card"><b style="color:#f87171">Lỗi hiển thị thẻ Cheat:</b> ' + esc(e.message) + '</div>';
    }
    bodyEl.innerHTML = html;

    if (preserveSearchFocus) {
      var qInput = bodyEl.querySelector('[data-a="q"]');
      if (qInput) {
        qInput.focus();
        try { qInput.setSelectionRange(qInput.value.length, qInput.value.length); } catch (e) {}
      }
    }
  }

  // =========================================================================
  // Render Views
  // =========================================================================
  function renderTabBody(mode, tab) {
    if (mode === 'REMOTE_RGSS') {
      return renderRemoteRgssShell(tab);
    }
    if (mode === 'RM') {
      switch (tab) {
        case 'quick': return renderRmQuick();
        case 'inv': return renderRmInventory();
        case 'gold': return renderRmGold();
        case 'party': return renderRmParty();
        case 'skills': return renderRmSkills();
        case 'vars': return renderRmVars();
        case 'sw': return renderRmSwitches();
        case 'scan': return renderScanner('RM');
        case 'battle': return renderRmBattleAndEvents();
        case 'tp': return renderRmTeleport();
        case 'storage': return renderWebStorage();
      }
    }
    if (mode === 'TYRANO') {
      if (tab === 'ty_vars') return renderTyranoVars();
      if (tab === 'scan') return renderScanner('TYRANO');
      if (tab === 'ty_quick') return renderTyranoQuick();
      return renderWebStorage();
    }
    if (mode === 'SUGARCUBE') {
      if (tab === 'sc_vars') return renderSugarCubeVars();
      if (tab === 'web_quick') return renderWebQuick(mode);
      return renderWebStorage();
    }
    if (tab === 'web_quick') return renderWebQuick(mode);
    return renderWebStorage();
  }

  // ------------------------- 1. RPG MAKER: QUICK -------------------------
  function renderRmQuick() {
    var h = '';
    var locks = lockTotalCount();
    h += '<div class="tool">' +
      '<button class="btn ok" data-a="healAll">❤ Hồi đầy HP/MP/TP cả đội</button>' +
      '<button class="btn purp" data-a="openSave">💾 Mở Menu Save bất kỳ đâu</button>' +
      '<button class="btn sec" data-a="openLoad">📂 Mở Menu Load</button>' +
      '<button class="btn warn" data-a="freeShop">🛒 Mở Shop 0 Đồng (Đủ mọi đồ)</button>' +
      '<button class="btn red" data-a="resetAll">🔄 Tắt hết Cheat' + (locks ? ' (' + locks + ' khóa)' : '') + '</button>' +
      '</div>';

    h += '<h4>⚡ Tốc độ Game & Tốc độ Di chuyển</h4><div class="card">';
    h += '<div class="row"><span class="nm">Tốc độ khung hình Game</span><div class="tool" style="margin:0">';
    [0.5, 1, 1.5, 2, 3, 4, 5].forEach(function (sp) {
      h += '<button class="btn ' + (S.speed === sp ? 'warn' : 'sec') + '" data-a="speed" data-v="' + sp + '">' + sp + '×</button>';
    });
    h += '</div></div>';
    h += '<div class="row"><span class="nm">Tốc độ chạy nhân vật<span class="sub">Mặc định RPG Maker là 4; đặt 5–6 để chạy siêu nhanh</span></span><div class="tool" style="margin:0">';
    [[0, 'Mặc định'], [4, '4'], [5, '5 (Nhanh)'], [6, '6 (Siêu tốc)'], [7, '7 (Bay)']].forEach(function (ms) {
      h += '<button class="btn ' + (S.moveSpeedLock === ms[0] ? 'warn' : 'sec') + '" data-a="moveSpd" data-v="' + ms[0] + '">' + ms[1] + '</button>';
    });
    h += '</div></div></div>';

    h += '<h4>🛡 Chế độ Bất tử & Đặc quyền</h4><div class="card">';
    h += '<div class="row"><span class="nm">🚶 Đi xuyên tường (No-Clip)<span class="sub">Tự động kéo ra ô trống an toàn khi tắt</span></span>' + swHtml(S.noclip, 'tg', 'noclip') + '</div>';
    h += '<div class="row"><span class="nm">🛡 Bất tử toàn đội (God Mode)<span class="sub">HP/MP luôn đầy, không nhận sát thương (tắt nếu gặp trận cốt truyện bắt thua)</span></span>' + swHtml(allPartyGod(), 'tg', 'godAll') + '</div>';
    h += '<div class="row"><span class="nm">💥 Đánh 1 phát chết luôn (One-Hit Kill)<span class="sub">Đòn đánh của đội gây 999.999+ sát thương lên quái</span></span>' + swHtml(S.oneHitKill, 'tg', 'oneHitKill') + '</div>';
    h += '<div class="row"><span class="nm">✨ Dùng kỹ năng không tốn MP / TP</span>' + swHtml(S.infMpTp, 'tg', 'infMpTp') + '</div>';
    h += '<div class="row"><span class="nm">👻 Tắt gặp quái ngẫu nhiên trên đường</span>' + swHtml(S.noEnc, 'tg', 'noEnc') + '</div>';
    h += '<div class="row"><span class="nm">🏃 Chạy trốn khỏi trận đấu 100% thành công</span>' + swHtml(S.alwaysEscape, 'tg', 'alwaysEscape') + '</div>';
    h += '<div class="row"><span class="nm">🔒 Khóa Tiền (Mua đồ không bị trừ vàng)</span>' + swHtml(S.goldLock !== null, 'tg', 'goldLock') + '</div>';
    h += '<div class="row"><span class="nm">⏩ Thoại hiện tức thì không chờ chạy chữ</span>' + swHtml(S.instantText, 'tg', 'instantText') + '</div>';
    h += '</div>';

    h += '<h4>🧰 Công cụ Cứu hộ & Màn hình</h4><div class="card"><div class="tool" style="margin:0">' +
      '<button class="btn sec" data-a="openMenu">🎒 Mở Menu nhân vật</button>' +
      '<button class="btn sec" data-a="enableSaveMenu">🔓 Mở khóa nút Save bị tác giả khóa</button>' +
      '<button class="btn sec" data-a="clearWeather">☀ Xóa hiệu ứng tối màn hình / mưa / sương mù</button>' +
      '<button class="btn sec" data-a="unstickPlayer">🧭 Gỡ kẹt nhân vật</button>' +
      '</div></div>';
    return h;
  }

  // ------------------------- 2. RPG MAKER: INVENTORY & ITEM SPAWNER -------------------------
  function getInvPool(kind, ignoreNamedFilter) {
    var out = [];
    var skipNoName = !ignoreNamedFilter && S.namedOnly;
    function pushIfOk(type, obj) {
      if (!obj) return;
      if (skipNoName) {
        if (!isRealNamedItem(obj.name)) return;
      } else {
        if (obj.name == null && !obj.id) return;
      }
      out.push({ type: type, obj: obj });
    }
    if (kind === 'items' || kind === 'keyItems') {
      var arr = window.$dataItems || [];
      for (var i = 1; i < arr.length; i++) {
        var it = arr[i];
        if (!it) continue;
        var isKey = it.itypeId === 2;
        if ((kind === 'keyItems' && isKey) || (kind === 'items' && !isKey)) pushIfOk('item', it);
      }
    } else if (kind === 'weapons') {
      var wArr = window.$dataWeapons || [];
      for (var w = 1; w < wArr.length; w++) pushIfOk('weapon', wArr[w]);
    } else if (kind === 'armors') {
      var aArr = window.$dataArmors || [];
      for (var a = 1; a < aArr.length; a++) pushIfOk('armor', aArr[a]);
    } else if (kind === 'owned') {
      ($gameParty.allItems() || []).forEach(function (obj) {
        if (!obj) return;
        var t = DataManager.isWeapon(obj) ? 'weapon' : (DataManager.isArmor(obj) ? 'armor' : 'item');
        pushIfOk(t, obj);
      });
    }
    return out;
  }

  function resolveItemByType(type, id) {
    if (type === 'weapon') return ($dataWeapons || [])[id];
    if (type === 'armor') return ($dataArmors || [])[id];
    return ($dataItems || [])[id];
  }

  function renderQtyPresetBar(showBulk) {
    var presetBtns = [1, 5, 10, 50, 99].map(function (q) {
      return '<button class="btn ' + (S.spawnQty === q ? 'warn' : 'sec') + '" data-a="setSpawnQty" data-v="' + q + '">' + q + '</button>';
    }).join('');
    return '<div class="card"><div class="tool" style="margin:0">' +
      '<span>SL mỗi lần +:</span>' +
      '<input type="number" class="num-sm" data-a="spawnQtyLive" value="' + S.spawnQty + '" min="1" max="9999">' +
      presetBtns +
      (showBulk ? ('<button class="btn ok" data-a="bulkGive" data-n="' + S.spawnQty + '">+' + S.spawnQty + ' tất cả lọc</button>' +
        '<button class="btn ok" data-a="bulkGive" data-n="99">+99 lọc</button>') : '') +
      '</div></div>';
  }

  function renderRmInventory() {
    var kinds = [
      ['items', '🧪 Vật phẩm'],
      ['keyItems', '🔑 Quý / Nhiệm vụ'],
      ['weapons', '⚔ Vũ khí'],
      ['armors', '🛡 Giáp & PK'],
      ['owned', '🎒 Đang có']
    ];
    var h = '<div class="tool">';
    kinds.forEach(function (k) {
      h += '<button class="btn ' + (S.invKind === k[0] ? '' : 'sec') + '" data-a="invKind" data-v="' + k[0] + '">' + k[1] + '</button>';
    });
    h += '</div>';

    var allPool = getInvPool(S.invKind, true);
    var namedPool = allPool.filter(function (entry) { return isRealNamedItem(entry.obj.name); });
    var hiddenCount = Math.max(0, allPool.length - namedPool.length);

    h += '<div class="tool">' +
      '<button class="pill' + (S.namedOnly ? ' on' : '') + '" data-a="toggleNamedOnly">🏷 Chỉ hiện item có tên' + (S.namedOnly && hiddenCount ? ' (đã ẩn ' + hiddenCount + ')' : '') + '</button>' +
      '</div>';

    h += searchBarHtml('Tìm tên vật phẩm, mô tả hoặc #ID (vd: Potion, Kiếm, 15)…');
    h += renderQtyPresetBar(true);

    var rawPool = S.namedOnly ? namedPool : allPool;
    var filtered = rawPool.filter(function (entry) {
      var o = entry.obj;
      return matchesQuery(o.id, cleanRmText(o.name), cleanRmText(o.description));
    });

    var per = 45;
    h += pagerHtml(filtered.length, per) + '<div class="card">';
    if (!filtered.length) {
      h += '<div class="note">Không có vật phẩm nào khớp bộ lọc hiện tại.</div>';
    } else {
      filtered.slice(S.page * per, S.page * per + per).forEach(function (entry) {
        var it = entry.obj;
        var owned = $gameParty.numItems(it);
        var desc = cleanRmText(it.description);
        var dispName = cleanRmText(it.name) || '(Trống / Không tên)';
        h += '<div class="row">' +
          '<span class="id">#' + it.id + '</span>' +
          '<span class="nm"><b>' + esc(dispName) + '</b>' +
            (it.price ? ' <span class="badge">' + it.price + 'G</span>' : '') +
            (desc ? '<span class="sub">' + esc(desc) + '</span>' : '') +
          '</span>' +
          '<button class="btn sec" data-a="itDelta" data-t="' + entry.type + '" data-v="' + it.id + '" data-n="-1">−1</button>' +
          '<input type="number" class="num-sm" data-a="itExact" data-t="' + entry.type + '" data-v="' + it.id + '" value="' + owned + '">' +
          '<button class="btn ok" data-a="itSpawnCustom" data-t="' + entry.type + '" data-v="' + it.id + '">+' + S.spawnQty + '</button>' +
          '<button class="btn sec" data-a="itDelta" data-t="' + entry.type + '" data-v="' + it.id + '" data-n="10">+10</button>' +
          '<button class="btn warn" data-a="itDelta" data-t="' + entry.type + '" data-v="' + it.id + '" data-n="99">+99</button>' +
          (owned > 0 ? '<button class="btn red" data-a="itZero" data-t="' + entry.type + '" data-v="' + it.id + '">Xóa</button>' : '') +
          '</div>';
      });
    }
    h += '</div>';
    return h;
  }

  // ------------------------- 3. RPG MAKER: GOLD -------------------------
  function renderRmGold() {
    var g = $gameParty.gold();
    var maxG = $gameParty.maxGold ? $gameParty.maxGold() : 99999999;
    var h = '<h4>💰 Tiền hiện có: ' + g.toLocaleString('vi-VN') + ' / ' + maxG.toLocaleString('vi-VN') + '</h4>';
    h += '<div class="card">' +
      '<div class="tool">' +
        '<input type="number" class="num" id="omni-gold-in" value="' + g + '" style="width:160px">' +
        '<button class="btn" data-a="goldSet">Đặt chính xác</button>' +
        '<button class="btn warn" data-a="goldMax">Tối đa (' + maxG.toLocaleString('vi-VN') + ')</button>' +
        '<button class="btn red" data-a="goldZero">Về 0</button>' +
      '</div>' +
      '<div class="tool">' +
        '<button class="btn ok" data-a="goldAdd" data-n="1000">+1.000</button>' +
        '<button class="btn ok" data-a="goldAdd" data-n="10000">+10.000</button>' +
        '<button class="btn ok" data-a="goldAdd" data-n="100000">+100.000</button>' +
        '<button class="btn ok" data-a="goldAdd" data-n="1000000">+1.000.000</button>' +
        '<button class="btn sec" data-a="goldAdd" data-n="-10000">−10.000</button>' +
      '</div>' +
      '<div class="row"><span class="nm">🔒 Khóa tiền không bao giờ giảm</span>' + swHtml(S.goldLock !== null, 'tg', 'goldLock') + '</div>' +
      '</div>';
    return h;
  }

  // ------------------------- 4. RPG MAKER: PARTY & ACTORS -------------------------
  function renderRmParty() {
    var members = $gameParty.members();
    var h = '';

    // Add / Remove any actor from $dataActors!
    h += '<h4>👥 Quản lý Đội hình (Thêm / Gỡ nhân vật tùy ý)</h4><div class="card"><div class="tool" style="margin:0">' +
      '<select id="omni-add-actor-sel" style="flex:1;min-width:160px">';
    var allActors = window.$dataActors || [];
    for (var aid = 1; aid < allActors.length; aid++) {
      if (allActors[aid] && allActors[aid].name) {
        var inParty = members.some(function (m) { return m.actorId() === aid; });
        h += '<option value="' + aid + '">#' + aid + ' ' + esc(allActors[aid].name) + (inParty ? ' (Đang trong đội)' : '') + '</option>';
      }
    }
    h += '</select>' +
      '<button class="btn ok" data-a="partyAddActor">+ Thêm vào đội</button>' +
      '<button class="btn red" data-a="partyRemActor">− Gỡ khỏi đội</button>' +
      '</div></div>';

    if (!members.length) {
      return h + '<div class="note">Đội hiện chưa có nhân vật nào. Hãy chọn nhân vật ở trên và bấm "+ Thêm vào đội".</div>';
    }
    if (S.actorIdx >= members.length) S.actorIdx = 0;
    var a = members[S.actorIdx];

    h += '<div class="tool">';
    members.forEach(function (m, idx) {
      h += '<button class="btn ' + (idx === S.actorIdx ? 'warn' : 'sec') + '" data-a="selActor" data-v="' + idx + '">' +
        '#' + m.actorId() + ' ' + esc(m.name()) + ' (Lv.' + m.level + ')</button>';
    });
    h += '</div>';

    // Basic Info: Name, Class, HP/MP/TP, God, Level, EXP
    h += '<div class="card">';
    h += '<div class="row">' +
      '<span class="nm"><b>HP:</b> ' + a.hp + '/' + a.mhp + ' &nbsp;·&nbsp; <b>MP:</b> ' + a.mp + '/' + a.mmp + (typeof a.tp === 'number' ? ' &nbsp;·&nbsp; <b>TP:</b> ' + a.tp : '') + '</span>' +
      '<button class="btn ok" data-a="actorHeal">❤ Hồi đầy</button>' +
      '<button class="btn sec" data-a="actorClearStates">✨ Giải độc/trạng thái</button>' +
      '<span class="lk">🛡 Bất tử</span>' + swHtml(!!S.godActors[a.actorId()], 'actorGod', a.actorId()) +
      '</div>';

    var maxLv = a.maxLevel ? a.maxLevel() : 99;
    h += '<div class="row">' +
      '<span class="nm">Cấp độ (1–' + maxLv + ') · EXP: ' + a.currentExp().toLocaleString('vi-VN') + '</span>' +
      '<input type="number" class="num-sm" id="omni-actor-lv" value="' + a.level + '" min="1" max="' + maxLv + '">' +
      '<button class="btn" data-a="actorLvSet">Đặt Cấp</button>' +
      '<button class="btn sec" data-a="actorLvAdd" data-n="1">+1 Cấp</button>' +
      '<button class="btn sec" data-a="actorLvAdd" data-n="10">+10 Cấp</button>' +
      '<button class="btn warn" data-a="actorLvMax">Max Cấp</button>' +
      '<button class="btn ok" data-a="actorExpAdd" data-n="10000">+10K EXP</button>' +
      '</div>';

    // Rename & Change Class
    h += '<div class="row">' +
      '<span class="nm">Đổi tên & Nghề nghiệp (Class)</span>' +
      '<input type="text" id="omni-actor-name" value="' + esc(a.name()) + '" style="width:135px">' +
      '<button class="btn sec" data-a="actorRename">Đổi tên</button>';
    if (window.$dataClasses && a.changeClass) {
      h += '<select data-a="actorClass">';
      for (var cid = 1; cid < $dataClasses.length; cid++) {
        if ($dataClasses[cid] && $dataClasses[cid].name) {
          h += '<option value="' + cid + '"' + (a._classId === cid ? ' selected' : '') + '>#' + cid + ' ' + esc($dataClasses[cid].name) + '</option>';
        }
      }
      h += '</select>';
    }
    h += '</div></div>';

    // All 8 Core Stats with exact input + quick buttons
    var paramNames = ['HP tối đa (MHP)', 'MP tối đa (MMP)', 'Tấn công (ATK)', 'Phòng thủ (DEF)', 'Phép công (MAT)', 'Phép thủ (MDF)', 'Nhanh nhẹn (AGI)', 'May mắn (LUK)'];
    h += '<h4>📊 Chỉnh tối đa 8 Chỉ số (Nhập số bất kỳ hoặc cộng nhanh)</h4><div class="card">';
    for (var p = 0; p < 8; p++) {
      var curVal = a.param(p);
      h += '<div class="row">' +
        '<span class="nm"><b>' + paramNames[p] + '</b></span>' +
        '<button class="btn sec" data-a="prmAdd" data-v="' + p + '" data-n="-100">−100</button>' +
        '<button class="btn sec" data-a="prmAdd" data-v="' + p + '" data-n="-10">−10</button>' +
        '<input type="number" class="num" data-a="prmExact" data-v="' + p + '" value="' + curVal + '">' +
        '<button class="btn ok" data-a="prmAdd" data-v="' + p + '" data-n="10">+10</button>' +
        '<button class="btn ok" data-a="prmAdd" data-v="' + p + '" data-n="100">+100</button>' +
        '<button class="btn warn" data-a="prmAdd" data-v="' + p + '" data-n="999">+999</button>' +
        '</div>';
    }
    h += '</div>';

    // Equipment Changer (auto-spawns item if not in bag!)
    h += '<h4>🛡 Trang bị hiện tại (Tự động cấp đồ vào túi khi chọn)</h4><div class="card">';
    var slots = a.equipSlots ? a.equipSlots() : [];
    var equips = a.equips ? a.equips() : [];
    slots.forEach(function (etype, slotIdx) {
      var curEq = equips[slotIdx];
      var pool = (etype === 1 ? ($dataWeapons || []) : ($dataArmors || [])).filter(function (x) {
        return x && x.name && x.etypeId === etype && (!a.canEquip || a.canEquip(x));
      });
      var slotName = (($dataSystem && $dataSystem.equipTypes) || [])[etype] || ('Khe #' + (slotIdx + 1));
      h += '<div class="row"><span class="nm">' + esc(slotName) + '</span>' +
        '<select data-a="actorEquip" data-v="' + slotIdx + '" style="max-width:260px">' +
        '<option value="0">(Tháo trống)</option>' +
        pool.map(function (x) {
          return '<option value="' + x.id + '"' + (curEq && curEq.id === x.id ? ' selected' : '') + '>#' + x.id + ' ' + esc(cleanRmText(x.name)) + '</option>';
        }).join('') +
        '</select></div>';
    });
    h += '</div>';

    // States / Buffs toggler
    if (window.$dataStates) {
      h += '<h4>✨ Gán / Gỡ Trạng thái (States & Buffs)</h4><div class="card"><div class="tool" style="margin:0">' +
        '<select id="omni-state-sel" style="flex:1;min-width:160px">';
      for (var stId = 1; stId < $dataStates.length; stId++) {
        if ($dataStates[stId] && $dataStates[stId].name) {
          var active = a.isStateAffected && a.isStateAffected(stId);
          h += '<option value="' + stId + '">#' + stId + ' ' + esc(cleanRmText($dataStates[stId].name)) + (active ? ' [ĐANG CÓ]' : '') + '</option>';
        }
      }
      h += '</select>' +
        '<button class="btn ok" data-a="actorAddState">+ Gán trạng thái</button>' +
        '<button class="btn red" data-a="actorRemState">− Gỡ trạng thái</button>' +
        '</div></div>';
    }
    return h;
  }

  // ------------------------- 5. RPG MAKER: SKILLS -------------------------
  function renderRmSkills() {
    var members = $gameParty.members();
    if (!members.length) return '<div class="note">Chưa có nhân vật trong đội.</div>';
    if (S.actorIdx >= members.length) S.actorIdx = 0;
    var a = members[S.actorIdx];

    var h = '<div class="tool">';
    members.forEach(function (m, idx) {
      h += '<button class="btn ' + (idx === S.actorIdx ? 'warn' : 'sec') + '" data-a="selActor" data-v="' + idx + '">' + esc(m.name()) + '</button>';
    });
    h += '</div>';

    h += '<div class="tool">' +
      '<button class="btn ' + (S.skillFilter === 'all' ? '' : 'sec') + '" data-a="skFilter" data-v="all">Tất cả kỹ năng</button>' +
      '<button class="btn ' + (S.skillFilter === 'learned' ? '' : 'sec') + '" data-a="skFilter" data-v="learned">Đã học</button>' +
      '<button class="btn ok" data-a="learnAllSkills">🔥 Học toàn bộ kỹ năng</button>' +
      '</div>';

    h += searchBarHtml('Tìm tên kỹ năng, mô tả hoặc #ID…');

    var skills = window.$dataSkills || [];
    var list = [];
    for (var i = 1; i < skills.length; i++) {
      var sk = skills[i];
      if (!sk || !sk.name) continue;
      var learned = a.isLearnedSkill(i);
      if (S.skillFilter === 'learned' && !learned) continue;
      if (matchesQuery(i, cleanRmText(sk.name), cleanRmText(sk.description))) list.push(sk);
    }

    var per = 50;
    h += pagerHtml(list.length, per) + '<div class="card">';
    list.slice(S.page * per, S.page * per + per).forEach(function (sk) {
      var has = a.isLearnedSkill(sk.id);
      var desc = cleanRmText(sk.description);
      h += '<div class="row">' +
        '<span class="id">#' + sk.id + '</span>' +
        '<span class="nm"><b>' + esc(cleanRmText(sk.name)) + '</b>' +
          (sk.mpCost ? ' <span class="badge">' + sk.mpCost + ' MP</span>' : '') +
          (sk.tpCost ? ' <span class="badge">' + sk.tpCost + ' TP</span>' : '') +
          (desc ? '<span class="sub">' + esc(desc) + '</span>' : '') +
        '</span>' +
        '<button class="btn ' + (has ? 'red' : 'ok') + '" data-a="toggleSkill" data-v="' + sk.id + '">' + (has ? 'Quên' : '+ Học ngay') + '</button>' +
        '</div>';
    });
    h += '</div>';
    return h;
  }

  // ------------------------- 6. RPG MAKER: VARIABLES -------------------------
  function renderRmVars() {
    var names = ($dataSystem && $dataSystem.variables) || [];
    var h = '<div class="tool">' +
      '<button class="btn ' + (S.varFilter === 'all' ? '' : 'sec') + '" data-a="varFilter" data-v="all">Tất cả (' + Math.max(0, names.length - 1) + ')</button>' +
      '<button class="btn ' + (S.varFilter === 'nonzero' ? '' : 'sec') + '" data-a="varFilter" data-v="nonzero">Khác 0</button>' +
      '<button class="btn ' + (S.varFilter === 'locked' ? '' : 'sec') + '" data-a="varFilter" data-v="locked">🔒 Đang khóa (' + Object.keys(S.varLocks).length + ')</button>' +
      '<button class="pill' + (S.varNamedOnly ? ' on' : '') + '" data-a="toggleVarNamedOnly">🏷 Chỉ hiện có tên</button>' +
      '</div>';
    h += searchBarHtml('Tìm tên biến hoặc #ID (vd: Tiền, Thân mật, Ngày, 12)…');

    var list = [];
    for (var i = 1; i < names.length; i++) {
      var val = $gameVariables.value(i);
      var locked = Object.prototype.hasOwnProperty.call(S.varLocks, i);
      if (S.varNamedOnly && !isRealNamedItem(names[i]) && !locked) continue;
      if (S.varFilter === 'nonzero' && (val === 0 || val === undefined || val === '')) continue;
      if (S.varFilter === 'locked' && !locked) continue;
      if (matchesQuery(i, names[i], fmtVal(val))) list.push(i);
    }

    var per = 50;
    h += pagerHtml(list.length, per) + '<div class="card">';
    if (!list.length) {
      h += '<div class="note">Không có biến nào khớp bộ lọc.</div>';
    } else {
      list.slice(S.page * per, S.page * per + per).forEach(function (id) {
        var v = $gameVariables.value(id);
        var locked = Object.prototype.hasOwnProperty.call(S.varLocks, id);
        var isObj = typeof v === 'object' && v !== null;
        var isStr = typeof v === 'string';
        h += '<div class="row">' +
          '<span class="id">#' + id + '</span>' +
          '<span class="nm">' + esc(names[id] || '(Biến không tên)') + '</span>' +
          (!isStr && !isObj ? '<button class="btn sec" data-a="varDelta" data-v="' + id + '" data-n="-10">−10</button>' : '') +
          '<input ' + (isStr ? 'type="text" style="width:130px"' : 'type="number" class="num"') + ' data-a="varExact" data-v="' + id + '" value="' + esc(fmtVal(v)) + '"' + (isObj ? ' disabled' : '') + '>' +
          (!isStr && !isObj ? '<button class="btn ok" data-a="varDelta" data-v="' + id + '" data-n="10">+10</button><button class="btn warn" data-a="varDelta" data-v="' + id + '" data-n="100">+100</button>' : '') +
          '<label class="lk"><input type="checkbox" data-a="varLock" data-v="' + id + '"' + (locked ? ' checked' : '') + '>🔒</label>' +
          '</div>';
      });
    }
    h += '</div>';
    return h;
  }

  // ------------------------- 7. RPG MAKER: SWITCHES -------------------------
  function renderRmSwitches() {
    var names = ($dataSystem && $dataSystem.switches) || [];
    var h = '<div class="tool">' +
      '<button class="btn ' + (S.swFilter === 'all' ? '' : 'sec') + '" data-a="swFilter" data-v="all">Tất cả (' + Math.max(0, names.length - 1) + ')</button>' +
      '<button class="btn ' + (S.swFilter === 'on' ? '' : 'sec') + '" data-a="swFilter" data-v="on">Đang BẬT</button>' +
      '<button class="btn ' + (S.swFilter === 'locked' ? '' : 'sec') + '" data-a="swFilter" data-v="locked">🔒 Đang khóa (' + Object.keys(S.swLocks).length + ')</button>' +
      '<button class="pill' + (S.swNamedOnly ? ' on' : '') + '" data-a="toggleSwNamedOnly">🏷 Chỉ hiện có tên</button>' +
      '</div>';
    h += searchBarHtml('Tìm tên công tắc hoặc #ID…');

    var list = [];
    for (var i = 1; i < names.length; i++) {
      var on = !!$gameSwitches.value(i);
      var locked = Object.prototype.hasOwnProperty.call(S.swLocks, i);
      if (S.swNamedOnly && !isRealNamedItem(names[i]) && !locked) continue;
      if (S.swFilter === 'on' && !on) continue;
      if (S.swFilter === 'locked' && !locked) continue;
      if (matchesQuery(i, names[i])) list.push(i);
    }

    var per = 55;
    h += pagerHtml(list.length, per) + '<div class="card">';
    if (!list.length) {
      h += '<div class="note">Không có công tắc nào khớp bộ lọc.</div>';
    } else {
      list.slice(S.page * per, S.page * per + per).forEach(function (id) {
        var on = !!$gameSwitches.value(id);
        var locked = Object.prototype.hasOwnProperty.call(S.swLocks, id);
        h += '<div class="row">' +
          '<span class="id">#' + id + '</span>' +
          '<span class="nm">' + esc(names[id] || '(Công tắc không tên)') + '</span>' +
          swHtml(on, 'swToggle', id) +
          '<label class="lk"><input type="checkbox" data-a="swLock" data-v="' + id + '"' + (locked ? ' checked' : '') + '>🔒</label>' +
          '</div>';
      });
    }
    h += '</div>';
    return h;
  }

  // ------------------------- 8. CHEAT ENGINE SCANNER & SNAPSHOT DIFF -------------------------
  function renderScanner(engineType) {
    var h = '<h4>🎯 Cách 1: Dò biến theo con số chính xác (Kiểu Cheat Engine)</h4>' +
      '<div class="card">' +
      '<div class="note">Nhập con số bạn đang thấy trong game (vd: độ thân mật = 25, điểm = 3) → bấm <b>Dò lần đầu</b> → vào game làm số đó thay đổi (vd: lên 30) → nhập 30 và bấm <b>Lọc tiếp</b>!</div>' +
      '<div class="tool" style="margin:0">' +
        '<input type="text" data-a="scanValInput" placeholder="Nhập giá trị cần tìm (vd: 25)" value="' + esc(S.scanInput) + '" style="width:190px">' +
        '<button class="btn warn" data-a="ceFirstScan">🔎 Dò lần đầu</button>' +
        '<button class="btn ok" data-a="ceNextScan"' + (!S.scanCandidates ? ' disabled' : '') + '>⚡ Lọc tiếp (' + (S.scanCandidates ? S.scanCandidates.length : 0) + ')</button>' +
        '<button class="btn sec" data-a="ceReset"' + (!S.scanCandidates ? ' disabled' : '') + '>Xóa kết quả</button>' +
      '</div>';

    if (S.scanCandidates) {
      if (!S.scanCandidates.length) {
        h += '<div class="note" style="margin-top:8px">Không còn biến nào khớp. Hãy bấm "Dò lần đầu" lại.</div>';
      } else {
        h += '<div class="note" style="margin-top:8px">Tìm thấy <b>' + S.scanCandidates.length + '</b> biến khớp (hiển thị tối đa 60):</div>';
        S.scanCandidates.slice(0, 60).forEach(function (cand) {
          if (engineType === 'RM') {
            var cur = $gameVariables.value(cand.id);
            var vName = (($dataSystem && $dataSystem.variables) || [])[cand.id] || '(Không tên)';
            h += '<div class="row"><span class="id">#' + cand.id + '</span><span class="nm">' + esc(vName) + '</span>' +
              '<input type="number" class="num" data-a="varExact" data-v="' + cand.id + '" value="' + esc(fmtVal(cur)) + '">' +
              '<button class="btn ok" data-a="varDelta" data-v="' + cand.id + '" data-n="100">+100</button></div>';
          } else {
            var curTy = getTyranoVar(cand.id);
            h += '<div class="row"><span class="id">TY</span><span class="nm">' + esc(cand.id) + '</span>' +
              '<input type="text" style="width:120px" data-a="tyExact" data-v="' + esc(cand.id) + '" value="' + esc(fmtVal(curTy)) + '"></div>';
          }
        });
      }
    }
    h += '</div>';

    h += '<h4>📸 Cách 2: Chụp & So sánh thay đổi (Dò được cả biến ẩn không biết số!)</h4>' +
      '<div class="card">' +
      '<div class="note">1) Bấm <b>📸 Chụp trạng thái</b>. 2) Đóng Cheat, làm 1 việc trong game. 3) Mở lại và bấm <b>⚖ So sánh</b> để thấy mọi biến/công tắc vừa tự động đổi!</div>' +
      '<div class="tool">' +
        '<button class="btn warn" data-a="snapTake">📸 Chụp trạng thái</button>' +
        '<button class="btn ok" data-a="snapDiff"' + (!S.snap ? ' disabled' : '') + '>⚖ So sánh ngay</button>' +
        (S.snap ? '<span class="badge">Đã chụp lúc ' + esc(S.snap.time) + '</span>' : '') +
      '</div>';

    if (S.diffList) {
      h += '<div class="tool">' +
        '<button class="btn ' + (S.diffFilter === 'all' ? '' : 'sec') + '" data-a="diffF" data-v="all">Tất cả (' + S.diffList.length + ')</button>' +
        '<button class="btn ' + (S.diffFilter === 'inc' ? '' : 'sec') + '" data-a="diffF" data-v="inc">📈 Tăng lên</button>' +
        '<button class="btn ' + (S.diffFilter === 'dec' ? '' : 'sec') + '" data-a="diffF" data-v="dec">📉 Giảm xuống</button>' +
        '</div>';
      var shown = S.diffList.filter(function (d) {
        if (S.diffFilter === 'inc') return typeof d.after === 'number' && typeof d.before === 'number' && d.after > d.before;
        if (S.diffFilter === 'dec') return typeof d.after === 'number' && typeof d.before === 'number' && d.after < d.before;
        return true;
      });
      if (!shown.length) {
        h += '<div class="note">Chưa có biến nào thay đổi theo bộ lọc này.</div>';
      } else {
        shown.slice(0, 120).forEach(function (d) {
          h += '<div class="row">' +
            '<span class="id">' + (d.kind === 'sw' ? 'CT #' + d.id : d.kind === 'var' ? 'Biến #' + d.id : esc(d.id)) + '</span>' +
            '<span class="nm">' + esc(d.name || '') + ' <span class="chg">(' + esc(fmtVal(d.before)) + ' → ' + esc(fmtVal(d.after)) + ')</span></span>' +
            (d.kind === 'var' ? '<input type="number" class="num" data-a="varExact" data-v="' + d.id + '" value="' + esc(fmtVal($gameVariables.value(d.id))) + '">' : '') +
            (d.kind === 'sw' ? swHtml(!!$gameSwitches.value(d.id), 'swToggle', d.id) : '') +
            (d.kind === 'ty' ? '<input type="text" style="width:120px" data-a="tyExact" data-v="' + esc(d.id) + '" value="' + esc(fmtVal(getTyranoVar(d.id))) + '">' : '') +
            '</div>';
        });
      }
    }
    h += '</div>';
    return h;
  }

  // ------------------------- 9. RPG MAKER: BATTLE, EVENTS & COMMON EVENTS -------------------------
  function renderRmBattleAndEvents() {
    var h = '';
    if ($gameParty.inBattle && $gameParty.inBattle()) {
      h += '<h4>⚔ Điều khiển Trận đấu hiện tại</h4><div class="card">' +
        '<div class="tool">' +
          '<button class="btn warn" data-a="battleWin">🏆 Thắng trận ngay lập tức</button>' +
          '<button class="btn red" data-a="battleHp1">🩸 Mọi quái còn 1 HP</button>' +
          '<button class="btn ok" data-a="healAll">❤ Hồi đầy HP/MP đội</button>' +
          '<button class="btn purp" data-a="battleFullTp">⚡ Đầy 100 TP cả đội</button>' +
        '</div>';
      ($gameTroop.members() || []).forEach(function (enemy, idx) {
        h += '<div class="row">' +
          '<span class="nm"><b>' + esc(enemy.name()) + '</b> (HP: ' + enemy.hp + '/' + enemy.mhp + ' · MP: ' + enemy.mp + '/' + enemy.mmp + ')</span>' +
          '<button class="btn red" data-a="enemyKill" data-v="' + idx + '">Hạ gục</button>' +
          '<button class="btn sec" data-a="enemyHp1" data-v="' + idx + '">1 HP</button>' +
          '</div>';
      });
      h += '</div>';
    } else {
      h += '<div class="note">Hiện không ở trong trận đấu (khi vào trận, mục điều khiển máu Boss & Thắng ngay sẽ hiện ở trên cùng).</div>';
    }

    // Common Events Runner (often unlocks CG Room / Recollection Room / Author Debug Menu!)
    if (window.$dataCommonEvents) {
      h += '<h4>🎬 Chạy Sự kiện chung (Common Events — Mở phòng CG / Hồi tưởng / Debug)</h4><div class="card"><div class="tool" style="margin:0">' +
        '<select id="omni-ce-sel" style="flex:1;min-width:180px">';
      for (var c = 1; c < $dataCommonEvents.length; c++) {
        var ce = $dataCommonEvents[c];
        if (ce && ce.name) {
          h += '<option value="' + c + '">#' + c + ' ' + esc(ce.name) + '</option>';
        }
      }
      h += '</select><button class="btn purp" data-a="runCommonEvent">▶ Chạy sự kiện này</button></div></div>';
    }

    // Map Events & Self-Switches Inspector!
    if (isOnMap() && $gameMap.events) {
      var evs = $gameMap.events().filter(Boolean);
      h += '<h4>📍 Sự kiện trên bản đồ hiện tại (' + evs.length + ' sự kiện — Chỉnh Self Switch A/B/C/D hoặc xóa vật cản)</h4><div class="card">';
      var mapId = $gameMap.mapId();
      evs.slice(0, 60).forEach(function (ev) {
        var evData = ev.event ? ev.event() : null;
        var evName = (evData && evData.name) || ('Event #' + ev.eventId());
        h += '<div class="row">' +
          '<span class="id">#' + ev.eventId() + '</span>' +
          '<span class="nm"><b>' + esc(evName) + '</b> <span class="badge">X:' + ev.x + ', Y:' + ev.y + '</span></span>';
        ['A', 'B', 'C', 'D'].forEach(function (ch) {
          var key = [mapId, ev.eventId(), ch];
          var on = !!($gameSelfSwitches && $gameSelfSwitches.value(key));
          h += '<button class="btn ' + (on ? 'ok' : 'sec') + '" style="padding:4px 7px" data-a="selfSw" data-v="' + ev.eventId() + '" data-t="' + ch + '">' + ch + '</button>';
        });
        h += '<button class="btn sec" data-a="tpToEvent" data-v="' + ev.eventId() + '">Đến cạnh</button>' +
          '<button class="btn red" data-a="eraseEvent" data-v="' + ev.eventId() + '">Ẩn</button>' +
          '</div>';
      });
      h += '</div>';
    }
    return h;
  }

  // ------------------------- 10. RPG MAKER: TELEPORT -------------------------
  function getMapTitle(id) {
    var m = (window.$dataMapInfos || [])[id];
    return m ? m.name : '';
  }

  function renderRmTeleport() {
    var curMap = window.$gameMap ? $gameMap.mapId() : 0;
    var curX = window.$gamePlayer ? $gamePlayer.x : 0;
    var curY = window.$gamePlayer ? $gamePlayer.y : 0;

    var h = '<div class="card"><div class="row">' +
      '<span class="nm">📍 Vị trí hiện tại: <b>Map #' + curMap + ' (' + esc(getMapTitle(curMap)) + ')</b> — X: <b>' + curX + '</b>, Y: <b>' + curY + '</b></span>' +
      '<button class="btn ok" data-a="bookmarkSave">⭐ Lưu vị trí này</button>' +
      '</div></div>';

    if (S.places.length) {
      h += '<h4>⭐ Vị trí đã đánh dấu</h4><div class="card">';
      S.places.forEach(function (p, idx) {
        h += '<div class="row">' +
          '<span class="nm"><b>' + esc(p.name) + '</b> <span class="badge">Map #' + p.m + ' (' + p.x + ', ' + p.y + ')</span></span>' +
          '<button class="btn warn" data-a="bookmarkGo" data-v="' + idx + '">🚀 Đến ngay</button>' +
          '<button class="btn red" data-a="bookmarkDel" data-v="' + idx + '">Xóa</button>' +
          '</div>';
      });
      h += '</div>';
    }

    h += '<h4>🗺 Dịch chuyển sang Bản đồ bất kỳ</h4>';
    h += searchBarHtml('Lọc tên bản đồ hoặc #ID…');
    var maps = [];
    var infos = window.$dataMapInfos || [];
    for (var i = 1; i < infos.length; i++) {
      if (infos[i] && matchesQuery(infos[i].id, infos[i].name)) maps.push(infos[i]);
    }
    h += '<div class="card"><div class="tool">' +
      '<select id="omni-tp-map" style="flex:1;min-width:180px">' +
      maps.map(function (m) {
        return '<option value="' + m.id + '"' + (m.id === curMap ? ' selected' : '') + '>#' + m.id + ' — ' + esc(m.name) + '</option>';
      }).join('') +
      '</select>' +
      '<span>X:</span><input type="number" class="num-sm" id="omni-tp-x" value="' + curX + '">' +
      '<span>Y:</span><input type="number" class="num-sm" id="omni-tp-y" value="' + curY + '">' +
      '<button class="btn warn" data-a="tpExec">🚀 Dịch chuyển</button>' +
      '</div><div class="note">Nếu tọa độ đích rơi vào tường, Cheat Pro sẽ tự động đặt nhân vật ra ô đi được gần nhất.</div></div>';
    return h;
  }

  // ------------------------- TYRANOBUILDER -------------------------
  var TY_TAGS = [
    [/money|gold|coin|cash|yen|tien|point|credit/i, '💰'],
    [/love|like|aff|favor|rel|lust|lewd|ero|corruption|than/i, '❤️'],
    [/hp|mp|stamina|energy|vital|san/i, '⚡'],
    [/lv|level|exp|rank|str|int|dex/i, '⭐'],
    [/day|date|time|turn|week/i, '🗓️'],
    [/flag|flg|unlock|cg|gallery|clear|end/i, '🔓']
  ];
  function getTyTag(k) {
    for (var i = 0; i < TY_TAGS.length; i++) if (TY_TAGS[i][0].test(k)) return TY_TAGS[i][1];
    return '📌';
  }
  function getTyranoStores() {
    var st = (window.TYRANO && TYRANO.kag && TYRANO.kag.stat) || {};
    var vr = (window.TYRANO && TYRANO.kag && TYRANO.kag.variable) || {};
    return { f: st.f || {}, sf: vr.sf || st.sf || {}, tf: vr.tf || {} };
  }
  function listTyranoVars() {
    var stores = getTyranoStores(), out = [];
    ['f', 'sf', 'tf'].forEach(function (scope) {
      var obj = stores[scope] || {};
      Object.keys(obj).forEach(function (k) {
        var v = obj[k];
        if (typeof v === 'function') return;
        out.push({ id: scope + '.' + k, scope: scope, key: k, val: v, icon: getTyTag(k) });
      });
    });
    return out;
  }
  function getTyranoVar(fullId) {
    var dot = fullId.indexOf('.');
    var sc = fullId.slice(0, dot), k = fullId.slice(dot + 1);
    return (getTyranoStores()[sc] || {})[k];
  }
  function setTyranoVar(fullId, rawVal) {
    var dot = fullId.indexOf('.');
    var sc = fullId.slice(0, dot), k = fullId.slice(dot + 1);
    var store = getTyranoStores()[sc];
    if (!store) return;
    var old = store[k];
    var next = rawVal;
    if (typeof old === 'number') next = toNum(rawVal, 0);
    else if (typeof old === 'boolean') next = (rawVal === true || rawVal === 'true' || rawVal === '1');
    else if (rawVal === 'true') next = true;
    else if (rawVal === 'false') next = false;
    else if (String(rawVal).trim() !== '' && !isNaN(Number(rawVal))) next = Number(rawVal);
    store[k] = next;
    try {
      if (sc === 'sf' && TYRANO.kag.saveSystemVariable) TYRANO.kag.saveSystemVariable();
    } catch (e) {}
  }

  function renderTyranoVars() {
    var all = listTyranoVars().filter(function (x) { return matchesQuery(x.id, x.id, fmtVal(x.val)); });
    var per = 55;
    var h = searchBarHtml('Tìm biến Tyrano (vd: f.money, f.love, sf.cg)…') +
      '<div class="note">f.* = Biến màn chơi · sf.* = Biến hệ thống (Mở khóa CG/Gallery) · tf.* = Biến tạm</div>' +
      pagerHtml(all.length, per) + '<div class="card">';
    if (!all.length) {
      h += '<div class="note">Chưa có biến nào hoặc chưa vào màn chơi.</div>';
    } else {
      all.slice(S.page * per, S.page * per + per).forEach(function (x) {
        var t = typeof x.val;
        h += '<div class="row"><span class="id">' + x.icon + '</span><span class="nm"><b>' + esc(x.id) + '</b></span>';
        if (t === 'boolean') {
          h += swHtml(x.val, 'tyBool', x.id);
        } else if (t === 'object' && x.val !== null) {
          h += '<span class="badge">' + esc(fmtVal(x.val).slice(0, 48)) + '</span>';
        } else {
          h += '<input ' + (t === 'number' ? 'type="number" class="num"' : 'type="text" style="width:140px"') + ' data-a="tyExact" data-v="' + esc(x.id) + '" value="' + esc(fmtVal(x.val)) + '">' +
            (t === 'number' ? '<button class="btn ok" data-a="tyDelta" data-v="' + esc(x.id) + '" data-n="100">+100</button>' : '');
        }
        h += '</div>';
      });
    }
    h += '</div>';
    return h;
  }

  function renderTyranoQuick() {
    var h = '<h4>⚡ Tốc độ & Điều khiển TyranoBuilder</h4><div class="card"><div class="tool">';
    [0.5, 1, 1.5, 2, 3, 5].forEach(function (sp) {
      h += '<button class="btn ' + (S.speed === sp ? 'warn' : 'sec') + '" data-a="speed" data-v="' + sp + '">' + sp + '×</button>';
    });
    h += '</div><div class="tool">' +
      '<button class="btn purp" data-a="tySaveMenu">💾 Mở Menu Save</button>' +
      '<button class="btn sec" data-a="tyLoadMenu">📂 Mở Menu Load</button>' +
      '<button class="btn ok" data-a="tySkipToggle">⏩ Bật/Tắt Tua nhanh (Skip)</button>' +
      '</div></div>';
    return h;
  }

  // ------------------------- SUGARCUBE (TWINE HTML5) & GENERAL WEB -------------------------
  function renderSugarCubeVars() {
    var vars = getSugarVars() || {};
    var keys = Object.keys(vars).filter(function (k) { return matchesQuery(k, '$' + k, fmtVal(vars[k])); });
    var per = 55;
    var h = searchBarHtml('Tìm biến Twine/SugarCube (vd: $money, $energy, $love)…') +
      pagerHtml(keys.length, per) + '<div class="card">';
    keys.slice(S.page * per, S.page * per + per).forEach(function (k) {
      var v = vars[k], t = typeof v;
      h += '<div class="row"><span class="id">$</span><span class="nm"><b>$' + esc(k) + '</b></span>';
      if (t === 'boolean') {
        h += swHtml(v, 'scBool', k);
      } else if (t === 'object' && v !== null) {
        h += '<span class="badge">' + esc(fmtVal(v).slice(0, 55)) + '</span>';
      } else {
        h += '<input ' + (t === 'number' ? 'type="number" class="num"' : 'type="text" style="width:140px"') + ' data-a="scExact" data-v="' + esc(k) + '" value="' + esc(fmtVal(v)) + '">' +
          (t === 'number' ? '<button class="btn ok" data-a="scDelta" data-v="' + esc(k) + '" data-n="100">+100</button>' : '');
      }
      h += '</div>';
    });
    h += '</div>';
    return h;
  }

  function renderWebQuick(mode) {
    var h = '';
    if (mode === 'RM_TITLE') {
      h += '<div class="card" style="border-color:#fbbf24">' +
        '<b style="color:#fbbf24">📌 Bạn đang ở Màn hình tiêu đề RPG Maker</b>' +
        '<div class="note">Hãy bấm <b>New Game</b> hoặc <b>Continue</b> để vào trong màn chơi, sau đó bấm lại nút <b>🪄 Cheat</b> — toàn bộ 11 thẻ (Thêm Vật phẩm/Vũ khí/Giáp tùy chọn, Tiền, Chỉ số, Kỹ năng, Biến, Dịch chuyển…) sẽ mở khóa đầy đủ!</div>' +
        '<div class="tool"><button class="btn purp" data-a="openLoad">📂 Mở thẳng Menu Tải Save (Continue)</button></div>' +
        '</div>';
    }
    h += '<h4>⚡ Tốc độ Khung hình (Speed Hack)</h4><div class="card"><div class="tool">';
    [0.5, 1, 1.5, 2, 3, 4, 5].forEach(function (sp) {
      h += '<button class="btn ' + (S.speed === sp ? 'warn' : 'sec') + '" data-a="speed" data-v="' + sp + '">' + sp + '×</button>';
    });
    h += '</div></div>';
    return h;
  }

  function renderWebStorage() {
    var keys = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(STORE_PREFIX) !== 0 && matchesQuery(k, k, localStorage.getItem(k))) keys.push(k);
      }
    } catch (e) {}
    var h = '<h4>💾 Biến & Dữ liệu LocalStorage của Game (' + keys.length + ' khóa)</h4>' +
      searchBarHtml('Lọc khóa localStorage…') + '<div class="card">';
    if (!keys.length) {
      h += '<div class="note">Không có dữ liệu localStorage nào.</div>';
    } else {
      keys.slice(0, 80).forEach(function (k) {
        var val = '';
        try { val = localStorage.getItem(k) || ''; } catch (e) {}
        var shortish = val.length <= 180;
        h += '<div class="row"><span class="nm"><b>' + esc(k) + '</b><span class="sub">' + val.length + ' ký tự</span></span>' +
          (shortish
            ? '<input type="text" style="width:190px" data-a="lsSet" data-v="' + esc(k) + '" value="' + esc(val) + '">'
            : '<span class="badge">Dữ liệu lớn (' + val.length + ' B)</span>') +
          '</div>';
      });
    }
    h += '</div>';
    return h;
  }

  // =========================================================================
  // Actions & Event Handlers
  // =========================================================================
  function setRmVar(id, val) {
    if (Object.prototype.hasOwnProperty.call(S.varLocks, id)) {
      S.varLocks[id] = val;
      savePref('vl', S.varLocks);
    }
    $gameVariables.setValue(id, val);
  }

  function takeSnapshot(mode) {
    var t = new Date().toTimeString().slice(0, 8);
    if (mode === 'RM') {
      S.snap = {
        time: t,
        mode: 'RM',
        vars: JSON.parse(JSON.stringify($gameVariables._data || [])),
        sws: ($gameSwitches._data || []).slice()
      };
    } else {
      var map = {};
      listTyranoVars().forEach(function (x) { map[x.id] = JSON.parse(JSON.stringify(x.val)); });
      S.snap = { time: t, mode: 'TYRANO', ty: map };
    }
    S.diffList = null;
    showToast('📸 Đã chụp! Hãy đóng Cheat, làm 1 việc trong game rồi bấm So sánh.');
  }

  function computeSnapshotDiff(mode) {
    if (!S.snap) return;
    var diffs = [];
    if (mode === 'RM' && S.snap.mode === 'RM') {
      var vNames = ($dataSystem && $dataSystem.variables) || [];
      var sNames = ($dataSystem && $dataSystem.switches) || [];
      var curV = $gameVariables._data || [];
      var curS = $gameSwitches._data || [];
      var maxV = Math.max(curV.length, S.snap.vars.length);
      for (var i = 1; i < maxV; i++) {
        var bv = S.snap.vars[i] === undefined ? 0 : S.snap.vars[i];
        var av = curV[i] === undefined ? 0 : curV[i];
        if (JSON.stringify(bv) !== JSON.stringify(av)) {
          diffs.push({ kind: 'var', id: i, name: vNames[i] || '', before: bv, after: av });
        }
      }
      var maxS = Math.max(curS.length, S.snap.sws.length);
      for (var j = 1; j < maxS; j++) {
        if (!!S.snap.sws[j] !== !!curS[j]) {
          diffs.push({ kind: 'sw', id: j, name: sNames[j] || '', before: S.snap.sws[j] ? 'BẬT' : 'TẮT', after: curS[j] ? 'BẬT' : 'TẮT' });
        }
      }
    } else if (mode === 'TYRANO' && S.snap.ty) {
      listTyranoVars().forEach(function (x) {
        var before = S.snap.ty[x.id];
        if (JSON.stringify(before) !== JSON.stringify(x.val)) {
          diffs.push({ kind: 'ty', id: x.id, name: '', before: before, after: x.val });
        }
      });
    }
    S.diffList = diffs;
  }

  function runCeScan(mode, isNext) {
    var targetRaw = String(S.scanInput || '').trim();
    if (!targetRaw) { showToast('Hãy nhập giá trị cần dò trước!'); return; }
    var targetNum = Number(targetRaw);
    var hasNum = !isNaN(targetNum);

    if (mode === 'RM') {
      var names = ($dataSystem && $dataSystem.variables) || [];
      var pool = [];
      if (isNext && S.scanCandidates) {
        S.scanCandidates.forEach(function (c) {
          var v = $gameVariables.value(c.id);
          if (String(v) === targetRaw || (hasNum && Number(v || 0) === targetNum)) pool.push({ id: c.id });
        });
      } else {
        var maxLen = Math.max(names.length, ($gameVariables._data || []).length);
        for (var i = 1; i < maxLen; i++) {
          var v2 = $gameVariables.value(i);
          var numV = (v2 === undefined || v2 === null) ? 0 : v2;
          if (String(numV) === targetRaw || (hasNum && Number(numV) === targetNum)) pool.push({ id: i });
        }
      }
      S.scanCandidates = pool;
    } else if (mode === 'TYRANO') {
      var tyAll = listTyranoVars();
      if (isNext && S.scanCandidates) {
        var allowed = {};
        S.scanCandidates.forEach(function (c) { allowed[c.id] = true; });
        S.scanCandidates = tyAll.filter(function (x) {
          return allowed[x.id] && (String(x.val) === targetRaw || (hasNum && Number(x.val) === targetNum));
        }).map(function (x) { return { id: x.id }; });
      } else {
        S.scanCandidates = tyAll.filter(function (x) {
          return String(x.val) === targetRaw || (hasNum && Number(x.val) === targetNum);
        }).map(function (x) { return { id: x.id }; });
      }
    }
  }

  function winBattleNow() {
    if (!window.$gameParty || !$gameParty.inBattle() || !window.BattleManager) {
      showToast('Chỉ dùng khi đang trong trận đấu!');
      return;
    }
    ($gameTroop.aliveMembers() || []).forEach(function (e) {
      e.setHp(0);
      if (e.addNewState && e.deathStateId) e.addNewState(e.deathStateId());
      if (e.refresh) e.refresh();
      if (e.performCollapse) e.performCollapse();
    });
    if (BattleManager.checkBattleEnd) BattleManager.checkBattleEnd();
    else if (BattleManager.processVictory) BattleManager.processVictory();
    toggle(false);
    showToast('🏆 Đã xử thắng trận đấu!');
  }

  function execTeleport(mapId, x, y) {
    if (!window.$dataMapInfos || !$dataMapInfos[mapId]) { showToast('Không tồn tại Map #' + mapId); return; }
    if (!isOnMap()) { showToast('Hãy quay ra màn hình Bản đồ (đóng Menu/Trận đấu) rồi dịch chuyển!'); return; }
    S.tpFixPending = true;
    $gamePlayer.reserveTransfer(mapId, Math.max(0, x), Math.max(0, y), $gamePlayer.direction(), 0);
    toggle(false);
    showToast('🚀 Đang dịch chuyển đến Map #' + mapId + ' (' + x + ', ' + y + ')…');
  }

  function onRootClick(e) {
    var btn = e.target.closest ? e.target.closest('[data-a]') : null;
    if (!btn || btn.tagName === 'INPUT' || btn.tagName === 'SELECT') return;
    var a = btn.dataset.a;
    var v = btn.dataset.v;
    var t = btn.dataset.t;
    var n = toNum(btn.dataset.n, 0);
    var mode = detectMode();

    try {
      switch (a) {
        case 'close': toggle(false); return;
        case 'tab': S.tab = v; S.page = 0; S.q = ''; break;
        case 'clearQ': S.q = ''; S.page = 0; break;
        case 'pg': S.page = Math.max(0, S.page + toNum(v, 0)); break;
        case 'speed': applyGameSpeed(toNum(v, 1)); break;
        case 'moveSpd': S.moveSpeedLock = toNum(v, 0); break;
        case 'resetAll': resetAllCheats(); break;

        case 'tg':
          if (v === 'noclip') {
            if (S.noclip && isOnMap() && !isTileStandable($gamePlayer.x, $gamePlayer.y)) {
              snapPlayerToPassableTile();
            }
            S.noclip = !S.noclip;
          } else if (v === 'goldLock') {
            S.goldLock = (S.goldLock === null) ? $gameParty.gold() : null;
          } else if (v === 'godAll') {
            var nextOn = !allPartyGod();
            $gameParty.members().forEach(function (m) {
              S.godActors[m.actorId()] = nextOn;
              if (nextOn) m.recoverAll();
            });
          } else {
            S[v] = !S[v];
          }
          break;

        case 'healAll':
          $gameParty.members().forEach(function (m) { m.recoverAll(); });
          showToast('❤ Đã hồi đầy HP/MP & xóa trạng thái xấu!');
          break;
        case 'openSave':
          if (window.SceneManager && window.Scene_Save) { toggle(false); SceneManager.push(Scene_Save); return; }
          break;
        case 'openLoad':
          if (window.SceneManager && window.Scene_Load) { toggle(false); SceneManager.push(Scene_Load); return; }
          break;
        case 'openMenu':
          if (window.SceneManager && window.Scene_Menu) { toggle(false); SceneManager.push(Scene_Menu); return; }
          break;
        case 'freeShop': openUniversalFreeShop(); return;
        case 'enableSaveMenu':
          if (window.$gameSystem && $gameSystem.enableSave) {
            $gameSystem.enableSave();
            if ($gameSystem.enableMenu) $gameSystem.enableMenu();
            showToast('🔓 Đã mở khóa chức năng Save & Menu trong game!');
          }
          break;
        case 'clearWeather':
          if (window.$gameScreen) {
            $gameScreen.startTint([0, 0, 0, 0], 1);
            if ($gameScreen.changeWeather) $gameScreen.changeWeather('none', 0, 1);
            if ($gameScreen.clearShake) $gameScreen.clearShake();
            showToast('☀ Đã làm sáng màn hình & tắt mưa/sương mù!');
          }
          break;
        case 'unstickPlayer':
          snapPlayerToPassableTile();
          if (window.$gameMap && $gameMap._interpreter && $gameMap._interpreter.clear) {
            $gameMap._interpreter.clear();
          }
          showToast('🧭 Đã đưa nhân vật ra ô trống & giải phóng sự kiện treo!');
          break;

        // Inventory & Spawner
        case 'invKind': S.invKind = v; S.page = 0; break;
        case 'toggleNamedOnly': S.namedOnly = !S.namedOnly; S.page = 0; break;
        case 'toggleVarNamedOnly': S.varNamedOnly = !S.varNamedOnly; S.page = 0; break;
        case 'toggleSwNamedOnly': S.swNamedOnly = !S.swNamedOnly; S.page = 0; break;
        case 'setSpawnQty': S.spawnQty = Math.max(1, Math.min(9999, toNum(v, 1))); break;
        case 'itDelta':
          var item1 = resolveItemByType(t, toNum(v));
          if (item1) $gameParty.gainItem(item1, n);
          break;
        case 'itSpawnCustom':
          var item2 = resolveItemByType(t, toNum(v));
          if (item2) {
            $gameParty.gainItem(item2, S.spawnQty);
            showToast('Đã thêm +' + S.spawnQty + ' ' + cleanRmText(item2.name));
          }
          break;
        case 'itZero':
          var item3 = resolveItemByType(t, toNum(v));
          if (item3) $gameParty.gainItem(item3, -$gameParty.numItems(item3));
          break;
        case 'bulkGive':
          var list = getInvPool(S.invKind).filter(function (entry) {
            var o = entry.obj;
            var nm = cleanRmText(o.name);
            if (S.namedOnly && !isRealNamedItem(nm)) return false;
            return matchesQuery(o.id, nm, cleanRmText(o.description));
          });
          list.forEach(function (entry) { $gameParty.gainItem(entry.obj, n); });
          showToast('🎒 Đã thêm +' + n + ' cho ' + list.length + ' vật phẩm đang lọc!');
          break;

        // Remote RGSS Stream Save Cheat
        case 'rcReload': rcLoadState(S.rc.slot); return;
        case 'rcSave': rcSavePatch(); return;
        case 'rcRestore': rcRestoreBackup(); return;
        case 'rcBackupNow': rcCreateBackupNow(); return;
        case 'rcReloadBackups': rcLoadBackups(); return;
        case 'rcRestoreHist': rcRestoreHistory(v); return;
        case 'rcF12': rcSendF12Reload(); return;
        case 'rcInvKind': S.rc.invKind = v; S.page = 0; break;
        case 'rcVarKind': S.rc.varKind = v; S.page = 0; break;
        case 'rcGoldSet':
          S.rc.pending.gold = Math.max(0, Math.min(999999999, Math.round(toNum(document.getElementById('omni-rc-gold-in').value, 0))));
          break;
        case 'rcGoldVal':
          S.rc.pending.gold = Math.max(0, Math.round(toNum(v, 0)));
          break;
        case 'rcGoldAdd':
          S.rc.pending.gold = Math.max(0, Math.min(999999999, rcGetGold() + n));
          break;
        case 'rcItDelta':
          var rcList = (S.rc.data && S.rc.data[t]) || [];
          var rcObj = rcList.find(function (x) { return x.id === toNum(v); });
          if (rcObj) rcSetItemQty(t, rcObj.id, rcGetItemQty(t, rcObj.id, rcObj.qty) + n, rcObj.qty);
          break;
        case 'rcItZero':
          var rcListZ = (S.rc.data && S.rc.data[t]) || [];
          var rcObjZ = rcListZ.find(function (x) { return x.id === toNum(v); });
          if (rcObjZ) rcSetItemQty(t, rcObjZ.id, 0, rcObjZ.qty);
          break;
        case 'rcBulkGive':
          if (S.rc.data) {
            var rbf = rcGetInvPool(S.rc.data, S.rc.invKind, false).filter(function (e) {
              return matchesQuery(e.it.id, e.it.name, e.it.desc);
            });
            rbf.forEach(function (e) { rcSetItemQty(e.kind, e.it.id, e.qty + n, e.it.qty); });
            showToast('🎒 Đã thêm +' + n + ' cho ' + rbf.length + ' mục (nhớ bấm 💾 Lưu Cheat)!');
          }
          break;
        case 'rcHealAll':
          ((S.rc.data && S.rc.data.actors) || []).forEach(function (ac) {
            var ap = rcEnsureActorPatch(ac.id);
            ap.hp = Math.max(ac.hp, 9999);
            ap.mp = Math.max(ac.mp, 9999);
          });
          showToast('❤ Đã đặt HP/MP = 9999 cho cả đội (nhớ bấm 💾 Lưu Cheat)!');
          break;
        case 'rcLvAll10':
          ((S.rc.data && S.rc.data.actors) || []).forEach(function (ac) {
            var dr = rcGetActorDraft(ac);
            rcEnsureActorPatch(ac.id).level = Math.min(999, (dr.level || 1) + 10);
          });
          showToast('⬆ Đã tăng +10 Level cho cả đội (nhớ bấm 💾 Lưu Cheat)!');
          break;
        case 'rcAllStats100':
          ((S.rc.data && S.rc.data.actors) || []).forEach(function (ac) {
            var dr = rcGetActorDraft(ac);
            var ap = rcEnsureActorPatch(ac.id);
            ap.paramPlus = ap.paramPlus || {};
            ['mhp', 'mmp', 'atk', 'def', 'mat', 'mdf', 'agi', 'luk'].forEach(function (sk) {
              ap.paramPlus[sk] = Math.min(32767, (dr.paramPlus[sk] || 0) + (sk === 'mhp' ? 1000 : (sk === 'mmp' ? 500 : 100)));
            });
          });
          showToast('💪 Đã cộng chỉ số cho cả đội (nhớ bấm 💾 Lưu Cheat)!');
          break;
        case 'rcAcDelta':
          var acD = ((S.rc.data && S.rc.data.actors) || []).find(function (x) { return x.id === toNum(v); });
          if (acD) {
            var drD = rcGetActorDraft(acD);
            rcEnsureActorPatch(acD.id)[t] = Math.max(1, Math.min(999, toNum(drD[t], 1) + n));
          }
          break;
        case 'rcAcStatAdd':
          var acS = ((S.rc.data && S.rc.data.actors) || []).find(function (x) { return x.id === toNum(v); });
          if (acS) {
            var drS = rcGetActorDraft(acS);
            var apS = rcEnsureActorPatch(acS.id);
            apS.paramPlus = apS.paramPlus || {};
            apS.paramPlus[t] = Math.max(-9999, Math.min(32767, toNum(drS.paramPlus[t], 0) + n));
          }
          break;
        case 'rcSwToggle':
          var swRow = ((S.rc.data && S.rc.data.switches) || []).find(function (x) { return x.id === toNum(v); });
          if (swRow) {
            var curSwVal = Object.prototype.hasOwnProperty.call(S.rc.pending.switches, swRow.id) ? S.rc.pending.switches[swRow.id] : swRow.value;
            var nxtSw = !curSwVal;
            if (nxtSw === swRow.value) delete S.rc.pending.switches[swRow.id];
            else S.rc.pending.switches[swRow.id] = nxtSw;
          }
          break;
        case 'rcVarDelta':
          var vRow = ((S.rc.data && S.rc.data.variables) || []).find(function (x) { return x.id === toNum(v); });
          if (vRow) {
            var curVv = Object.prototype.hasOwnProperty.call(S.rc.pending.variables, vRow.id) ? S.rc.pending.variables[vRow.id] : vRow.value;
            var nxtVv = Math.round(toNum(curVv, 0) + n);
            if (nxtVv === vRow.value) delete S.rc.pending.variables[vRow.id];
            else S.rc.pending.variables[vRow.id] = nxtVv;
          }
          break;

        // Gold
        case 'goldSet':
          var targetGold = toNum(document.getElementById('omni-gold-in').value, 0);
          $gameParty.gainGold(targetGold - $gameParty.gold());
          if (S.goldLock !== null) S.goldLock = $gameParty.gold();
          showToast('💰 Đã cập nhật số tiền!');
          break;
        case 'goldAdd':
          $gameParty.gainGold(n);
          if (S.goldLock !== null) S.goldLock = $gameParty.gold();
          break;
        case 'goldMax':
          var mg = $gameParty.maxGold ? $gameParty.maxGold() : 99999999;
          $gameParty.gainGold(mg - $gameParty.gold());
          break;
        case 'goldZero':
          var prevLock = S.goldLock; S.goldLock = null;
          $gameParty.loseGold($gameParty.gold());
          if (prevLock !== null) S.goldLock = 0;
          break;

        // Party & Actor Stats
        case 'selActor': S.actorIdx = toNum(v, 0); break;
        case 'partyAddActor':
          var addId = toNum(document.getElementById('omni-add-actor-sel').value, 0);
          if (addId > 0) { $gameParty.addActor(addId); showToast('Đã thêm nhân vật #' + addId + ' vào đội!'); }
          break;
        case 'partyRemActor':
          var remId = toNum(document.getElementById('omni-add-actor-sel').value, 0);
          if (remId > 0) {
            if ($gameParty.members().length <= 1 && $gameParty.members()[0].actorId() === remId) {
              showToast('Phải giữ ít nhất 1 nhân vật trong đội!');
            } else {
              $gameParty.removeActor(remId);
              S.actorIdx = 0;
              showToast('Đã gỡ nhân vật #' + remId + ' khỏi đội!');
            }
          }
          break;
        case 'actorHeal': $gameParty.members()[S.actorIdx].recoverAll(); showToast('❤ Đã hồi đầy!'); break;
        case 'actorClearStates': $gameParty.members()[S.actorIdx].clearStates(); showToast('✨ Đã xóa hết trạng thái!'); break;
        case 'actorGod': S.godActors[toNum(v)] = !S.godActors[toNum(v)]; break;
        case 'actorLvSet':
          var acLv = $gameParty.members()[S.actorIdx];
          acLv.changeLevel(Math.max(1, toNum(document.getElementById('omni-actor-lv').value, acLv.level)), false);
          acLv.recoverAll();
          break;
        case 'actorLvAdd':
          var ac2 = $gameParty.members()[S.actorIdx];
          ac2.changeLevel(Math.max(1, ac2.level + n), false);
          ac2.recoverAll();
          break;
        case 'actorLvMax':
          var ac3 = $gameParty.members()[S.actorIdx];
          ac3.changeLevel(ac3.maxLevel ? ac3.maxLevel() : 99, false);
          ac3.recoverAll();
          break;
        case 'actorExpAdd':
          var ac4 = $gameParty.members()[S.actorIdx];
          ac4.changeExp(ac4.currentExp() + n, false);
          break;
        case 'actorRename':
          var newNm = document.getElementById('omni-actor-name').value.trim();
          if (newNm) { $gameParty.members()[S.actorIdx].setName(newNm); showToast('Đã đổi tên nhân vật!'); }
          break;
        case 'prmAdd':
          var acP = $gameParty.members()[S.actorIdx];
          acP.addParam(toNum(v), n);
          if (toNum(v) === 0) acP.setHp(acP.mhp);
          if (toNum(v) === 1) acP.setMp(acP.mmp);
          break;
        case 'actorAddState':
          var stAdd = toNum(document.getElementById('omni-state-sel').value, 0);
          if (stAdd > 0) $gameParty.members()[S.actorIdx].addState(stAdd);
          break;
        case 'actorRemState':
          var stRem = toNum(document.getElementById('omni-state-sel').value, 0);
          if (stRem > 0) $gameParty.members()[S.actorIdx].removeState(stRem);
          break;

        // Skills
        case 'skFilter': S.skillFilter = v; S.page = 0; break;
        case 'toggleSkill':
          var acSk = $gameParty.members()[S.actorIdx], sid = toNum(v);
          if (acSk.isLearnedSkill(sid)) acSk.forgetSkill(sid); else acSk.learnSkill(sid);
          break;
        case 'learnAllSkills':
          var acAll = $gameParty.members()[S.actorIdx], cntSk = 0;
          ($dataSkills || []).forEach(function (sk) {
            if (sk && sk.name && !/^[-_=]+$/.test(cleanRmText(sk.name)) && !acAll.isLearnedSkill(sk.id)) {
              acAll.learnSkill(sk.id);
              cntSk++;
            }
          });
          showToast('🔥 Đã học thêm ' + cntSk + ' kỹ năng!');
          break;

        // Variables & Switches
        case 'varFilter': S.varFilter = v; S.page = 0; break;
        case 'varDelta':
          var vid = toNum(v);
          setRmVar(vid, toNum($gameVariables.value(vid), 0) + n);
          break;
        case 'swFilter': S.swFilter = v; S.page = 0; break;
        case 'swToggle':
          var swId = toNum(v), nextSw = !$gameSwitches.value(swId);
          if (Object.prototype.hasOwnProperty.call(S.swLocks, swId)) {
            S.swLocks[swId] = nextSw;
            savePref('sl', S.swLocks);
          }
          $gameSwitches.setValue(swId, nextSw);
          break;

        // Scanner & Snapshot
        case 'ceFirstScan': runCeScan(mode, false); break;
        case 'ceNextScan': runCeScan(mode, true); break;
        case 'ceReset': S.scanCandidates = null; break;
        case 'snapTake': takeSnapshot(mode); break;
        case 'snapDiff': computeSnapshotDiff(mode); break;
        case 'diffF': S.diffFilter = v; break;

        // Battle & Map Events
        case 'battleWin': winBattleNow(); return;
        case 'battleHp1': ($gameTroop.aliveMembers() || []).forEach(function (e2) { e2.setHp(1); }); break;
        case 'battleFullTp': $gameParty.members().forEach(function (m2) { if (m2.setTp) m2.setTp(100); }); break;
        case 'enemyKill':
          var en = ($gameTroop.members() || [])[toNum(v)];
          if (en) { en.setHp(0); if (en.addNewState && en.deathStateId) en.addNewState(en.deathStateId()); if (en.performCollapse) en.performCollapse(); if (BattleManager.checkBattleEnd) BattleManager.checkBattleEnd(); }
          break;
        case 'enemyHp1':
          var en2 = ($gameTroop.members() || [])[toNum(v)];
          if (en2) en2.setHp(1);
          break;
        case 'runCommonEvent':
          var ceId = toNum(document.getElementById('omni-ce-sel').value, 0);
          if (ceId > 0 && window.$gameTemp) {
            $gameTemp.reserveCommonEvent(ceId);
            toggle(false);
            showToast('🎬 Đang chạy Sự kiện chung #' + ceId + '…');
            return;
          }
          break;
        case 'selfSw':
          var key = [$gameMap.mapId(), toNum(v), t];
          $gameSelfSwitches.setValue(key, !$gameSelfSwitches.value(key));
          if ($gameMap.requestRefresh) $gameMap.requestRefresh();
          break;
        case 'tpToEvent':
          var targetEv = $gameMap.event(toNum(v));
          if (targetEv) {
            $gamePlayer.locate(targetEv.x, targetEv.y);
            snapPlayerToPassableTile();
            toggle(false);
            showToast('📍 Đã đến cạnh sự kiện #' + v);
            return;
          }
          break;
        case 'eraseEvent':
          var erEv = $gameMap.event(toNum(v));
          if (erEv && erEv.erase) { erEv.erase(); showToast('Đã ẩn tạm sự kiện #' + v + ' trên bản đồ!'); }
          break;

        // Teleport & Bookmarks
        case 'bookmarkSave':
          var mId = $gameMap.mapId();
          var label = (getMapTitle(mId) || ('Map #' + mId)) + ' (#' + (S.places.length + 1) + ')';
          S.places.push({ name: label, m: mId, x: $gamePlayer.x, y: $gamePlayer.y });
          savePref('places', S.places);
          showToast('⭐ Đã lưu vị trí!');
          break;
        case 'bookmarkDel':
          S.places.splice(toNum(v), 1);
          savePref('places', S.places);
          break;
        case 'bookmarkGo':
          var bm = S.places[toNum(v)];
          if (bm) { execTeleport(bm.m, bm.x, bm.y); return; }
          break;
        case 'tpExec':
          execTeleport(
            toNum(document.getElementById('omni-tp-map').value),
            toNum(document.getElementById('omni-tp-x').value),
            toNum(document.getElementById('omni-tp-y').value)
          );
          return;

        // Tyrano & SugarCube
        case 'tyBool': setTyranoVar(v, !getTyranoVar(v)); break;
        case 'tyDelta': setTyranoVar(v, toNum(getTyranoVar(v), 0) + n); break;
        case 'tySaveMenu': if (TYRANO.kag.menu && TYRANO.kag.menu.displaySave) { toggle(false); TYRANO.kag.menu.displaySave(); return; } break;
        case 'tyLoadMenu': if (TYRANO.kag.menu && TYRANO.kag.menu.displayLoad) { toggle(false); TYRANO.kag.menu.displayLoad(); return; } break;
        case 'tySkipToggle': if (TYRANO.kag.stat) { TYRANO.kag.stat.is_skip = !TYRANO.kag.stat.is_skip; showToast('Tua nhanh Tyrano: ' + (TYRANO.kag.stat.is_skip ? 'BẬT' : 'TẮT')); } break;
        case 'scBool': var scv = getSugarVars(); if (scv) scv[v] = !scv[v]; break;
        case 'scDelta': var scv2 = getSugarVars(); if (scv2) scv2[v] = toNum(scv2[v], 0) + n; break;
        default: return;
      }
    } catch (err) {
      showToast('Lỗi: ' + err.message);
    }
    render(false);
  }

  function onRootChange(e) {
    var el = e.target;
    if (!el || !el.dataset) return;
    var a = el.dataset.a;
    var v = el.dataset.v;
    var t = el.dataset.t;

    try {
      switch (a) {
        case 'rcSlotSel':
          rcLoadState(el.value);
          return;
        case 'rcItExact':
          var rcListE = (S.rc.data && S.rc.data[t]) || [];
          var rcObjE = rcListE.find(function (x) { return x.id === toNum(v); });
          if (rcObjE) rcSetItemQty(t, rcObjE.id, el.value, rcObjE.qty);
          break;
        case 'rcAcField':
          var acF = ((S.rc.data && S.rc.data.actors) || []).find(function (x) { return x.id === toNum(v); });
          if (acF) {
            var nv = Math.round(toNum(el.value, 0));
            rcEnsureActorPatch(acF.id)[t] = t === 'level' ? Math.max(1, Math.min(999, nv)) : Math.max(0, Math.min(9999999, nv));
          }
          break;
        case 'rcAcStat':
          var acFS = ((S.rc.data && S.rc.data.actors) || []).find(function (x) { return x.id === toNum(v); });
          if (acFS) {
            var apFS = rcEnsureActorPatch(acFS.id);
            apFS.paramPlus = apFS.paramPlus || {};
            apFS.paramPlus[t] = Math.max(-9999, Math.min(32767, Math.round(toNum(el.value, 0))));
          }
          break;
        case 'rcVarExact':
          var vRowE = ((S.rc.data && S.rc.data.variables) || []).find(function (x) { return x.id === toNum(v); });
          if (vRowE) {
            var nvv = (typeof vRowE.value === 'string' && el.type === 'text') ? el.value : toNum(el.value, 0);
            if (nvv === vRowE.value) delete S.rc.pending.variables[vRowE.id];
            else S.rc.pending.variables[vRowE.id] = nvv;
          }
          break;
        case 'itExact':
          var it = resolveItemByType(t, toNum(v));
          if (it) $gameParty.gainItem(it, toNum(el.value, 0) - $gameParty.numItems(it));
          break;
        case 'prmExact':
          var actor = $gameParty.members()[S.actorIdx];
          var pid = toNum(v);
          var desired = Math.max(1, toNum(el.value, actor.param(pid)));
          actor.addParam(pid, desired - actor.param(pid));
          if (pid === 0) actor.setHp(actor.mhp);
          if (pid === 1) actor.setMp(actor.mmp);
          break;
        case 'actorClass':
          var acC = $gameParty.members()[S.actorIdx];
          if (acC && acC.changeClass) acC.changeClass(toNum(el.value), true);
          break;
        case 'actorEquip':
          var acE = $gameParty.members()[S.actorIdx], slot = toNum(v), eqId = toNum(el.value, 0);
          if (eqId === 0) {
            acE.changeEquip(slot, null);
          } else {
            var etype = acE.equipSlots()[slot];
            var eqObj = (etype === 1 ? $dataWeapons : $dataArmors)[eqId];
            if (eqObj) {
              if ($gameParty.numItems(eqObj) < 1) $gameParty.gainItem(eqObj, 1);
              acE.changeEquip(slot, eqObj);
            }
          }
          break;
        case 'varExact':
          var vid = toNum(v);
          var oldV = $gameVariables.value(vid);
          var newV = (typeof oldV === 'string' && el.type === 'text') ? el.value : toNum(el.value, 0);
          setRmVar(vid, newV);
          break;
        case 'varLock':
          var lid = toNum(v);
          if (el.checked) S.varLocks[lid] = $gameVariables.value(lid);
          else delete S.varLocks[lid];
          savePref('vl', S.varLocks);
          break;
        case 'swLock':
          var slid = toNum(v);
          if (el.checked) S.swLocks[slid] = $gameSwitches.value(slid);
          else delete S.swLocks[slid];
          savePref('sl', S.swLocks);
          break;
        case 'tyExact':
          setTyranoVar(v, el.value);
          break;
        case 'scExact':
          var sv = getSugarVars();
          if (sv) {
            var oldSc = sv[v];
            sv[v] = typeof oldSc === 'number' ? toNum(el.value, 0) : el.value;
          }
          break;
        case 'lsSet':
          localStorage.setItem(v, el.value);
          showToast('Đã lưu khóa localStorage: ' + v);
          break;
        default: return;
      }
      showToast('Đã cập nhật!');
    } catch (err) {
      showToast('Lỗi: ' + err.message);
    }
    render(false);
  }

  var toastEl = null;
  var toastTimer = null;
  function showToast(msg) {
    if (toastEl && toastEl.parentNode) toastEl.parentNode.removeChild(toastEl);
    toastEl = document.createElement('div');
    toastEl.textContent = msg;
    toastEl.style.cssText = 'position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:2147483647;background:#0f172a;color:#f8fafc;border:1px solid #3b82f6;padding:8px 16px;border-radius:12px;font:600 13px system-ui,sans-serif;box-shadow:0 8px 25px rgba(0,0,0,.6);max-width:90%;text-align:center;pointer-events:none';
    (document.body || document.documentElement).appendChild(toastEl);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      if (toastEl && toastEl.parentNode) toastEl.parentNode.removeChild(toastEl);
    }, 2300);
  }

  // =========================================================================
  // REMOTE PC STREAM CHEAT MODE (RPG Maker XP / VX / VX Ace Save Editor)
  // =========================================================================
  function rcResetPending() {
    S.rc.pending = { gold: null, items: {}, weapons: {}, armors: {}, actors: {}, switches: {}, variables: {} };
  }

  function rcPendingCount() {
    var p = S.rc.pending;
    var n = p.gold !== null ? 1 : 0;
    n += Object.keys(p.items).length + Object.keys(p.weapons).length + Object.keys(p.armors).length;
    n += Object.keys(p.actors).length + Object.keys(p.switches).length + Object.keys(p.variables).length;
    return n;
  }

  function rcApiUrl() {
    return (window.__OMNI_CONFIG && window.__OMNI_CONFIG.cheatApiUrl) || '';
  }

  function rcLoadState(slotName) {
    var base = rcApiUrl();
    if (!base) return;
    S.rc.loading = true;
    S.rc.error = '';
    S.rc.loadedOnce = true;
    if (S.open) render(false);
    var url = base + (slotName ? ('?slot=' + encodeURIComponent(slotName)) : '');
    fetch(url, { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        S.rc.loading = false;
        if (!res || !res.ok) {
          S.rc.error = (res && res.error) || 'Không đọc được file Save.';
          S.rc.data = res && res.slots ? res : null;
        } else {
          S.rc.data = res;
          S.rc.slot = res.currentSlot || '';
          rcResetPending();
        }
        if (S.open) render(false);
      })
      .catch(function (err) {
        S.rc.loading = false;
        S.rc.error = 'Lỗi kết nối Laptop Server: ' + err.message;
        if (S.open) render(false);
      });
  }

  function rcSavePatch() {
    var base = rcApiUrl();
    if (!base || !S.rc.slot || S.rc.saving) return;
    var cnt = rcPendingCount();
    if (!cnt) { showToast('Chưa có thay đổi nào để lưu!'); return; }
    S.rc.saving = true;
    render(false);
    fetch(base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slot: S.rc.slot, patch: S.rc.pending })
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        S.rc.saving = false;
        if (!res || !res.ok) {
          showToast('Lỗi lưu Cheat: ' + ((res && res.error) || 'Không rõ'));
        } else {
          S.rc.data = res;
          S.rc.slot = res.currentSlot || S.rc.slot;
          rcResetPending();
          showToast('💾 Đã lưu Cheat vào ' + S.rc.slot + '! Hãy Load lại Save hoặc bấm F12 → Continue trong game.');
        }
        if (S.open) render(false);
      })
      .catch(function (err) {
        S.rc.saving = false;
        showToast('Lỗi kết nối Laptop: ' + err.message);
        if (S.open) render(false);
      });
  }

  function rcRestoreBackup() {
    var base = rcApiUrl();
    if (!base || !S.rc.slot) return;
    S.rc.saving = true;
    render(false);
    fetch(base + '/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slot: S.rc.slot })
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        S.rc.saving = false;
        if (!res || !res.ok) {
          showToast('Lỗi khôi phục: ' + ((res && res.error) || 'Không rõ'));
        } else {
          S.rc.data = res;
          rcResetPending();
          showToast('↩ Đã khôi phục file Save gốc từ .omnibak!');
        }
        if (S.open) render(false);
      })
      .catch(function (err) {
        S.rc.saving = false;
        showToast('Lỗi kết nối Laptop: ' + err.message);
        if (S.open) render(false);
      });
  }

  function rcGetGold() {
    return S.rc.pending.gold !== null ? S.rc.pending.gold : ((S.rc.data && S.rc.data.gold) || 0);
  }

  function rcGetItemQty(kind, id, origQty) {
    var map = S.rc.pending[kind];
    if (map && Object.prototype.hasOwnProperty.call(map, id)) return map[id];
    return origQty || 0;
  }

  function rcSetItemQty(kind, id, qty, origQty) {
    var q = Math.max(0, Math.min(9999, Math.round(toNum(qty, 0))));
    if (q === (origQty || 0)) delete S.rc.pending[kind][id];
    else S.rc.pending[kind][id] = q;
  }

  function rcGetActorDraft(actor) {
    var ap = S.rc.pending.actors[actor.id] || {};
    var pp = Object.assign({}, actor.paramPlus || {}, ap.paramPlus || {});
    return {
      level: ap.level !== undefined ? ap.level : actor.level,
      hp: ap.hp !== undefined ? ap.hp : actor.hp,
      mp: ap.mp !== undefined ? ap.mp : actor.mp,
      paramPlus: pp
    };
  }

  function rcEnsureActorPatch(aid) {
    if (!S.rc.pending.actors[aid]) S.rc.pending.actors[aid] = {};
    return S.rc.pending.actors[aid];
  }

  function rcSendF12Reload() {
    if (typeof window.__omniRemoteKey === 'function') {
      window.__omniRemoteKey('F12', 'F12', 123, true);
      setTimeout(function () { window.__omniRemoteKey('F12', 'F12', 123, false); }, 70);
      showToast('⌨️ Đã gửi F12 về màn hình chính game — chọn Continue để nhận Cheat!');
    } else {
      showToast('Hãy mở menu Load trong game để nạp lại Save vừa chỉnh.');
    }
  }

  function renderRemoteRgssShell(tab) {
    if (!S.rc.loadedOnce && !S.rc.loading) {
      setTimeout(function () { rcLoadState(''); }, 0);
      return '<div class="card"><div class="note">⏳ Đang đọc danh sách Save &amp; Vật phẩm từ Laptop…</div></div>';
    }
    if (S.rc.loading) {
      return '<div class="card"><div class="note">⏳ Đang tải dữ liệu Save từ Laptop Windows…</div></div>';
    }
    var d = S.rc.data;
    if (S.rc.error || !d || !d.ok) {
      return '<div class="card">' +
        '<div style="color:#fbbf24;font-weight:700;margin-bottom:6px">⚠ ' + esc(S.rc.error || 'Chưa có file Save') + '</div>' +
        '<div class="note">Mẹo: Vào game → lưu ít nhất 1 ô Save (Save 01) trên Laptop → bấm nút bên dưới để Cheat tiền, vật phẩm, chỉ số!</div>' +
        '<button class="btn ok" data-a="rcReload">🔄 Quét lại file Save</button>' +
      '</div>';
    }

    var slots = d.slots || [];
    var pendingCnt = rcPendingCount();
    var h = '<div class="rc-bar">' +
      '<select data-a="rcSlotSel" style="min-width:135px;max-width:190px">';
    slots.forEach(function (sl) {
      h += '<option value="' + esc(sl.name) + '"' + (sl.name === S.rc.slot ? ' selected' : '') + '>' + esc(sl.label) + (sl.hasBackup ? ' ✓' : '') + '</option>';
    });
    h += '</select>' +
      '<button class="btn sec" data-a="rcReload">🔄 Tải lại</button>' +
      '<button class="btn ' + (pendingCnt ? 'ok' : 'sec') + '" data-a="rcSave"' + (S.rc.saving ? ' disabled' : '') + '>' +
        (S.rc.saving ? '⏳ Đang lưu…' : ('💾 Lưu Cheat' + (pendingCnt ? ' (' + pendingCnt + ')' : ''))) +
      '</button>' +
      (d.hasBackup ? '<button class="btn red" data-a="rcRestore">↩ Khôi phục gốc</button>' : '') +
      '<button class="btn pri" data-a="rcBackupNow">📸 Backup</button>' +
      '<button class="btn warn" data-a="rcF12">⌨️ F12 Reload</button>' +
      '<span style="font-size:11px;color:#94a3b8;width:100%">Sau khi bấm <b>Lưu Cheat</b> (tự sao lưu <code>.omnibak</code>), hãy Load lại ô Save hoặc bấm <b>F12 → Continue</b> trong game để áp dụng ngay!</span>' +
    '</div>';

    if (tab === 'rc_inv') return h + renderRemoteInv(d);
    if (tab === 'rc_party') return h + renderRemoteParty(d);
    if (tab === 'rc_vars') return h + renderRemoteVars(d);
    if (tab === 'rc_bak') return h + renderRemoteBackups();
    return h + renderRemoteQuick(d);
  }

  function renderRemoteQuick(d) {
    var curG = rcGetGold();
    var h = '<h4>💰 Tiền (Gold): ' + curG.toLocaleString('vi-VN') + (S.rc.pending.gold !== null ? ' <span class="chg">(chưa lưu)</span>' : '') + '</h4>' +
      '<div class="card">' +
        '<div class="tool">' +
          '<input type="number" class="num" id="omni-rc-gold-in" value="' + curG + '" style="width:155px">' +
          '<button class="btn" data-a="rcGoldSet">Đặt</button>' +
          '<button class="btn warn" data-a="rcGoldVal" data-v="9999999">9.999.999</button>' +
          '<button class="btn red" data-a="rcGoldVal" data-v="0">Về 0</button>' +
        '</div>' +
        '<div class="tool" style="margin:0">' +
          '<button class="btn ok" data-a="rcGoldAdd" data-n="1000">+1.000</button>' +
          '<button class="btn ok" data-a="rcGoldAdd" data-n="10000">+10.000</button>' +
          '<button class="btn ok" data-a="rcGoldAdd" data-n="100000">+100.000</button>' +
          '<button class="btn ok" data-a="rcGoldAdd" data-n="1000000">+1.000.000</button>' +
          '<button class="btn sec" data-a="rcGoldAdd" data-n="-10000">−10.000</button>' +
        '</div>' +
      '</div>';

    h += '<h4>⚡ Thao tác nhanh cho cả đội</h4><div class="card"><div class="tool" style="margin:0">' +
      '<button class="btn ok" data-a="rcHealAll">❤ Hồi đầy HP/MP (+9999)</button>' +
      '<button class="btn purp" data-a="rcLvAll10">⬆ +10 Level cả đội</button>' +
      '<button class="btn warn" data-a="rcAllStats100">💪 +100 Chỉ số cơ bản cả đội</button>' +
    '</div></div>';

    var namedItems = (d.items || []).filter(function (it) { return it.isNamed; }).length;
    var namedWeapons = (d.weapons || []).filter(function (it) { return it.isNamed; }).length;
    var namedArmors = (d.armors || []).filter(function (it) { return it.isNamed; }).length;
    h += '<div class="note">Engine: <b>' + esc(d.engine || '') + '</b> • Đã đọc ' + namedItems + ' vật phẩm, ' + namedWeapons + ' vũ khí, ' + namedArmors + ' giáp có tên &amp; ' + (d.actors || []).length + ' nhân vật.</div>';
    return h;
  }

  function rcGetInvPool(d, kind, ignoreNamedFilter) {
    var out = [];
    function addList(k, arr) {
      (arr || []).forEach(function (it) {
        var curQty = rcGetItemQty(k, it.id, it.qty);
        if (kind === 'owned' && curQty <= 0) return;
        if (!ignoreNamedFilter && S.namedOnly && !it.isNamed) return;
        out.push({ kind: k, it: it, qty: curQty });
      });
    }
    if (kind === 'owned') {
      addList('items', d.items);
      addList('weapons', d.weapons);
      addList('armors', d.armors);
    } else {
      addList(kind, d[kind] || []);
    }
    return out;
  }

  function renderRemoteInv(d) {
    var kinds = [
      ['items', '🧪 Vật phẩm'],
      ['weapons', '⚔ Vũ khí'],
      ['armors', '🛡 Giáp'],
      ['owned', '🎒 Đang có']
    ];
    var h = '<div class="tool">';
    kinds.forEach(function (k) {
      h += '<button class="btn ' + (S.rc.invKind === k[0] ? '' : 'sec') + '" data-a="rcInvKind" data-v="' + k[0] + '">' + k[1] + '</button>';
    });
    h += '</div>';

    var allPool = rcGetInvPool(d, S.rc.invKind, true);
    var namedPool = allPool.filter(function (e) { return e.it.isNamed; });
    var hiddenCnt = Math.max(0, allPool.length - namedPool.length);

    h += '<div class="tool">' +
      '<button class="pill' + (S.namedOnly ? ' on' : '') + '" data-a="toggleNamedOnly">🏷 Chỉ hiện item có tên' + (S.namedOnly && hiddenCnt ? ' (đã ẩn ' + hiddenCnt + ')' : '') + '</button>' +
      '</div>';

    h += searchBarHtml('Tìm tên vật phẩm, mô tả hoặc #ID…');

    var presetBtns = [1, 5, 10, 50, 99].map(function (q) {
      return '<button class="btn ' + (S.spawnQty === q ? 'warn' : 'sec') + '" data-a="setSpawnQty" data-v="' + q + '">' + q + '</button>';
    }).join('');
    h += '<div class="card"><div class="tool" style="margin:0">' +
      '<span>SL mỗi lần +:</span>' +
      '<input type="number" class="num-sm" data-a="spawnQtyLive" value="' + S.spawnQty + '" min="1" max="9999">' +
      presetBtns +
      '<button class="btn ok" data-a="rcBulkGive" data-n="' + S.spawnQty + '">+' + S.spawnQty + ' tất cả lọc</button>' +
    '</div></div>';

    var pool = S.namedOnly ? namedPool : allPool;
    var filtered = pool.filter(function (e) {
      return matchesQuery(e.it.id, e.it.name, e.it.desc);
    });

    var per = 45;
    h += pagerHtml(filtered.length, per) + '<div class="card">';
    if (!filtered.length) {
      h += '<div class="note">Không tìm thấy vật phẩm nào khớp bộ lọc.</div>';
    } else {
      filtered.slice(S.page * per, S.page * per + per).forEach(function (e) {
        var it = e.it;
        var modified = Object.prototype.hasOwnProperty.call(S.rc.pending[e.kind], it.id);
        var nm = it.name || '(Trống / Không tên)';
        h += '<div class="row">' +
          '<span class="id">#' + it.id + '</span>' +
          '<span class="nm"><b>' + esc(nm) + '</b>' +
            (modified ? ' <span class="chg">●</span>' : '') +
            (it.price ? ' <span class="badge">' + it.price + 'G</span>' : '') +
            (it.desc ? '<span class="sub">' + esc(it.desc) + '</span>' : '') +
          '</span>' +
          '<button class="btn sec" data-a="rcItDelta" data-t="' + e.kind + '" data-v="' + it.id + '" data-n="-1">−1</button>' +
          '<input type="number" class="num-sm" data-a="rcItExact" data-t="' + e.kind + '" data-v="' + it.id + '" value="' + e.qty + '">' +
          '<button class="btn ok" data-a="rcItDelta" data-t="' + e.kind + '" data-v="' + it.id + '" data-n="' + S.spawnQty + '">+' + S.spawnQty + '</button>' +
          '<button class="btn sec" data-a="rcItDelta" data-t="' + e.kind + '" data-v="' + it.id + '" data-n="10">+10</button>' +
          '<button class="btn warn" data-a="rcItDelta" data-t="' + e.kind + '" data-v="' + it.id + '" data-n="99">+99</button>' +
          (e.qty > 0 ? '<button class="btn red" data-a="rcItZero" data-t="' + e.kind + '" data-v="' + it.id + '">Xóa</button>' : '') +
        '</div>';
      });
    }
    h += '</div>';
    return h;
  }

  function renderRemoteParty(d) {
    var actors = d.actors || [];
    if (!actors.length) return '<div class="card"><div class="note">Không tìm thấy nhân vật trong file Save.</div></div>';
    var h = '';
    var statDefs = [['mhp', 'MaxHP+'], ['mmp', 'MaxMP+'], ['atk', 'ATK+'], ['def', 'DEF+'], ['mat', 'MAT+'], ['mdf', 'MDF+'], ['agi', 'AGI+'], ['luk', 'LUK+']];
    actors.forEach(function (ac) {
      var dr = rcGetActorDraft(ac);
      var mod = !!S.rc.pending.actors[ac.id];
      h += '<h4>🦸 ' + esc(ac.name) + ' (#' + ac.id + (ac.inParty ? ' • Trong đội' : '') + ')' + (mod ? ' <span class="chg">●</span>' : '') + '</h4>' +
        '<div class="card">' +
          '<div class="tool">' +
            '<span>LV:</span><input type="number" class="num-sm" data-a="rcAcField" data-t="level" data-v="' + ac.id + '" value="' + dr.level + '">' +
            '<button class="btn ok" data-a="rcAcDelta" data-t="level" data-v="' + ac.id + '" data-n="10">+10</button>' +
            '<span>HP:</span><input type="number" class="num" data-a="rcAcField" data-t="hp" data-v="' + ac.id + '" value="' + dr.hp + '">' +
            '<span>MP:</span><input type="number" class="num" data-a="rcAcField" data-t="mp" data-v="' + ac.id + '" value="' + dr.mp + '">' +
          '</div>' +
          '<div class="tool" style="margin:0">';
      statDefs.forEach(function (sd) {
        var sk = sd[0], lbl = sd[1];
        var val = dr.paramPlus[sk] || 0;
        h += '<div style="display:inline-flex;align-items:center;gap:4px;background:#0f172a;border:1px solid #263252;border-radius:8px;padding:4px 6px">' +
          '<span style="font-size:11.5px;color:#93c5fd">' + lbl + '</span>' +
          '<input type="number" class="num-sm" style="width:58px;padding:3px 4px" data-a="rcAcStat" data-t="' + sk + '" data-v="' + ac.id + '" value="' + val + '">' +
          '<button class="btn ok" style="padding:3px 6px;font-size:11px" data-a="rcAcStatAdd" data-t="' + sk + '" data-v="' + ac.id + '" data-n="100">+100</button>' +
        '</div>';
      });
      h += '</div></div>';
    });
    return h;
  }

  function renderRemoteVars(d) {
    var isSw = S.rc.varKind === 'sw';
    var h = '<div class="tool">' +
      '<button class="btn ' + (!isSw ? '' : 'sec') + '" data-a="rcVarKind" data-v="vars">🔢 Biến (Variables)</button>' +
      '<button class="btn ' + (isSw ? '' : 'sec') + '" data-a="rcVarKind" data-v="sw">🔘 Công tắc (Switches)</button>' +
      '<button class="pill' + ((isSw ? S.swNamedOnly : S.varNamedOnly) ? ' on' : '') + '" data-a="' + (isSw ? 'toggleSwNamedOnly' : 'toggleVarNamedOnly') + '">🏷 Chỉ hiện có tên</button>' +
      '</div>';
    h += searchBarHtml(isSw ? 'Tìm tên công tắc hoặc #ID…' : 'Tìm tên biến hoặc #ID…');

    var src = isSw ? (d.switches || []) : (d.variables || []);
    var onlyNamed = isSw ? S.swNamedOnly : S.varNamedOnly;
    var list = src.filter(function (row) {
      if (onlyNamed && !row.isNamed) return false;
      return matchesQuery(row.id, row.name, String(row.value));
    });
    var per = 50;
    h += pagerHtml(list.length, per) + '<div class="card">';
    if (!list.length) {
      h += '<div class="note">Không có mục nào khớp bộ lọc.</div>';
    } else {
      list.slice(S.page * per, S.page * per + per).forEach(function (row) {
        if (isSw) {
          var curSw = Object.prototype.hasOwnProperty.call(S.rc.pending.switches, row.id) ? S.rc.pending.switches[row.id] : row.value;
          h += '<div class="row">' +
            '<span class="id">#' + row.id + '</span>' +
            '<span class="nm">' + esc(row.name || '(Không tên)') + '</span>' +
            swHtml(!!curSw, 'rcSwToggle', row.id) +
          '</div>';
        } else {
          var curV = Object.prototype.hasOwnProperty.call(S.rc.pending.variables, row.id) ? S.rc.pending.variables[row.id] : row.value;
          var isStr = typeof curV === 'string';
          h += '<div class="row">' +
            '<span class="id">#' + row.id + '</span>' +
            '<span class="nm">' + esc(row.name || '(Không tên)') + '</span>' +
            (!isStr ? '<button class="btn sec" data-a="rcVarDelta" data-v="' + row.id + '" data-n="-10">−10</button>' : '') +
            '<input ' + (isStr ? 'type="text" style="width:120px"' : 'type="number" class="num"') + ' data-a="rcVarExact" data-v="' + row.id + '" value="' + esc(fmtVal(curV)) + '">' +
            (!isStr ? '<button class="btn ok" data-a="rcVarDelta" data-v="' + row.id + '" data-n="10">+10</button><button class="btn warn" data-a="rcVarDelta" data-v="' + row.id + '" data-n="100">+100</button>' : '') +
          '</div>';
        }
      });
    }
    h += '</div>';
    return h;
  }

  function rcBackupsApiUrl() {
    var cfg = window.__OMNI_CONFIG || {};
    if (cfg.backupsApiUrl) return cfg.backupsApiUrl;
    var cheat = cfg.cheatApiUrl || '';
    return cheat ? cheat.replace('/api/remote/cheat/', '/api/remote/backups/') : '';
  }

  function rcLoadBackups() {
    var base = rcBackupsApiUrl();
    if (!base) return;
    S.rc.bakLoading = true;
    S.rc.bakLoaded = true;
    if (S.open) render(false);
    fetch(base, { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        S.rc.bakLoading = false;
        S.rc.backups = (res && Array.isArray(res.backups)) ? res.backups : [];
        if (S.open) render(false);
      })
      .catch(function (err) {
        S.rc.bakLoading = false;
        showToast('Lỗi đọc lịch sử sao lưu: ' + err.message);
        if (S.open) render(false);
      });
  }

  function rcCreateBackupNow() {
    var base = rcBackupsApiUrl();
    if (!base) return;
    fetch(base, { method: 'POST' })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (!res || !res.ok) {
          showToast('Lỗi tạo sao lưu: ' + ((res && res.error) || 'Không rõ'));
          return;
        }
        S.rc.backups = Array.isArray(res.backups) ? res.backups : S.rc.backups;
        S.rc.bakLoaded = true;
        if (res.created > 0) {
          showToast('📸 Đã sao lưu ' + res.created + ' file Save mới vào .omni_backups!');
        } else if (res.skipped > 0) {
          showToast('✓ Save hiện tại giống hệt bản sao lưu mới nhất (không tạo trùng).');
        } else {
          showToast('Chưa có file Save nào để sao lưu.');
        }
        if (S.open) render(false);
      })
      .catch(function (err) {
        showToast('Lỗi kết nối Laptop: ' + err.message);
      });
  }

  function rcRestoreHistory(backupFile) {
    var base = rcBackupsApiUrl();
    if (!base || !backupFile || S.rc.saving) return;
    S.rc.saving = true;
    render(false);
    fetch(base + '/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file: backupFile })
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        S.rc.saving = false;
        if (!res || !res.ok) {
          showToast('Lỗi khôi phục: ' + ((res && res.error) || 'Không rõ'));
        } else {
          S.rc.data = res;
          S.rc.slot = res.currentSlot || S.rc.slot;
          S.rc.backups = Array.isArray(res.backups) ? res.backups : S.rc.backups;
          rcResetPending();
          showToast('↩ Đã khôi phục bản sao lưu! Hãy bấm F12 → Continue trong game để nạp lại.');
        }
        if (S.open) render(false);
      })
      .catch(function (err) {
        S.rc.saving = false;
        showToast('Lỗi kết nối Laptop: ' + err.message);
        if (S.open) render(false);
      });
  }

  function rcReasonLabel(r) {
    if (r === 'auto') return '🤖 Tự động khi mở';
    if (r === 'pre-restore') return '🛡 Trước khôi phục';
    return '📸 Thủ công';
  }

  function renderRemoteBackups() {
    if (!S.rc.bakLoaded && !S.rc.bakLoading) {
      setTimeout(function () { rcLoadBackups(); }, 0);
      return '<div class="card"><div class="note">⏳ Đang tải lịch sử sao lưu từ Laptop…</div></div>';
    }
    var baks = S.rc.backups || [];
    var h = '<div class="card">' +
      '<div class="tool" style="margin:0">' +
        '<button class="btn ok" data-a="rcBackupNow">📸 Tạo bản sao lưu ngay</button>' +
        '<button class="btn sec" data-a="rcReloadBackups">🔄 Tải lại danh sách</button>' +
      '</div>' +
      '<div class="note" style="margin-bottom:0">Hệ thống tự động sao lưu vào thư mục <code>.omni_backups/</code> mỗi khi mở game (tự bỏ qua bản trùng MD5, giữ tối đa 20 bản mới nhất). Trước khi khôi phục luôn tự lưu 1 bản dự phòng.</div>' +
    '</div>';
    if (S.rc.bakLoading) {
      return h + '<div class="card"><div class="note">⏳ Đang cập nhật danh sách…</div></div>';
    }
    if (!baks.length) {
      return h + '<div class="card"><div class="note">Chưa có bản sao lưu nào. Hãy bấm <b>📸 Tạo bản sao lưu ngay</b> ở trên.</div></div>';
    }
    h += '<div class="card">';
    baks.forEach(function (bk) {
      var kb = Math.max(1, Math.round((bk.size || 0) / 1024));
      h += '<div class="row">' +
        '<span class="nm"><b>' + esc(bk.slot) + '</b> <span class="badge">' + esc(rcReasonLabel(bk.reason)) + '</span>' +
          '<span class="sub">' + esc(bk.ts) + ' • ' + kb + ' KB</span>' +
        '</span>' +
        '<button class="btn warn" data-a="rcRestoreHist" data-v="' + esc(bk.file) + '"' + (S.rc.saving ? ' disabled' : '') + '>↩ Khôi phục</button>' +
      '</div>';
    });
    h += '</div>';
    return h;
  }

  function toggle(forceState) {
    ensureDom();
    var m = detectMode();
    if (m === 'RM') ensureRmHooks();
    S.open = (forceState === undefined) ? !S.open : !!forceState;
    rootEl.style.display = S.open ? 'flex' : 'none';
    if (S.open) {
      if (m === 'REMOTE_RGSS' && !S.rc.loadedOnce) rcLoadState('');
      render(false);
    } else {
      try {
        if (window.Input && Input.clear) Input.clear();
        if (window.TouchInput && TouchInput.clear) TouchInput.clear();
      } catch (e) {}
    }
  }

  window.__omniCheat = {
    toggle: toggle,
    open: function () { toggle(true); },
    close: function () { toggle(false); }
  };

  // Open immediately when dynamically injected via the "🪄 Cheat" toolbar button!
  toggle(true);
})();
