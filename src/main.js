import './style.css';
import { NammaDriveEngine, isWebGLAvailable } from './game/engine.js';
import { UIManager } from './ui/ui.js';

function bootstrap() {
  const container = document.getElementById('game-canvas');
  const ui = new UIManager();

  if (!isWebGLAvailable()) {
    ui.showWebGLError(
      'WebGL is unavailable in this browser. Please enable hardware acceleration or use a modern browser to explore NAMMA DRIVE 3D.'
    );
    return;
  }

  const engine = new NammaDriveEngine(container, ui);
  ui.bindEngine(engine);

  window.addEventListener('beforeunload', () => engine.dispose());
}

bootstrap();
