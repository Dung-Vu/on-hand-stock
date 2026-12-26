import { STILL, apply, type Matrix, type Mesh, type Point, type Rect } from './puppet';

const FLOATS = 6;
const VERTEX = `#version 300 es
in vec2 at;in vec2 uv;in vec2 look;uniform vec2 size;out vec2 tex;out vec2 pos;out vec2 paint;
void main(){tex=uv;pos=at;paint=look;gl_Position=vec4(at/size*vec2(2,-2)+vec2(-1,1),0,1);}`;
// look.x: độ đậm. look.y: 0 là vật nhận ánh lửa, 1 là vật tự sáng (lửa, tàn).
const FRAGMENT = `#version 300 es
precision mediump float;in vec2 tex;in vec2 pos;in vec2 paint;uniform sampler2D sheet;uniform vec3 fire;out vec4 color;
void main(){vec4 c=texture(sheet,tex,-.6);float near=exp(-distance(pos,fire.xy)/380.);
vec3 lit=c.rgb*(1.+(fire.z-1.)*near*vec3(1.1,.72,.3)*(1.-paint.y));
color=vec4(lit,c.a*(1.-paint.y*.85))*paint.x;}`;

export interface Stage {
  /** Căng một lưới theo các xương: xương thứ n đứng sau khớp thứ n. */
  skin(mesh: Mesh, bones: readonly Matrix[], alpha?: number, glow?: number): void;
  /** Một ảnh cắt đặt thẳng vào cảnh. */
  sprite(source: Rect, at: Matrix, size: Point, alpha?: number, glow?: number): void;
  /** Dải mảnh chạy qua các điểm (lạt buộc). */
  ribbon(source: Rect, points: readonly Point[], width: number): void;
  draw(fire: readonly [number, number, number]): void;
  resize(width: number, height: number): void;
  destroy(): void;
}

/** Toàn cảnh là một lần vẽ duy nhất: mọi lớp xếp theo thứ tự gọi. Trả về null khi máy không có WebGL2. */
export function createStage(
  canvas: HTMLCanvasElement,
  image: TexImageSource,
  sheet: readonly [number, number],
  scene: readonly [number, number],
): Stage | null {
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [kind, code] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(kind);
    if (!shader) return null;
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  for (const [offset, name] of ['at', 'uv', 'look'].entries()) {
    const slot = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(slot);
    gl.vertexAttribPointer(slot, 2, gl.FLOAT, false, FLOATS * 4, offset * 8);
  }
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.uniform2f(gl.getUniformLocation(program, 'size'), scene[0], scene[1]);
  const fireSlot = gl.getUniformLocation(program, 'fire');

  let vertices = new Float32Array(FLOATS * 4096);
  let indices = new Uint16Array(3 * 8192);
  let vertexCount = 0;
  let indexCount = 0;

  const push = (x: number, y: number, u: number, v: number, alpha: number, glow: number) => {
    const at = vertexCount * FLOATS;
    if (at + FLOATS > vertices.length) {
      const bigger = new Float32Array(vertices.length * 2);
      bigger.set(vertices);
      vertices = bigger;
    }
    vertices[at] = x;
    vertices[at + 1] = y;
    vertices[at + 2] = u;
    vertices[at + 3] = v;
    vertices[at + 4] = alpha;
    vertices[at + 5] = glow;
    vertexCount += 1;
  };
  const face = (values: readonly number[], base: number) => {
    if (indexCount + values.length > indices.length) {
      const bigger = new Uint16Array(indices.length * 2);
      bigger.set(indices);
      indices = bigger;
    }
    for (const value of values) indices[indexCount++] = base + value;
  };

  return {
    skin(mesh, bones, alpha = 1, glow = 0) {
      const base = vertexCount;
      const [root = STILL] = bones;
      for (let v = 0; v < mesh.rest.length / 2; v += 1) {
        const at: Point = [mesh.rest[v * 2] as number, mesh.rest[v * 2 + 1] as number];
        let [x, y] = apply(root, at);
        for (let j = 0; j < mesh.joints; j += 1) {
          const weight = mesh.weights[v * mesh.joints + j] as number;
          if (!weight) continue;
          const [nx, ny] = apply(bones[j + 1] ?? root, at);
          x += (nx - x) * weight;
          y += (ny - y) * weight;
        }
        push(x, y, mesh.uv[v * 2] as number, mesh.uv[v * 2 + 1] as number, alpha, glow);
      }
      face(mesh.index, base);
    },
    sprite([x, y, w, h], at, [width, height], alpha = 1, glow = 0) {
      const base = vertexCount;
      for (const [s, t] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) {
        const [px, py] = apply(at, [(s - 0.5) * width, (t - 0.5) * height]);
        push(px, py, (x + s * w) / sheet[0], (y + t * h) / sheet[1], alpha, glow);
      }
      face([0, 1, 2, 0, 2, 3], base);
    },
    ribbon([x, y, w, h], points, width) {
      const base = vertexCount;
      points.forEach((point, index) => {
        const [before, after] = [points[index - 1] ?? point, points[index + 1] ?? point];
        const [dx, dy] = [after[0] - before[0], after[1] - before[1]];
        const length = Math.hypot(dx, dy) || 1;
        for (const side of [-0.5, 0.5]) {
          push(
            point[0] - (dy / length) * width * side,
            point[1] + (dx / length) * width * side,
            (x + (index / (points.length - 1)) * w) / sheet[0],
            (y + (side + 0.5) * h) / sheet[1],
            1,
            0,
          );
        }
        if (index) face([-2, -1, 0, -1, 1, 0], base + index * 2);
      });
    },
    draw(fire) {
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform3f(fireSlot, ...fire);
      gl.bufferData(gl.ARRAY_BUFFER, vertices.subarray(0, vertexCount * FLOATS), gl.DYNAMIC_DRAW);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices.subarray(0, indexCount), gl.DYNAMIC_DRAW);
      gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0);
      vertexCount = 0;
      indexCount = 0;
    },
    resize(width, height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    },
    destroy() {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
