import './style.css';
import { HighwayRushGame, isWebGLAvailable } from './game.js';
import { UIManager } from './ui.js';

function bootstrap() {
  const container = document.getElementById('game-canvas-container');
  const ui = new UIManager();

  if (!isWebGLAvailable()) {
    ui.showWebGLError(
      'WebGL is unavailable in this browser or device. Please enable hardware acceleration or open HIGHWAY RUSH 3D in an updated browser.'
    );
    return;
  }

  let game;
  try {
    game = new HighwayRushGame(container, ui);
    ui.bindGame(game);
  } catch (err) {
    console.error('Failed to initialize Highway Rush 3D:', err);
    ui.showWebGLError(
      'Could not start the 3D engine. Please refresh the page or check that WebGL is enabled in your browser.'
    );
    return;
  }

  // Graceful cleanup on page unload to avoid WebGL context leaks
  window.addEventListener('beforeunload', () => {
    ui.dispose();
    game.dispose();
  });
}

bootstrap();
