import type { BoothBeautySettings, BoothFilterId } from '../boothCanvas.js';
import type { BoothRetroId, BoothWarpId } from './fxTypes.js';

const VERT_SRC = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  vUv.y = 1.0 - vUv.y;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 outColor;

uniform sampler2D uTex;
uniform vec2 uCropScale;
uniform vec2 uCropOffset;
uniform float uMirror;
uniform float uTime;
uniform int uWarpMode;   // 0=none, 1=fisheye, 2=bulge, 3=mirror-lr, 4=kaleidoscope
uniform int uRetroMode;  // 0=none, 1=y2k-vhs, 2=comic, 3=thermal, 4=night-vision, 5=portrait-blur, 6=pro-mist
uniform int uFilterMode; // 0=clean, 1=warm, 2=mist, 3=mono, 4=ccd
uniform float uBrightness; // -0.20..0.30
uniform float uSoftGlow;   // 0..1

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

vec2 toVideoUv(vec2 uv) {
  vec2 c = uv;
  if (uMirror > 0.5) {
    c.x = 1.0 - c.x;
  }
  return c * uCropScale + uCropOffset;
}

vec2 applyWarp(vec2 uv) {
  if (uWarpMode == 1) {
    // 0.5x Ultra-Wide Fisheye
    vec2 p = uv * 2.0 - 1.0;
    float r2 = dot(p, p);
    p *= (0.86 + 0.36 * r2);
    return clamp(p * 0.5 + 0.5, 0.001, 0.999);
  }
  if (uWarpMode == 2) {
    // Big-Head Center Bulge
    vec2 center = vec2(0.5, 0.46);
    vec2 d = uv - center;
    float r = length(d);
    float radius = 0.44;
    if (r < radius && r > 0.0001) {
      float rn = pow(r / radius, 0.52) * radius;
      return clamp(center + normalize(d) * rn, 0.001, 0.999);
    }
    return uv;
  }
  if (uWarpMode == 3) {
    // Left-Right Mirror Split
    vec2 m = uv;
    m.x = m.x < 0.5 ? m.x : 1.0 - m.x;
    return m;
  }
  if (uWarpMode == 4) {
    // 4-Way Kaleidoscope
    vec2 p = abs(uv - 0.5) * 2.0;
    return clamp(p, 0.001, 0.999);
  }
  return uv;
}

vec3 applyColorFilter(vec3 col) {
  if (uFilterMode == 1) {
    // Warm Pine Film
    vec3 sepia = vec3(
      dot(col, vec3(0.393, 0.769, 0.189)),
      dot(col, vec3(0.349, 0.686, 0.168)),
      dot(col, vec3(0.272, 0.534, 0.131))
    );
    col = mix(col, sepia, 0.18);
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(l), col, 1.12) * 1.03;
  } else if (uFilterMode == 2) {
    // Baguio Mist
    col = (col - 0.5) * 0.90 + 0.5;
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(l), col, 0.86) * 1.07;
  } else if (uFilterMode == 3) {
    // B&W Editorial
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    col = vec3((l - 0.5) * 1.16 + 0.53);
  } else if (uFilterMode == 4) {
    // 2000s CCD
    col = (col - 0.5) * 1.08 + 0.5;
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(l), col, 1.12);
    col.b = min(1.0, col.b * 1.05);
    col.g = min(1.0, col.g * 1.02);
  }

  if (abs(uBrightness) > 0.001) {
    col *= (1.0 + uBrightness);
  }
  if (uSoftGlow > 0.01) {
    col = (col - 0.5) * (1.0 - uSoftGlow * 0.08) + 0.5;
    col *= (1.0 + uSoftGlow * 0.08);
    col += vec3(0.03, 0.015, 0.015) * uSoftGlow;
  }
  return clamp(col, 0.0, 1.0);
}

vec3 thermalRamp(float t) {
  vec3 c0 = vec3(0.043, 0.047, 0.165);
  vec3 c1 = vec3(0.420, 0.114, 0.478);
  vec3 c2 = vec3(0.878, 0.227, 0.243);
  vec3 c3 = vec3(1.000, 0.682, 0.000);
  vec3 c4 = vec3(1.000, 0.984, 0.902);
  if (t < 0.25) return mix(c0, c1, t / 0.25);
  if (t < 0.50) return mix(c1, c2, (t - 0.25) / 0.25);
  if (t < 0.75) return mix(c2, c3, (t - 0.50) / 0.25);
  return mix(c3, c4, (t - 0.75) / 0.25);
}

