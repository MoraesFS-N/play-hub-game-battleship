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
      previous = 0,
      elapsed = 0;
    let visible = false;
    const draw = (now: number) => {
      if (!previous || now - previous >= 1000 / 30 - 1) {
        const size = Math.min(800, Math.ceil(layer.clientWidth * devicePixelRatio));
        if (size > 0 && (size !== canvas.width || size !== canvas.height)) {
          canvas.width = canvas.height = size;
          gl.viewport(0, 0, size, size);
        }
        if (previous) elapsed += Math.min(100, now - previous);
        previous = now;
        gl.uniform1f(clock, elapsed / 1000);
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
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    }).observe(layer);
    reduced.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    canvas.addEventListener('webglcontextlost', () => {
      cancelAnimationFrame(frame);
      canvas.remove();
    });
  };
  image.src = ocean;
  return layer;
}
