import { DEFAULT_CURVES, buildLut, curvesAreIdentity } from "./curves";
import type { CurveSet } from "./curves";
import { orientedSize } from "./geometry";
import type { Size } from "./geometry";
import { gradingIsIdentity, mixerIsIdentity, wheelUniforms } from "./grading";
import { MaskTextures } from "./maskTextures";
import { activeMasks, maskUniforms } from "./masks";
import { computeScopes } from "./scopes";
import type { ScopeData } from "./scopes";
import type { EditSettings } from "./settings";

const SCOPE_EDGE = 256;

export interface RenderOptions {
  /** While cropping: show the whole straightened photo, with empty corners dark, instead of the cropped result. */
  showFrame?: boolean;
  /** The id of a mask to paint red over the picture, so you can see what it covers. */
  maskView?: string | null;
}

const VERTEX = `#version 300 es
out vec2 v_uv;
void main() {
  // One oversized triangle that covers the screen, so no vertex buffer is needed
  vec2 pos = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  v_uv = vec2(pos.x, 1.0 - pos.y);
  gl_Position = vec4(pos * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2DArray;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_image;
uniform sampler2D u_curve;
uniform sampler2DArray u_maskTex;
uniform float u_curveOn;
uniform float u_exposure;
uniform float u_contrast;
uniform float u_highlights;
uniform float u_shadows;
uniform float u_whites;
uniform float u_blacks;
uniform float u_temperature;
uniform float u_tint;
uniform float u_vibrance;
uniform float u_saturation;
uniform float u_sharpen;
uniform float u_vignette;
uniform float u_grain;
uniform float u_mixOn;
uniform float u_mixH[8];
uniform float u_mixS[8];
uniform float u_mixL[8];
uniform float u_gradeOn;
uniform vec3 u_wheelColor[4];
uniform float u_wheelLum[4];
uniform int u_maskCount;
uniform float u_maskView;
uniform vec4 u_mA[6];      // type, invert, density, feather
uniform vec4 u_mG[6];      // geometry
uniform vec4 u_mR[6];      // angle, colour tolerance, colour smoothness, layer
uniform vec4 u_mC[6];      // picked colour
uniform vec4 u_mL[6];      // luminance range: on, low, high, smoothness
uniform vec4 u_mAdjA[6];   // exposure, contrast, highlights, shadows
uniform vec4 u_mAdjB[6];   // temperature, tint, vibrance, saturation
uniform vec4 u_crop;       // x, y, width, height of the crop inside the straightened picture (0 to 1)
uniform float u_angle;     // straighten angle in radians
uniform float u_quarter;   // quarter turns clockwise, 0 to 3
uniform vec2 u_flip;       // 1.0 where the picture is mirrored horizontally / vertically
uniform vec2 u_oriented;   // size in pixels after the quarter turns, before straightening
uniform vec2 u_outSize;    // size in pixels of the picture being drawn
uniform float u_showFrame; // 1.0 while cropping: show the whole frame

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

vec3 srgbToLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}

vec3 linearToSrgb(vec3 c) {
  c = max(c, vec3(0.0));
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}

// Tone controls work on display-encoded values, which may exceed 1.0 after an exposure boost
vec3 toneWith(vec3 p, float contrast, float highlights, float shadows, float whites, float blacks) {
  vec3 hiMask = smoothstep(0.45, 1.0, p);
  vec3 loMask = 1.0 - smoothstep(0.0, 0.55, p);

  p += highlights * 0.32 * hiMask * p;
  p += shadows * 0.30 * loMask * (1.0 - clamp(p, 0.0, 1.0));
  p += whites * 0.20 * smoothstep(0.7, 1.0, p);
  p += blacks * 0.18 * (1.0 - smoothstep(0.0, 0.3, p));
  p = max(p, vec3(0.0));

  vec3 pc = clamp(p, 0.0, 1.0);
  vec3 sCurve = pc * pc * (3.0 - 2.0 * pc);
  if (contrast >= 0.0) {
    p = mix(p, sCurve, contrast);
  } else {
    p = mix(p, vec3(0.5), -contrast * 0.6);
  }
  return p;
}

vec3 tone(vec3 p) {
  return toneWith(p, u_contrast, u_highlights, u_shadows, u_whites, u_blacks);
}

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// ---- colour mixer: eight colour ranges, each with its own hue, saturation and luminance shift ----
const float MIX_CENTER[8] = float[8](0.0, 0.083333, 0.166667, 0.333333, 0.5, 0.666667, 0.777778, 0.916667);
const float MIX_WIDTH[8] = float[8](0.083333, 0.083333, 0.166667, 0.166667, 0.166667, 0.166667, 0.138889, 0.138889);

vec3 rgb2hsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  float e = 1.0e-10;
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}

vec3 hsv2rgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}

float hueDist(float a, float b) {
  float d = abs(a - b);
  return min(d, 1.0 - d);
}

vec3 colorMixer(vec3 p) {
  vec3 hsv = rgb2hsv(p);
  // greys have no real hue, so the mixer fades out where there is little colour
  float gate = smoothstep(0.02, 0.18, hsv.y * hsv.z);
  if (gate <= 0.0) return p;

  float sum = 0.0;
  float dh = 0.0;
  float ds = 0.0;
  float dl = 0.0;
  for (int i = 0; i < 8; i++) {
    float w = 1.0 - smoothstep(0.0, MIX_WIDTH[i], hueDist(hsv.x, MIX_CENTER[i]));
    sum += w;
    dh += w * u_mixH[i];
    ds += w * u_mixS[i];
    dl += w * u_mixL[i];
  }
  if (sum > 1.0) {
    dh /= sum;
    ds /= sum;
    dl /= sum;
  }
  hsv.x = fract(hsv.x + dh * gate * 0.083333);
  hsv.y = clamp(hsv.y * (1.0 + ds * gate), 0.0, 1.0);
  hsv.z = clamp(hsv.z * (1.0 + dl * gate * 0.6), 0.0, 1.0);
  return hsv2rgb(hsv);
}

// ---- masks: local edits that only apply where a mask is strong ----
vec3 localAdjust(vec3 p, vec4 a, vec4 b) {
  vec3 lin = srgbToLinear(clamp(p, 0.0, 1.0));
  vec3 gain = vec3(1.0 + 0.30 * b.x, 1.0 - 0.16 * b.y, 1.0 - 0.30 * b.x);
  gain /= dot(gain, LUMA);
  lin *= gain * exp2(a.x);
  vec3 q = clamp(toneWith(linearToSrgb(lin), a.y, a.z, a.w, 0.0, 0.0), 0.0, 1.0);
  float luma = dot(q, LUMA);
  float hi = max(q.r, max(q.g, q.b));
  float lo = min(q.r, min(q.g, q.b));
  float chroma = (hi - lo) / max(hi, 0.0001);
  float amt = max(1.0 + b.w + b.z * (1.0 - chroma), 0.0);
  return mix(vec3(luma), q, amt);
}

// How strongly mask i applies at a point of the original photo (0 to 1)
float maskWeight(int i, vec2 uv, vec3 srcColor) {
  vec4 a = u_mA[i];
  vec4 g = u_mG[i];
  vec4 r = u_mR[i];
  vec2 ts = vec2(textureSize(u_image, 0));
  vec2 scale = vec2(ts.x / ts.y, 1.0);   // so distances are the same in every direction
  vec2 pc = uv * scale;
  int type = int(a.x + 0.5);
  float m = 1.0;

  if (type == 0) {
    // linear gradient: full at the start point, fading to nothing at the end point
    vec2 p1 = g.xy * scale;
    vec2 d = g.zw * scale - p1;
    float t = dot(pc - p1, d) / max(dot(d, d), 1.0e-6);
    m = 1.0 - smoothstep(0.0, 1.0, t);
  } else if (type == 1) {
    // radial gradient: an ellipse that fades out towards its edge
    vec2 p = pc - g.xy * scale;
    float c = cos(r.x);
    float s = sin(r.x);
    vec2 q = vec2(c * p.x + s * p.y, -s * p.x + c * p.y);
    float e = length(q / max(g.zw, vec2(0.001)));
    m = 1.0 - smoothstep(1.0 - a.w, 1.0, e);
  } else if (type == 2) {
    m = textureLod(u_maskTex, vec3(uv, float(i)), 0.0).r;
  }
  if (a.y > 0.5) m = 1.0 - m;

  // limit the mask to a colour range
  if (r.y > 0.0) {
    vec3 diff = srcColor - u_mC[i].rgb;
    float rm = 0.5 * (srcColor.r + u_mC[i].r);
    float dist = sqrt((2.0 + rm) * diff.r * diff.r + 4.0 * diff.g * diff.g + (3.0 - rm) * diff.b * diff.b) / 3.0;
    float edge1 = r.y;
    float edge0 = min(r.y * (1.0 - 0.95 * r.z), edge1 - 0.002);
    m *= 1.0 - smoothstep(edge0, edge1, dist);
  }

  // limit the mask to a brightness range
  vec4 lr = u_mL[i];
  if (lr.x > 0.5) {
    float l = dot(srcColor, LUMA);
    float soft = lr.w * 0.3 + 0.004;
    float lowSide = lr.y <= 0.001 ? 1.0 : smoothstep(lr.y - soft, lr.y + soft, l);
    float highSide = lr.z >= 0.999 ? 1.0 : 1.0 - smoothstep(lr.z - soft, lr.z + soft, l);
    m *= lowSide * highSide;
  }
  return m * a.z;
}

// Finds where a point of the finished picture comes from in the original photo.
// Returns false for points that fall outside the (straightened) photo.
bool mapToSource(vec2 uv, out vec2 src) {
  vec2 f = u_crop.xy + uv * u_crop.zw;                   // position in the straightened picture
  vec2 p = (f - 0.5) * u_oriented;                       // pixels from its centre
  float c = cos(u_angle);
  float s = sin(u_angle);
  vec2 q = vec2(c * p.x + s * p.y, -s * p.x + c * p.y);  // undo the straighten rotation
  vec2 o = q / u_oriented + 0.5;                         // position in the turned and mirrored photo
  bool inside = o.x >= 0.0 && o.x <= 1.0 && o.y >= 0.0 && o.y <= 1.0;
  o = mix(o, vec2(1.0) - o, u_flip);                     // undo the mirroring
  if (u_quarter > 0.5 && u_quarter < 1.5) {
    src = vec2(o.y, 1.0 - o.x);                          // undo the quarter turns
  } else if (u_quarter > 1.5 && u_quarter < 2.5) {
    src = vec2(1.0 - o.x, 1.0 - o.y);
  } else if (u_quarter > 2.5) {
    src = vec2(1.0 - o.y, o.x);
  } else {
    src = o;
  }
  return inside;
}

void main() {
  vec2 srcUv;
  bool inside = mapToSource(v_uv, srcUv);
  vec3 src = texture(u_image, srcUv).rgb;
  vec3 lin = srgbToLinear(src);

  // White balance as per-channel gains, normalised so brightness stays about the same
  vec3 gain = vec3(1.0 + 0.30 * u_temperature, 1.0 - 0.16 * u_tint, 1.0 - 0.30 * u_temperature);
  gain /= dot(gain, LUMA);
  lin *= gain * exp2(u_exposure);

  vec3 p = tone(linearToSrgb(lin));
  p = clamp(p, 0.0, 1.0);

  // Vibrance lifts muted colours more than colours that are already strong
  float luma = dot(p, LUMA);
  float hi = max(p.r, max(p.g, p.b));
  float lo = min(p.r, min(p.g, p.b));
  float chroma = (hi - lo) / max(hi, 0.0001);
  float amount = max(1.0 + u_saturation + u_vibrance * (1.0 - chroma), 0.0);
  p = mix(vec3(luma), p, amount);

  // Colour mixer
  if (u_mixOn > 0.5) p = colorMixer(clamp(p, 0.0, 1.0));

  // Colour grading wheels: tint the shadows, midtones and highlights separately
  if (u_gradeOn > 0.5) {
    float l = dot(clamp(p, 0.0, 1.0), LUMA);
    float wShadow = 1.0 - smoothstep(0.0, 0.55, l);
    float wLight = smoothstep(0.45, 1.0, l);
    float wMid = max(0.0, 1.0 - wShadow - wLight);
    vec3 shift = u_wheelColor[0] * wShadow + u_wheelColor[1] * wMid + u_wheelColor[2] * wLight + u_wheelColor[3];
    float lift = u_wheelLum[0] * wShadow + u_wheelLum[1] * wMid + u_wheelLum[2] * wLight + u_wheelLum[3];
    p = clamp(p + shift + lift, 0.0, 1.0);
  }

  // Tone curves: a lookup table that folds the RGB curve and each colour channel's curve together
  if (u_curveOn > 0.5) {
    vec3 t = (clamp(p, 0.0, 1.0) * 255.0 + 0.5) / 256.0;
    p = vec3(
      texture(u_curve, vec2(t.r, 0.5)).r,
      texture(u_curve, vec2(t.g, 0.5)).g,
      texture(u_curve, vec2(t.b, 0.5)).b
    );
  }

  // Local adjustments: each mask blends in its own edits where the mask is strong
  float viewWeight = 0.0;
  for (int i = 0; i < 6; i++) {
    if (i >= u_maskCount) break;
    float m = maskWeight(i, srcUv, src);
    if (float(i) == u_maskView) viewWeight = m;
    if (m > 0.001) p = mix(p, localAdjust(p, u_mAdjA[i], u_mAdjB[i]), m);
  }

  // Sharpening: add back the difference between each pixel and the average of its neighbours
  if (u_sharpen > 0.0) {
    vec2 texel = 1.0 / vec2(textureSize(u_image, 0));
    vec3 blur = 0.25 * (
      texture(u_image, srcUv + vec2(texel.x, 0.0)).rgb +
      texture(u_image, srcUv - vec2(texel.x, 0.0)).rgb +
      texture(u_image, srcUv + vec2(0.0, texel.y)).rgb +
      texture(u_image, srcUv - vec2(0.0, texel.y)).rgb
    );
    p += (src - blur) * u_sharpen * 2.2;
  }

  // Vignette: darken (negative) or lighten (positive) towards the corners of the finished picture
  if (u_vignette != 0.0) {
    vec2 aspect = vec2(u_outSize.x / u_outSize.y, 1.0);
    float r = length((v_uv - 0.5) * aspect) / length(aspect * 0.5);
    float edge = smoothstep(0.3, 1.05, r);
    if (u_vignette < 0.0) {
      p *= 1.0 + u_vignette * 0.85 * edge;
    } else {
      p = mix(p, vec3(1.0), u_vignette * 0.6 * edge);
    }
  }

  // Grain: the same texture whatever the export size, strongest in the midtones
  if (u_grain > 0.0) {
    float scale = min(1.0, 1400.0 / max(u_outSize.x, u_outSize.y));
    float noise = hash(floor(v_uv * u_outSize * scale)) - 0.5;
    float midtones = 1.0 - abs(dot(p, LUMA) * 2.0 - 1.0) * 0.6;
    p += noise * u_grain * 0.22 * midtones;
  }

  p = clamp(p, 0.0, 1.0);
  // While looking at a mask, paint it red
  if (u_maskView >= 0.0) p = mix(p, vec3(0.96, 0.22, 0.28), viewWeight * 0.6);
  // While cropping, the empty corners of a tilted photo show as dark
  if (!inside && u_showFrame > 0.5) p = vec3(0.035, 0.05, 0.05);
  outColor = vec4(p, 1.0);
}`;