void main() {
  vec2 warped = applyWarp(vUv);
  vec2 sampleUv = toVideoUv(warped);
  vec3 col = texture(uTex, sampleUv).rgb;

  if (uRetroMode == 1) {
    // Y2K Camcorder / VHS RGB split + scanlines + subtle noise
    float jitter = (hash(vec2(floor(vUv.y * 180.0), floor(uTime * 12.0))) - 0.5) * 0.003;
    float shift = 0.0045 + jitter;
    float r = texture(uTex, toVideoUv(clamp(warped + vec2(shift, 0.0), 0.001, 0.999))).r;
    float b = texture(uTex, toVideoUv(clamp(warped - vec2(shift, 0.0), 0.001, 0.999))).b;
    col = vec3(r, col.g, b);
    float scan = 0.92 + 0.08 * sin(vUv.y * 420.0);
    float grain = (hash(vUv * vec2(320.0, 240.0) + uTime * 3.0) - 0.5) * 0.06;
    col = col * scan + grain;
  } else if (uRetroMode == 2) {
    // Comic Pop-Art Halftone + Ink Outlines
    vec2 px = vec2(1.0 / 320.0, 1.0 / 240.0);
    float lC = dot(col, vec3(0.299, 0.587, 0.114));
    float lR = dot(texture(uTex, toVideoUv(clamp(warped + vec2(px.x, 0.0), 0.001, 0.999))).rgb, vec3(0.299, 0.587, 0.114));
    float lD = dot(texture(uTex, toVideoUv(clamp(warped + vec2(0.0, px.y), 0.001, 0.999))).rgb, vec3(0.299, 0.587, 0.114));
    float edge = abs(lC - lR) + abs(lC - lD);
    vec3 poster = floor(col * 4.5 + 0.5) / 4.5;
    float dotPattern = sin(vUv.x * 260.0) * sin(vUv.y * 260.0);
    poster *= (0.92 + 0.08 * step(0.0, dotPattern));
    col = edge > 0.15 ? vec3(0.08) : poster * 1.06;
  } else if (uRetroMode == 3) {
    // Thermal Camera
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    col = thermalRamp(clamp((l - 0.08) * 1.15, 0.0, 1.0));
  } else if (uRetroMode == 4) {
    // Night Vision Phosphor Green
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    float grain = (hash(vUv * 400.0 + uTime * 7.0) - 0.5) * 0.14;
    float vig = 1.0 - smoothstep(0.32, 0.78, length(vUv - 0.5));
    float g = clamp((l * 1.25 + grain) * (0.45 + 0.55 * vig), 0.0, 1.0);
    col = vec3(g * 0.18, g * 1.0, g * 0.25);
  } else if (uRetroMode == 5) {
    // DSLR Portrait Bokeh Blur (sharp center portrait oval, creamy 12-tap radial blur outside)
    vec2 dp = (vUv - vec2(0.5, 0.45)) / vec2(0.30, 0.38);
    float mask = smoothstep(0.72, 1.45, length(dp));
    if (mask > 0.01) {
      float rad = 0.014 * mask;
      vec3 acc = col;
      for (int i = 0; i < 12; i++) {
        float ang = float(i) * 0.5235987756;
        vec2 off = vec2(cos(ang), sin(ang)) * rad;
        acc += texture(uTex, toVideoUv(clamp(warped + off, 0.001, 0.999))).rgb;
      }
      col = mix(col, acc / 13.0, mask) * (1.0 - 0.08 * mask);
    }
  } else if (uRetroMode == 6) {
    // CineBloom / Pro-Mist Highlight Halation
    vec3 bloom = vec3(0.0);
    float rad = 0.012;
    for (int i = 0; i < 8; i++) {
      float ang = float(i) * 0.7853981634;
      vec2 off = vec2(cos(ang), sin(ang)) * rad;
      vec3 s = texture(uTex, toVideoUv(clamp(warped + off, 0.001, 0.999))).rgb;
      float hi = smoothstep(0.55, 0.98, dot(s, vec3(0.299, 0.587, 0.114)));
      bloom += s * hi;
    }
    bloom /= 8.0;
    col = clamp(col + bloom * vec3(0.42, 0.36, 0.32), 0.0, 1.0);
  }

  col = applyColorFilter(col);
  outColor = vec4(col, 1.0);
}
`;

function warpToInt(w: BoothWarpId): number {
  switch (w) {
    case 'fisheye':
      return 1;
    case 'bulge':
      return 2;
    case 'mirror-lr':
      return 3;
    case 'kaleidoscope':
      return 4;
    default:
      return 0;
  }
}

function retroToInt(r: BoothRetroId): number {
  switch (r) {
    case 'y2k-vhs':
      return 1;
    case 'comic':
      return 2;
    case 'thermal':
      return 3;
    case 'night-vision':
      return 4;
    case 'portrait-blur':
      return 5;
    case 'pro-mist':
      return 6;
    default:
      return 0;
  }
}

function filterToInt(f: BoothFilterId): number {
  switch (f) {
    case 'warm':
      return 1;
    case 'mist':
      return 2;
    case 'mono':
      return 3;
    case 'ccd':
      return 4;
    default:
      return 0;
  }
}

interface GlUniforms {
  uTex: WebGLUniformLocation | null;
  uCropScale: WebGLUniformLocation | null;
  uCropOffset: WebGLUniformLocation | null;
  uMirror: WebGLUniformLocation | null;
  uTime: WebGLUniformLocation | null;
  uWarpMode: WebGLUniformLocation | null;
  uRetroMode: WebGLUniformLocation | null;
  uFilterMode: WebGLUniformLocation | null;
  uBrightness: WebGLUniformLocation | null;
  uSoftGlow: WebGLUniformLocation | null;
}

export class GlWarpPass {
  private canvas: HTMLCanvasElement | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private tex: WebGLTexture | null = null;
  private buf: WebGLBuffer | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private uniforms: GlUniforms | null = null;
  private lost = false;

  constructor() {
    if (typeof document === 'undefined') return;
    this.init();
  }

  private init() {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
      powerPreference: 'default',
    });
    if (!gl) return;

    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      this.setupResources(gl);
    });

    this.canvas = canvas;
    this.gl = gl;
    this.setupResources(gl);
  }

  private compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  private setupResources(gl: WebGL2RenderingContext) {
    const vs = this.compile(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = this.compile(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return;

    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return;
    }

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    this.program = prog;
    this.vao = vao;
    this.buf = buf;
    this.tex = tex;
    this.uniforms = {
      uTex: gl.getUniformLocation(prog, 'uTex'),
      uCropScale: gl.getUniformLocation(prog, 'uCropScale'),
      uCropOffset: gl.getUniformLocation(prog, 'uCropOffset'),
      uMirror: gl.getUniformLocation(prog, 'uMirror'),
      uTime: gl.getUniformLocation(prog, 'uTime'),
      uWarpMode: gl.getUniformLocation(prog, 'uWarpMode'),
      uRetroMode: gl.getUniformLocation(prog, 'uRetroMode'),
      uFilterMode: gl.getUniformLocation(prog, 'uFilterMode'),
      uBrightness: gl.getUniformLocation(prog, 'uBrightness'),
      uSoftGlow: gl.getUniformLocation(prog, 'uSoftGlow'),
    };
  }

  public isAvailable(): boolean {
    return Boolean(this.canvas && this.gl && this.program && this.tex && this.uniforms && !this.lost);
  }

  public renderToContext(
    targetCtx: CanvasRenderingContext2D,
    video: HTMLVideoElement,
    targetW: number,
    targetH: number,
    opts: {
      mirror: boolean;
      warpId: BoothWarpId;
      retroId: BoothRetroId;
      filterId: BoothFilterId;
      beauty: BoothBeautySettings;
      timeSec: number;
    }
  ): boolean {
    if (
      !this.isAvailable() ||
      !this.canvas ||
      !this.gl ||
      !this.program ||
      !this.tex ||
      !this.vao ||
      !this.uniforms
    ) {
      return false;
    }

    const vw = video.videoWidth || targetW;
    const vh = video.videoHeight || targetH;
    if (vw <= 0 || vh <= 0) return false;

    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    const gl = this.gl;
    const uniforms = this.uniforms;
    gl.viewport(0, 0, targetW, targetH);
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);

    // Cover crop UV math
    const srcRatio = vw / vh;
    const dstRatio = targetW / targetH;
    let cropScaleX = 1;
    let cropScaleY = 1;
    if (srcRatio > dstRatio) {
      cropScaleX = dstRatio / srcRatio;
    } else {
      cropScaleY = srcRatio / dstRatio;
    }
    const cropOffsetX = (1 - cropScaleX) * 0.5;
    const cropOffsetY = (1 - cropScaleY) * 0.5;

    gl.uniform1i(uniforms.uTex, 0);
    gl.uniform2f(uniforms.uCropScale, cropScaleX, cropScaleY);
    gl.uniform2f(uniforms.uCropOffset, cropOffsetX, cropOffsetY);
    gl.uniform1f(uniforms.uMirror, opts.mirror ? 1 : 0);
    gl.uniform1f(uniforms.uTime, opts.timeSec);
    gl.uniform1i(uniforms.uWarpMode, warpToInt(opts.warpId));
    gl.uniform1i(uniforms.uRetroMode, retroToInt(opts.retroId));
    gl.uniform1i(uniforms.uFilterMode, filterToInt(opts.filterId));
    gl.uniform1f(uniforms.uBrightness, opts.beauty.brightness / 100);
    gl.uniform1f(uniforms.uSoftGlow, opts.beauty.softGlow / 100);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    targetCtx.drawImage(this.canvas, 0, 0, targetW, targetH);
    return true;
  }

  public dispose() {
    if (this.gl) {
      if (this.tex) this.gl.deleteTexture(this.tex);
      if (this.buf) this.gl.deleteBuffer(this.buf);
      if (this.vao) this.gl.deleteVertexArray(this.vao);
      if (this.program) this.gl.deleteProgram(this.program);
      this.gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    if (this.canvas) {
      this.canvas.width = 1;
      this.canvas.height = 1;
    }
    this.gl = null;
    this.canvas = null;
    this.program = null;
    this.tex = null;
    this.buf = null;
    this.vao = null;
    this.uniforms = null;
  }
}
