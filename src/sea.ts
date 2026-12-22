import { waveUniforms, lighting, lightning } from './atmosphere';
import ocean from './assets/ocean-water.png';
import fragment from './sea.frag?raw';

const vertex = `#version 300 es
out vec2 uv;
void main() {
  vec2 point = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.);
  uv = vec2(point.x, 1. - point.y);
  gl_Position = vec4(point * 2. - 1., 0., 1.);
}`;

// The board is rebuilt on each command. Keep one renderer for the iframe's lifetime.
export function createSea(): HTMLElement {
  const layer = document.createElement('div');
  layer.className = 'sea';
  layer.setAttribute('aria-hidden', 'true');
  const canvas = document.createElement('canvas');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: 'low-power',
  });
  if (!gl) return layer;

  const program = gl.createProgram();
  if (!program) return layer;
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(kind);
    if (!shader) return layer;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return layer;
  gl.useProgram(program);
  const clock = gl.getUniformLocation(program, 'time');
  const axes = gl.getUniformLocation(program, 'oceanAxes');
  const center = gl.getUniformLocation(program, 'oceanCenter');
  const strike = gl.getUniformLocation(program, 'strikes[0]');
  const waves = new Float32Array(12);
  const light = gl.getUniformLocation(program, 'illumination');
  const rain = gl.getUniformLocation(program, 'rain');
  const image = new Image();
  image.onload = () => {
    const texture = gl.createTexture();
    if (!texture || gl.isContextLost()) return;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    layer.append(canvas);
    let frame = 0,
      previous = 0;
    let visible = false;
    const draw = (now: number) => {
      if (!previous || now - previous >= 1000 / 30 - 1) {
        // Continue the water past the grid in the same coordinate system, even while panning.
        const bounds = layer.getBoundingClientRect();
        const grid = layer.parentElement?.querySelector<HTMLElement>('.board');
        const origin = grid?.querySelector<HTMLElement>('.cell');
        const first = origin?.getBoundingClientRect();
        const last = grid?.querySelector('.cell:last-of-type')?.getBoundingClientRect();
        if (!grid || !origin || !first || !last || !bounds.width || !bounds.height) {
          frame = requestAnimationFrame(draw);
          return;
        }
        const middleX = (first.left + last.right) / 2;
        const middleY = (first.top + last.bottom) / 2;
        const side = grid.clientWidth - origin.offsetLeft;
        const ratio = Math.min(devicePixelRatio, 900 / Math.max(bounds.width, bounds.height));
        const w = Math.round(bounds.width * ratio),
          h = Math.round(bounds.height * ratio);
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
          gl.viewport(0, 0, w, h);
        }
        const inverse = new DOMMatrixReadOnly(getComputedStyle(grid).transform).inverse();
        gl.uniform2f(center, (middleX - bounds.x) / bounds.width, (middleY - bounds.y) / bounds.height);
        gl.uniformMatrix2fv(axes, false, [
          (inverse.a * bounds.width) / side,
          (inverse.b * bounds.width) / side,
          (inverse.c * bounds.height) / side,
          (inverse.d * bounds.height) / side,
        ]);
        previous = now;
        gl.uniform1f(clock, now / 1000);
        gl.uniform1f(rain, document.body.dataset.scene === 'storm' ? 1 : 0);
        const scene = document.body.dataset.scene;
        gl.uniform2f(light, lighting(scene, now / 1000), scene === 'storm' ? lightning(now / 1000) : 0);
        waveUniforms(now, waves);
        gl.uniform3fv(strike, waves);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      frame = requestAnimationFrame(draw);
    };
    const sync = () => {
      cancelAnimationFrame(frame);
      previous = 0;
      if (visible && !document.hidden && !reduced.matches && !gl.isContextLost())
        frame = requestAnimationFrame(draw);
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(layer);
    reduced.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    function dispose() {
      observer.disconnect();
      reduced.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      gl?.deleteTexture(texture);
      gl?.deleteProgram(program);
      cancelAnimationFrame(frame);
      canvas.remove();
    }
    window.addEventListener('pagehide', (event) => {
      if (!event.persisted) dispose();
    });
    canvas.addEventListener('webglcontextlost', dispose);
  };
  image.src = ocean;
  return layer;
}
