export type GL = WebGL2RenderingContext;

export type Program = { handle: WebGLProgram; spot: (name: string) => WebGLUniformLocation | null };

export const openGL = (canvas: HTMLCanvasElement): GL => {
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    desynchronized: false,
    powerPreference: "high-performance",
    preserveDrawingBuffer: false,
  });
  if (!gl) throw new Error("webgl2");
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  return gl;
};

const HEAD = "#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n";

export const link = (gl: GL, vertex: string, fragment: string): Program => {
  const handle = gl.createProgram()!;
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, HEAD + source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader) ?? "";
      const line = Number(/ERROR: \d+:(\d+)/.exec(log)?.[1] ?? 0);
      const near = (HEAD + source).split("\n").slice(Math.max(0, line - 3), line + 2).join("\n");
      throw new Error(log + "\n" + near);
    }
    gl.attachShader(handle, shader);
  }
  gl.linkProgram(handle);
  if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(handle) ?? "link");
  const spots = new Map<string, WebGLUniformLocation | null>();
  return {
    handle,
    spot: (name) => {
      if (!spots.has(name)) spots.set(name, gl.getUniformLocation(handle, name));
      return spots.get(name)!;
    },
  };
};

export type Target = { texture: WebGLTexture; frame: WebGLFramebuffer; width: number; height: number };

export const makeTarget = (gl: GL, width: number, height: number, kind: "rg" | "rgba", options: { repeat?: boolean; mips?: boolean } = {}): Target => {
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  const levels = options.mips ? Math.floor(Math.log2(Math.max(width, height))) + 1 : 1;
  gl.texStorage2D(gl.TEXTURE_2D, levels, kind === "rg" ? gl.RG8 : gl.RGBA8, width, height);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, options.mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const wrap = options.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  const frame = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  return { texture, frame, width, height };
};

export const dropTarget = (gl: GL, target: Target) => {
  gl.deleteFramebuffer(target.frame);
  gl.deleteTexture(target.texture);
};

export const makeTable = (gl: GL, data: Float32Array, width: number): WebGLTexture => {
  const height = Math.max(1, Math.ceil(data.length / 4 / width));
  const full = new Float32Array(width * height * 4);
  full.set(data);
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, height, 0, gl.RGBA, gl.FLOAT, full);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
};

export const bindTexture = (gl: GL, program: Program, name: string, unit: number, texture: WebGLTexture) => {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.uniform1i(program.spot(name), unit);
};
