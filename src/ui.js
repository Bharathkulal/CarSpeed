import { GAME_STATES } from './game.js';

const SPEEDO_ARC_LENGTH = 166; // Length of SVG semicircle path

/**
 * Formats a distance value cleanly in meters or kilometers.
 */
function formatDistance(meters) {
  const m = Math.max(0, Math.floor(meters));
  if (m >= 1000) {
    return `${(m / 1000).toFixed(2)} km`;
  }
  return `${m.toLocaleString()} m`;
}

/**
 * Manages DOM screens, HUD readouts, buttons, keyboard input, and mobile touch controls.
 */
export class UIManager {
  constructor() {
    this.el = {
      menuScreen: document.getElementById('menu-screen'),
      hudScreen: document.getElementById('hud-screen'),
      pauseScreen: document.getElementById('pause-screen'),
      gameoverScreen: document.getElementById('gameover-screen'),
      webglError: document.getElementById('webgl-error'),
      webglErrorMsg: document.getElementById('webgl-error-message'),

      speedOverlay: document.getElementById('speed-overlay'),
      flashOverlay: document.getElementById('flash-overlay'),
      feedbackToast: document.getElementById('feedback-toast'),

      // Utility buttons
      btnSound: document.getElementById('btn-sound'),
      btnPause: document.getElementById('btn-pause'),
      iconSoundOn: document.getElementById('icon-sound-on'),
      iconSoundOff: document.getElementById('icon-sound-off'),

      // Menu
      btnPlay: document.getElementById('btn-play'),
      menuHighScore: document.getElementById('menu-high-score'),
      menuBestDistance: document.getElementById('menu-best-distance'),
      menuBestCoins: document.getElementById('menu-best-coins'),

      // HUD
      hudScore: document.getElementById('hud-score'),
      hudBest: document.getElementById('hud-best'),
      hudDistance: document.getElementById('hud-distance'),
      hudCoins: document.getElementById('hud-coins'),
      hudSpeed: document.getElementById('hud-speed'),
      hudBoostTag: document.getElementById('hud-boost-tag'),
      speedoWidget: document.getElementById('speedo-widget'),
      speedoArc: document.getElementById('speedo-arc'),
      hudNitroFill: document.getElementById('hud-nitro-fill'),
      hudNitroText: document.getElementById('hud-nitro-text'),
      hudNitroTrack: document.getElementById('hud-nitro-track'),

      // Pause
      pauseDistance: document.getElementById('pause-distance'),
      pauseCoins: document.getElementById('pause-coins'),
      btnResume: document.getElementById('btn-resume'),
      btnPauseRestart: document.getElementById('btn-pause-restart'),
      btnPauseMenu: document.getElementById('btn-pause-menu'),

      // Game over
      newRecordBadge: document.getElementById('new-record-badge'),
      goScore: document.getElementById('go-score'),
      goBest: document.getElementById('go-best'),
      goDistance: document.getElementById('go-distance'),
      goCoins: document.getElementById('go-coins'),
      goTopSpeed: document.getElementById('go-top-speed'),
      goNearMisses: document.getElementById('go-near-misses'),
      btnRestart: document.getElementById('btn-restart'),
      btnGameoverMenu: document.getElementById('btn-gameover-menu'),

      // Touch controls
      touchLeft: document.getElementById('touch-left'),
      touchRight: document.getElementById('touch-right'),
      touchAccel: document.getElementById('touch-accel'),
      touchBrake: document.getElementById('touch-brake'),
      touchNitro: document.getElementById('touch-nitro'),
    };

    this.toastTimer = null;
    this.flashTimer = null;
    this.cleanupFns = [];

    if (this.el.speedoArc) {
      this.el.speedoArc.style.strokeDasharray = `${SPEEDO_ARC_LENGTH}`;
      this.el.speedoArc.style.strokeDashoffset = `${SPEEDO_ARC_LENGTH}`;
    }
  }