const UNIFORM_NAMES = [
  "u_image",
  "u_curve",
  "u_maskTex",
  "u_curveOn",
  "u_exposure",
  "u_contrast",
  "u_highlights",
  "u_shadows",
  "u_whites",
  "u_blacks",
  "u_temperature",
  "u_tint",
  "u_vibrance",
  "u_saturation",
  "u_sharpen",
  "u_vignette",
  "u_grain",
  "u_mixOn",
  "u_gradeOn",
  "u_maskCount",
  "u_maskView",
  "u_crop",
  "u_angle",
  "u_quarter",
  "u_flip",
  "u_oriented",
  "u_outSize",
  "u_showFrame",
] as const;

type UniformName = (typeof UNIFORM_NAMES)[number];

const ARRAY_UNIFORMS = {
  mixH: "u_mixH[0]",
  mixS: "u_mixS[0]",
  mixL: "u_mixL[0]",
  wheelColor: "u_wheelColor[0]",
  wheelLum: "u_wheelLum[0]",
  mA: "u_mA[0]",
  mG: "u_mG[0]",
  mR: "u_mR[0]",
  mC: "u_mC[0]",
  mL: "u_mL[0]",
  mAdjA: "u_mAdjA[0]",
  mAdjB: "u_mAdjB[0]",
} as const;

