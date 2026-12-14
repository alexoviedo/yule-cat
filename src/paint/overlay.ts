import { paperGrain } from './brush';

/**
 * The one screen-wide pass: paper grain and a soft vignette, as a CSS layer
 * over the canvas. It costs the GPU no extra render pass, only a composite.
 */
export function addPaperOverlay() {
  const el = document.createElement('div');
  el.className = 'paper';
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.globalAlpha = 0.32;
  g.drawImage(paperGrain(), 0, 0);
  const url = c.toDataURL();
  el.style.cssText = `position:fixed;inset:0;pointer-events:none;z-index:4;
    background-image:radial-gradient(ellipse 75% 70% at 45% 50%, transparent 55%, rgba(2,6,18,.55) 100%), url(${url});
    background-size:100% 100%, 256px 256px`;
  document.body.appendChild(el);
}