  /**
   * Connects button clicks, keyboard listeners, and touch buttons to the game instance.
   */
  bindGame(game) {
    const on = (target, event, handler, opts) => {
      if (!target) return;
      target.addEventListener(event, handler, opts);
      this.cleanupFns.push(() => target.removeEventListener(event, handler, opts));
    };

    // Menu & modal buttons
    on(this.el.btnPlay, 'click', () => game.startGame());
    on(this.el.btnPause, 'click', () => game.togglePause());
    on(this.el.btnResume, 'click', () => game.resumeGame());
    on(this.el.btnPauseRestart, 'click', () => game.restartGame());
    on(this.el.btnPauseMenu, 'click', () => game.goToMenu());
    on(this.el.btnRestart, 'click', () => game.restartGame());
    on(this.el.btnGameoverMenu, 'click', () => game.goToMenu());
    on(this.el.btnSound, 'click', () => game.toggleSound());

    // Keyboard controls (desktop)
    on(window, 'keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (e.repeat) {
        return;
      }

      switch (e.code) {
        case 'KeyA':
        case 'ArrowLeft':
          game.steerLeft();
          break;
        case 'KeyD':
        case 'ArrowRight':
          game.steerRight();
          break;
        case 'KeyW':
        case 'ArrowUp':
          game.setAccel(true);
          break;
        case 'KeyS':
        case 'ArrowDown':
          game.setBrake(true);
          break;
        case 'Space':
          if (game.state === GAME_STATES.PLAYING) {
            game.setNitro(true);
          } else if (game.state === GAME_STATES.GAMEOVER) {
            game.restartGame();
          }
          break;
        case 'KeyP':
        case 'Escape':
          game.togglePause();
          break;
        case 'Enter':
          if (game.state === GAME_STATES.MENU) {
            game.startGame();
          } else if (game.state === GAME_STATES.GAMEOVER) {
            game.restartGame();
          }
          break;
        default:
          break;
      }
    });

    on(window, 'keyup', (e) => {
      switch (e.code) {
        case 'KeyW':
        case 'ArrowUp':
          game.setAccel(false);
          break;
        case 'KeyS':
        case 'ArrowDown':
          game.setBrake(false);
          break;
        case 'Space':
          game.setNitro(false);
          break;
        default:
          break;
      }
    });

    // Touch controls: steering taps
    const bindTap = (btn, action) => {
      on(btn, 'pointerdown', (e) => {
        e.preventDefault();
        btn.classList.add('is-pressed');
        action();
      });
      const clear = () => btn.classList.remove('is-pressed');
      on(btn, 'pointerup', clear);
      on(btn, 'pointerleave', clear);
      on(btn, 'pointercancel', clear);
    };

    bindTap(this.el.touchLeft, () => game.steerLeft());
    bindTap(this.el.touchRight, () => game.steerRight());

    // Touch controls: hold pedals & nitro
    const bindHold = (btn, setter) => {
      on(btn, 'pointerdown', (e) => {
        e.preventDefault();
        btn.classList.add('is-pressed');
        setter(true);
      });
      const release = () => {
        btn.classList.remove('is-pressed');
        setter(false);
      };
      on(btn, 'pointerup', release);
      on(btn, 'pointerleave', release);
      on(btn, 'pointercancel', release);
    };

    bindHold(this.el.touchAccel, (active) => game.setAccel(active));
    bindHold(this.el.touchBrake, (active) => game.setBrake(active));
    bindHold(this.el.touchNitro, (active) => game.setNitro(active));
  }

  showScreen(state) {
    this.el.menuScreen.classList.toggle('hidden', state !== GAME_STATES.MENU);
    this.el.hudScreen.classList.toggle(
      'hidden',
      state !== GAME_STATES.PLAYING && state !== GAME_STATES.PAUSED
    );
    this.el.pauseScreen.classList.toggle('hidden', state !== GAME_STATES.PAUSED);
    this.el.gameoverScreen.classList.toggle('hidden', state !== GAME_STATES.GAMEOVER);
    this.el.btnPause.classList.toggle(
      'hidden',
      state !== GAME_STATES.PLAYING && state !== GAME_STATES.PAUSED
    );
  }

  showWebGLError(message) {
    if (message) {
      this.el.webglErrorMsg.textContent = message;
    }
    this.el.menuScreen.classList.add('hidden');
    this.el.hudScreen.classList.add('hidden');
    this.el.pauseScreen.classList.add('hidden');
    this.el.gameoverScreen.classList.add('hidden');
    this.el.webglError.classList.remove('hidden');
  }

  setSoundIcon(enabled) {
    this.el.iconSoundOn.classList.toggle('hidden', !enabled);
    this.el.iconSoundOff.classList.toggle('hidden', enabled);
    this.el.btnSound.setAttribute('aria-pressed', String(!enabled));
  }

  updateMenuStats({ highScore, bestDistance, bestCoins }) {
    this.el.menuHighScore.textContent = highScore.toLocaleString();
    this.el.menuBestDistance.textContent = formatDistance(bestDistance);
    this.el.menuBestCoins.textContent = bestCoins.toLocaleString();
  }

  updatePauseStats(distance, coins) {
    this.el.pauseDistance.textContent = formatDistance(distance);
    this.el.pauseCoins.textContent = coins.toLocaleString();
  }

  updateHUD({ score, best, distance, coins, speedKmh, nitro, nitroActive }) {
    this.el.hudScore.textContent = score.toLocaleString();
    this.el.hudBest.textContent = best.toLocaleString();
    this.el.hudDistance.textContent = formatDistance(distance);
    this.el.hudCoins.textContent = coins.toLocaleString();
    this.el.hudSpeed.textContent = String(speedKmh);

    // Update SVG speedometer arc (0 - 260 km/h range)
    const pct = Math.min(1, Math.max(0, speedKmh / 260));
    const offset = SPEEDO_ARC_LENGTH * (1 - pct);
    this.el.speedoArc.style.strokeDashoffset = `${offset}`;
    this.el.speedoWidget.classList.toggle('is-boosting', nitroActive);
    this.el.hudBoostTag.classList.toggle('hidden', !nitroActive);

    // Update nitro energy bar
    this.el.hudNitroFill.style.width = `${nitro}%`;
    this.el.hudNitroText.textContent = `${nitro}%`;
    this.el.hudNitroTrack.setAttribute('aria-valuenow', String(nitro));
    this.el.hudNitroFill.classList.toggle('is-active', nitroActive);
    this.el.hudNitroFill.classList.toggle('is-low', nitro < 20 && !nitroActive);
  }

  setNitroEffect(active) {
    this.el.speedOverlay.classList.toggle('is-active', active);
  }

  triggerFlash(kind = 'crash') {
    this.el.flashOverlay.className = `flash-overlay flash-${kind}`;
    clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => {
      this.el.flashOverlay.className = 'flash-overlay';
    }, 320);
  }

  showToast(message) {
    this.el.feedbackToast.textContent = message;
    this.el.feedbackToast.classList.add('is-visible');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.el.feedbackToast.classList.remove('is-visible');
    }, 950);
  }

  showGameOver({ score, highScore, distance, coins, topSpeed, nearMisses, newRecord }) {
    this.el.goScore.textContent = score.toLocaleString();
    this.el.goBest.textContent = highScore.toLocaleString();
    this.el.goDistance.textContent = formatDistance(distance);
    this.el.goCoins.textContent = coins.toLocaleString();
    this.el.goTopSpeed.textContent = `${topSpeed} km/h`;
    this.el.goNearMisses.textContent = String(nearMisses);
    this.el.newRecordBadge.classList.toggle('hidden', !newRecord);
    this.showScreen(GAME_STATES.GAMEOVER);
  }

  dispose() {
    clearTimeout(this.toastTimer);
    clearTimeout(this.flashTimer);
    for (const fn of this.cleanupFns) fn();
    this.cleanupFns = [];
  }
}
