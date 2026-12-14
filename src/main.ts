import { showError } from './ui/hud';

// Entry point. The chase prototype is the default; the original 3D painterly
// style test is kept for reference at ?styletest.
const params = new URLSearchParams(location.search);

async function boot() {
  if (params.has('styletest')) {
    const { startStyleTest } = await import('./styletest');
    await startStyleTest();
    return;
  }
  for (const id of ['title', 'hud', 'buttons', 'stick']) document.getElementById(id)?.remove();
  const { startGame } = await import('./game/main');
  await startGame();
}

boot().catch((err: unknown) => {
  console.error(err);
  showError(
    'This browser could not start the game’s graphics (WebGPU or WebGL2). ' +
      'Try the latest Chrome, Edge, Safari or Firefox.',
  );
});
