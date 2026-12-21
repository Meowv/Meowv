import { motionPresets } from './motionPresets';
import { captureWindow } from './windowSnapshot';

type Box = Pick<DOMRect, 'x' | 'y' | 'width' | 'height'>;
export type GenieMotion = { reverse: () => void; cancel: () => void };

const ROWS = 64;
const PIXEL_BUDGET = 2_000_000;
const VERTEX = `
  attribute vec2 position, uv;
  uniform vec2 size;
  varying vec2 texCoord;

  void main() {
    gl_Position = vec4(2.0 * position.x / size.x - 1.0, 1.0 - 2.0 * position.y / size.y, 0.0, 1.0);
    texCoord = uv;
  }
`;
const FRAGMENT = `
  precision mediump float;
  uniform sampler2D snapshot;
  uniform float alpha;
  varying vec2 texCoord;

  void main() {
    gl_FragColor = texture2D(snapshot, texCoord) * alpha;
  }
`;

function shader(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return undefined;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return undefined;
}

function makeProgram(gl: WebGLRenderingContext) {
  const vertex = shader(gl, gl.VERTEX_SHADER, VERTEX);
  const fragment = shader(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  const program = vertex && fragment ? gl.createProgram() : null;
  if (program && vertex && fragment) {
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
  }
  if (vertex) gl.deleteShader(vertex);
  if (fragment) gl.deleteShader(fragment);
  if (program && gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
  if (program) gl.deleteProgram(program);
  return undefined;
}

function ease(progress: number): number {
  const t = Math.max(0, Math.min(1, progress));
  return t * t * (3 - 2 * t);
}

type Section = { x: number; y: number; width: number };

export function genieSection(
  from: Box,
  to: Box,
  progress: number,
  row: number,
  result: Section = { x: 0, y: 0, width: 0 },
): Section {
  const pull = ease(row);
  const start = 0.24 * (1 - pull);
  const end = 1 - 0.22 * pull;
  const bend = ease((progress - start) / (end - start));
  // Limit the stagger to the space below both source edges. The correction
  // increases down the mesh, so it can never reverse the order of the rows.
  const gap = Math.max(0, Math.min(to.y - from.y, to.y + to.height - from.y - from.height));
  const stagger = Math.min(gap * 0.68, 210) * progress * (1 - progress);
  const y = from.y + row * from.height;
  result.x = from.x + (to.x - from.x) * bend;
  result.y = y + (to.y + row * to.height - y) * progress + (2 * pull - 1) * stagger;
  result.width = from.width + (to.width - from.width) * bend;
  return result;
}

// 只复制灯的颜色和可用状态，不把按钮、焦点或事件带到动画图层。
function createLightLayer(source: HTMLElement, from: Box) {
  const bounds = source.getBoundingClientRect();
  const layer = document.createElement('div');
  layer.className = 'desktop-app-traffic';
  layer.setAttribute('aria-hidden', 'true');
  Object.assign(layer.style, {
    position: 'fixed',
    display: 'flex',
    pointerEvents: 'none',
    left: '0',
    top: '0',
  });
  for (const child of source.children) {
    const dot = document.createElement('span');
    const style = getComputedStyle(child);
    dot.style.setProperty('--window-light-color', style.getPropertyValue('--window-light-color'));
    dot.style.opacity = style.opacity;
    layer.append(dot);
  }
  return { source, layer, x: bounds.left - from.x, y: bounds.top + bounds.height / 2 - from.y };
}

/** One GPU context per desktop. Visual layers keep the original window's stacking order. */
export function createGenieRenderer() {
  const surface = document.createElement('canvas');
  surface.width = surface.height = 1;
  const gl = surface.getContext('webgl', {
    alpha: true,
    premultipliedAlpha: true,
    depth: false,
    antialias: true,
  });
  if (!gl) return undefined;
  const program = makeProgram(gl);
  const buffer = gl.createBuffer();
  const positions = gl.createBuffer();
  if (!program || !buffer || !positions) {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return undefined;
  }

  // The horizontal mapping is affine along each row. A shared two-vertex strip
  // per row gives the same interpolation as further horizontal subdivisions.
  const vertices = new Float32Array((ROWS + 1) * 4);
  for (let row = 0; row <= ROWS; row++) vertices.set([0, row / ROWS, 1, row / ROWS], row * 4);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  const uv = gl.getAttribLocation(program, 'uv');
  gl.enableVertexAttribArray(uv);
  gl.vertexAttribPointer(uv, 2, gl.FLOAT, false, 0, 0);
  const coordinates = new Float32Array(vertices.length);
  const section = { x: 0, y: 0, width: 0 };
  const position = gl.getAttribLocation(program, 'position');
  gl.bindBuffer(gl.ARRAY_BUFFER, positions);
  gl.bufferData(gl.ARRAY_BUFFER, coordinates.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.enable(gl.SCISSOR_TEST);

  const sizeUniform = gl.getUniformLocation(program, 'size');
  const alphaUniform = gl.getUniformLocation(program, 'alpha');
  const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  const effects = new Set<() => void>();
  let lost = false;
  surface.addEventListener('webglcontextlost', () => {
    lost = true;
    for (const finish of effects) finish();
  });

  return {
    get unavailable() {
      return lost || gl.isContextLost();
    },
    async animate(
      host: HTMLElement,
      element: HTMLElement,
      from: Box,
      to: Box,
      restoring: boolean,
      signal: AbortSignal,
      handoff: () => boolean,
      setSourceVisible: (visible: boolean) => void,
      onFinish: () => void,
    ): Promise<GenieMotion | undefined> {
      const group = element.querySelector<HTMLElement>(
        ':scope > [data-window-header] .desktop-app-traffic',
      );
      const lights = group?.offsetWidth ? createLightLayer(group, from) : undefined;
      const snapshot = await captureWindow(element, from, signal, lights?.source);
      if (!snapshot || signal.aborted || !element.isConnected || lost || gl.isContextLost())
        return undefined;
      const left = Math.max(0, Math.floor(Math.min(from.x, to.x)));
      const top = Math.max(0, Math.floor(Math.min(from.y, to.y)));
      const width =
        Math.min(window.innerWidth, Math.ceil(Math.max(from.x + from.width, to.x + to.width))) -
        left;
      const height =
        Math.min(window.innerHeight, Math.ceil(Math.max(from.y + from.height, to.y + to.height))) -
        top;
      if (
        width <= 0 ||
        height <= 0 ||
        snapshot.texture.width > maxTextureSize ||
        snapshot.texture.height > maxTextureSize
      )
        return undefined;

      const layer = document.createElement('canvas');
      const context = layer.getContext('2d');
      const texture = gl.createTexture();
      if (!context || !texture) {
        gl.deleteTexture(texture);
        return undefined;
      }

      const scale = Math.min(
        window.devicePixelRatio || 1,
        2,
        maxTextureSize / width,
        maxTextureSize / height,
        Math.sqrt(PIXEL_BUDGET / (width * height)),
      );
      const w = (layer.width = Math.max(1, Math.round(width * scale)));
      const h = (layer.height = Math.max(1, Math.round(height * scale)));
      layer.className = 'meowv-os-genie-motion';
      layer.setAttribute('aria-hidden', 'true');
      Object.assign(layer.style, {
        position: 'fixed',
        left: `${left}px`,
        top: `${top}px`,
        width: `${width}px`,
        height: `${height}px`,
        pointerEvents: 'none',
      });
      context.globalCompositeOperation = 'copy';

      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, snapshot.texture);
        if (gl.getError() !== gl.NO_ERROR) throw new Error('Texture upload failed');
      } catch {
        gl.deleteTexture(texture);
        return undefined;
      } finally {
        snapshot.texture.width = snapshot.texture.height = 1;
      }
      if (surface.width < w) surface.width = w;
      if (surface.height < h) surface.height = h;

      const endOfHandoff = -motionPresets.window.genieHandoff / motionPresets.window.genie;
      let progress = restoring ? 1 : 0;
      let sourceVisible = false;
      let direction = restoring ? -1 : 1;
      let frame = 0;
      let lastTime = performance.now();

      function paint() {
        if (lost || gl!.isContextLost()) return false;
        const amount = ease(progress);
        const opacity = 1 - ease((progress - 0.9) / 0.1);
        const revealSource = progress < 0;
        gl!.viewport(0, 0, w, h);
        gl!.scissor(0, 0, w, h);
        gl!.clear(gl!.COLOR_BUFFER_BIT);
        gl!.bindTexture(gl!.TEXTURE_2D, texture);
        for (let row = 0; row <= ROWS; row++) {
          genieSection(from, to, amount, row / ROWS, section);
          const offset = row * 4;
          coordinates[offset] = section.x - left;
          coordinates[offset + 1] = section.y - top;
          coordinates[offset + 2] = section.x + section.width - left;
          coordinates[offset + 3] = section.y - top;
        }
        gl!.bufferSubData(gl!.ARRAY_BUFFER, 0, coordinates);
        gl!.uniform2f(sizeUniform, width, height);
        gl!.uniform1f(alphaUniform, opacity);
        gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, (ROWS + 1) * 2);
        context!.drawImage(surface, 0, surface.height - h, w, h, 0, 0, w, h);
        layer.style.zIndex = element.style.zIndex;
        // Fade only once the texture is exactly aligned. The live window below
        // restores its backdrop blur and draws the sole shadow during this handoff.
        const layerOpacity = revealSource ? 1 - ease(progress / endOfHandoff) : 1;
        layer.style.opacity = String(layerOpacity);
        if (lights) {
          // 跟随标题栏中心所在的网格截面，宽高和间距保持原值。
          genieSection(from, to, amount, lights.y / from.height, section);
          const x = section.x + (lights.x * section.width) / from.width;
          lights.layer.style.transform = `translate3d(${x}px,calc(${section.y}px - 50%),0)`;
          lights.layer.style.zIndex = layer.style.zIndex;
          lights.layer.style.opacity = String(layerOpacity * (1 - ease((amount - 0.45) / 0.2)));
        }
        if (revealSource) {
          // Source-over would make two glass surfaces briefly more opaque.
          const liveOpacity = (1 - layerOpacity) / (1 - snapshot!.coverage * layerOpacity);
          element.style.setProperty('--meowv-os-genie-live-opacity', String(liveOpacity));
        }
        if (revealSource !== sourceVisible) {
          sourceVisible = revealSource;
          layer.toggleAttribute('data-genie-handoff', revealSource);
          element.toggleAttribute('data-window-motion-handoff', revealSource);
          if (!revealSource) element.style.removeProperty('--meowv-os-genie-live-opacity');
          setSourceVisible(revealSource);
        }

        const shadow = snapshot!.shadow;
        const strength = 1 - ease((amount - 0.08) / 0.68);
        layer.style.filter =
          !revealSource && shadow && strength > 0
            ? `drop-shadow(${shadow.offsetX * strength}px ${shadow.offsetY * strength}px ${shadow.blur * strength}px color-mix(in srgb, ${shadow.color} ${100 * strength}%, transparent))`
            : 'none';
        return true;
      }

      function draw(time: number) {
        const elapsed = Math.max(0, time - lastTime);
        lastTime = time;
        progress = Math.max(
          endOfHandoff,
          Math.min(1, progress + (direction * elapsed) / motionPresets.window.genie),
        );
        try {
          if (paint() && progress !== (direction === 1 ? 1 : endOfHandoff)) {
            frame = requestAnimationFrame(draw);
            return;
          }
        } catch {
          // A lost drawing surface must still settle the window state.
        }
        onFinish();
      }

      function cancel() {
        cancelAnimationFrame(frame);
        effects.delete(onFinish);
        gl!.deleteTexture(texture);
        element.removeAttribute('data-window-motion-handoff');
        element.style.removeProperty('--meowv-os-genie-live-opacity');
        lights?.layer.remove();
        layer.remove();
        layer.width = layer.height = 1;
      }

      try {
        if (paint() && handoff()) {
          host.append(layer);
          if (lights) host.append(lights.layer);
          effects.add(onFinish);
          frame = requestAnimationFrame(draw);
          return {
            reverse() {
              direction *= -1;
            },
            cancel,
          };
        }
      } catch {
        // If the first frame cannot be drawn, the controller runs the live animation.
      }
      cancel();
      return undefined;
    },
    dispose() {
      gl.deleteBuffer(buffer);
      gl.deleteBuffer(positions);
      gl.deleteProgram(program);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