type ArrayName = keyof typeof ARRAY_UNIFORMS;

function compile(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Could not create a graphics shader.");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? "unknown error";
    gl.deleteShader(shader);
    throw new Error(`The editor's graphics code failed to compile: ${log}`);
  }
  return shader;
}

export class DevelopRenderer {
  readonly width: number;
  readonly height: number;
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly texture: WebGLTexture;
  private readonly uniforms: Record<UniformName, WebGLUniformLocation | null>;
  private readonly arrays: Record<ArrayName, WebGLUniformLocation | null>;
  private readonly scopeTexture: WebGLTexture;
  private readonly scopeFbo: WebGLFramebuffer;
  private readonly scopeWidth: number;
  private readonly scopeHeight: number;
  private readonly scopePixels: Uint8Array;
  private readonly curveTexture: WebGLTexture;
  private readonly maskTextures: MaskTextures;
  private curveRef: CurveSet = DEFAULT_CURVES;
  private thumbTexture: WebGLTexture | null = null;
  private thumbFbo: WebGLFramebuffer | null = null;
  private thumbWidth = 0;
  private thumbHeight = 0;

  constructor(canvas: HTMLCanvasElement, image: ImageBitmap) {
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false });
    if (!gl)
      throw new Error(
        "Your browser doesn't support WebGL 2, which the editor needs.",
      );
    this.canvas = canvas;
    this.gl = gl;

    // The canvas follows the size of the finished picture; CSS scales it to fit the screen
    this.width = image.width;
    this.height = image.height;
    canvas.width = this.width;
    canvas.height = this.height;

    const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
    const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
    const program = gl.createProgram();
    if (!program) throw new Error("Could not create the graphics program.");
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program) ?? "unknown error";
      gl.deleteProgram(program);
      throw new Error(`The editor's graphics program failed to link: ${log}`);
    }
    this.program = program;

    this.uniforms = Object.fromEntries(
      UNIFORM_NAMES.map((name) => [name, gl.getUniformLocation(program, name)]),
    ) as Record<UniformName, WebGLUniformLocation | null>;
    this.arrays = Object.fromEntries(
      (Object.keys(ARRAY_UNIFORMS) as ArrayName[]).map((key) => [
        key,
        gl.getUniformLocation(program, ARRAY_UNIFORMS[key]),
      ]),
    ) as Record<ArrayName, WebGLUniformLocation | null>;

    // The photo itself, with mipmaps so the small scope copy is sampled smoothly
    const texture = gl.createTexture();
    if (!texture) throw new Error("Could not create a graphics texture.");
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.texture = texture;

    // A small off-screen target used to measure the edited photo for the scopes
    const scale = Math.min(1, SCOPE_EDGE / Math.max(image.width, image.height));
    this.scopeWidth = Math.max(1, Math.round(image.width * scale));
    this.scopeHeight = Math.max(1, Math.round(image.height * scale));
    this.scopePixels = new Uint8Array(this.scopeWidth * this.scopeHeight * 4);

    const scopeTexture = gl.createTexture();
    if (!scopeTexture) throw new Error("Could not create a graphics texture.");
    gl.bindTexture(gl.TEXTURE_2D, scopeTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      this.scopeWidth,
      this.scopeHeight,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
    );
    this.scopeTexture = scopeTexture;

    const scopeFbo = gl.createFramebuffer();
    if (!scopeFbo) throw new Error("Could not create a graphics buffer.");
    gl.bindFramebuffer(gl.FRAMEBUFFER, scopeFbo);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      scopeTexture,
      0,
    );
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error("Your graphics card can't render the histogram.");
    }
    this.scopeFbo = scopeFbo;

    // The tone curve lookup table
    const curveTexture = gl.createTexture();
    if (!curveTexture) throw new Error("Could not create a graphics texture.");
    gl.bindTexture(gl.TEXTURE_2D, curveTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      256,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      buildLut(DEFAULT_CURVES),
    );
    this.curveTexture = curveTexture;

    // Painted brush masks
    this.maskTextures = new MaskTextures(gl, image.width, image.height);
  }

  /** The size of the finished picture: the crop, or the whole straightened frame while cropping. */
  private outputSize(settings: EditSettings, frame: boolean): Size {
    const oriented = orientedSize(
      this.width,
      this.height,
      settings.crop.quarter,
    );
    if (frame) return oriented;
    return {
      width: Math.max(1, Math.round(settings.crop.w * oriented.width)),
      height: Math.max(1, Math.round(settings.crop.h * oriented.height)),
    };
  }

  private draw(
    settings: EditSettings,
    target: Size,
    out: Size,
    frame: boolean,
    maskView: string | null,
  ): void {
    const { gl, uniforms } = this;
    gl.viewport(0, 0, target.width, target.height);
    gl.useProgram(this.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);

    gl.uniform1i(uniforms.u_image, 0);
    gl.uniform1f(uniforms.u_exposure, settings.exposure);
    gl.uniform1f(uniforms.u_contrast, settings.contrast / 100);
    gl.uniform1f(uniforms.u_highlights, settings.highlights / 100);
    gl.uniform1f(uniforms.u_shadows, settings.shadows / 100);
    gl.uniform1f(uniforms.u_whites, settings.whites / 100);
    gl.uniform1f(uniforms.u_blacks, settings.blacks / 100);
    gl.uniform1f(uniforms.u_temperature, settings.temperature / 100);
    gl.uniform1f(uniforms.u_tint, settings.tint / 100);
    gl.uniform1f(uniforms.u_vibrance, settings.vibrance / 100);
    gl.uniform1f(uniforms.u_saturation, settings.saturation / 100);
    gl.uniform1f(uniforms.u_sharpen, settings.sharpen / 100);
    gl.uniform1f(uniforms.u_vignette, settings.vignette / 100);
    gl.uniform1f(uniforms.u_grain, settings.grain / 100);

    const { grading, mixer } = settings;
    const mixOn = !mixerIsIdentity(mixer);
    gl.uniform1f(uniforms.u_mixOn, mixOn ? 1 : 0);
    if (mixOn) {
      gl.uniform1fv(
        this.arrays.mixH,
        Float32Array.from(mixer.hue, (value) => value / 100),
      );
      gl.uniform1fv(
        this.arrays.mixS,
        Float32Array.from(mixer.sat, (value) => value / 100),
      );
      gl.uniform1fv(
        this.arrays.mixL,
        Float32Array.from(mixer.lum, (value) => value / 100),
      );
    }
    const gradeOn = !gradingIsIdentity(grading);
    gl.uniform1f(uniforms.u_gradeOn, gradeOn ? 1 : 0);
    if (gradeOn) {
      const wheels = wheelUniforms(grading);
      gl.uniform3fv(this.arrays.wheelColor, wheels.colors);
      gl.uniform1fv(this.arrays.wheelLum, wheels.lums);
    }

    const { crop } = settings;
    const oriented = orientedSize(this.width, this.height, crop.quarter);
    if (frame) gl.uniform4f(uniforms.u_crop, 0, 0, 1, 1);
    else gl.uniform4f(uniforms.u_crop, crop.x, crop.y, crop.w, crop.h);
    gl.uniform1f(uniforms.u_angle, (crop.angle * Math.PI) / 180);
    gl.uniform1f(uniforms.u_quarter, crop.quarter);
    gl.uniform2f(uniforms.u_flip, crop.flipH ? 1 : 0, crop.flipV ? 1 : 0);
    gl.uniform2f(uniforms.u_oriented, oriented.width, oriented.height);
    gl.uniform2f(uniforms.u_outSize, out.width, out.height);
    gl.uniform1f(uniforms.u_showFrame, frame ? 1 : 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.curveTexture);
    if (settings.curves !== this.curveRef) {
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        0,
        0,
        256,
        1,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        buildLut(settings.curves),
      );
      this.curveRef = settings.curves;
    }
    gl.uniform1i(uniforms.u_curve, 1);
    gl.uniform1f(
      uniforms.u_curveOn,
      curvesAreIdentity(settings.curves) ? 0 : 1,
    );

    // Masks
    const active = activeMasks(settings.masks);
    this.maskTextures.sync(active);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.maskTextures.texture);
    gl.uniform1i(uniforms.u_maskTex, 2);
    gl.uniform1i(uniforms.u_maskCount, active.length);
    gl.uniform1f(
      uniforms.u_maskView,
      maskView === null ? -1 : active.findIndex((mask) => mask.id === maskView),
    );
    if (active.length > 0) {
      const data = maskUniforms(active);
      gl.uniform4fv(this.arrays.mA, data.a);
      gl.uniform4fv(this.arrays.mG, data.g);
      gl.uniform4fv(this.arrays.mR, data.r);
      gl.uniform4fv(this.arrays.mC, data.c);
      gl.uniform4fv(this.arrays.mL, data.l);
      gl.uniform4fv(this.arrays.mAdjA, data.adjA);
      gl.uniform4fv(this.arrays.mAdjB, data.adjB);
    }
    gl.activeTexture(gl.TEXTURE0);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  render(settings: EditSettings, options: RenderOptions = {}): void {
    const frame = options.showFrame === true;
    const out = this.outputSize(settings, frame);
    if (this.canvas.width !== out.width || this.canvas.height !== out.height) {
      this.canvas.width = out.width;
      this.canvas.height = out.height;
    }
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
    this.draw(settings, out, out, frame, options.maskView ?? null);
  }

  /** Renders a small copy of the edited photo and counts its pixels for the histogram and waveform. */
  readScopes(settings: EditSettings): ScopeData {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.scopeFbo);
    this.draw(
      settings,
      { width: this.scopeWidth, height: this.scopeHeight },
      this.outputSize(settings, false),
      false,
      null,
    );
    gl.readPixels(
      0,
      0,
      this.scopeWidth,
      this.scopeHeight,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      this.scopePixels,
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return computeScopes(this.scopePixels, this.scopeWidth, this.scopeHeight);
  }

  /** Renders a small picture of the photo with the given settings, for previews. Rows come back top-down. */
  renderThumb(settings: EditSettings, longEdge: number): ImageData {
    const { gl } = this;
    const out = this.outputSize(settings, false);
    const scale = Math.min(1, longEdge / Math.max(out.width, out.height));
    const width = Math.max(1, Math.round(out.width * scale));
    const height = Math.max(1, Math.round(out.height * scale));

    if (!this.thumbTexture || !this.thumbFbo) {
      const texture = gl.createTexture();
      const fbo = gl.createFramebuffer();
      if (!texture || !fbo)
        throw new Error("Could not create a preview buffer.");
      this.thumbTexture = texture;
      this.thumbFbo = fbo;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.bindTexture(gl.TEXTURE_2D, this.thumbTexture);
    if (width !== this.thumbWidth || height !== this.thumbHeight) {
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        width,
        height,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        null,
      );
      this.thumbWidth = width;
      this.thumbHeight = height;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.thumbFbo);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      this.thumbTexture,
      0,
    );

    this.draw(settings, { width, height }, out, false, null);

    const pixels = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // the graphics card hands rows back bottom-first, so flip them
    const flipped = new Uint8ClampedArray(width * height * 4);
    const row = width * 4;
    for (let y = 0; y < height; y++) {
      flipped.set(
        pixels.subarray((height - 1 - y) * row, (height - y) * row),
        y * row,
      );
    }
    return new ImageData(flipped, width, height);
  }

  dispose(): void {
    if (this.thumbFbo) this.gl.deleteFramebuffer(this.thumbFbo);
    if (this.thumbTexture) this.gl.deleteTexture(this.thumbTexture);
    this.maskTextures.dispose();
    this.gl.deleteFramebuffer(this.scopeFbo);
    this.gl.deleteTexture(this.scopeTexture);
    this.gl.deleteTexture(this.curveTexture);
    this.gl.deleteTexture(this.texture);
    this.gl.deleteProgram(this.program);
  }

  /** Frees the whole GPU context. Only for one-off canvases, like the one used for export. */
  release(): void {
    this.dispose();
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
