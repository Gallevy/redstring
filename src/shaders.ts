/**
 * Where a link runs, shared by links and pulses so that a pulse can never
 * leave its link. A link from a node to itself is drawn as a small loop.
 */
const curve = /* glsl */ `
uniform float uCurvature;
uniform float uSag;
const float LOOP_RADIUS = 14.0;
float tension = 1.0;

vec2 control(vec2 a, vec2 b) {
  vec2 along = b - a;
  // Every link hangs a little differently, but always the same way.
  float slack = 0.5 + fract(sin(dot(a + b, vec2(12.9898, 78.233))) * 43758.5);
  return (a + b) * 0.5
    + vec2(along.y, -along.x) * uCurvature
    + vec2(0.0, length(along) * uSag * slack * tension);
}
vec2 pointAt(vec2 a, vec2 b, float t) {
  if (distance(a, b) < 0.001) {
    float angle = t * 6.2831853;
    return a + LOOP_RADIUS * vec2(sin(angle), cos(angle) - 1.0);
  }
  vec2 c = control(a, b);
  return mix(mix(a, c, t), mix(c, b, t), t);
}
vec2 directionAt(vec2 a, vec2 b, float t) {
  if (distance(a, b) < 0.001) {
    float angle = t * 6.2831853;
    return vec2(cos(angle), -sin(angle));
  }
  vec2 c = control(a, b);
  return normalize(mix(c - a, b - c, t) + vec2(1e-6, 0.0));
}`;

const view = /* glsl */ `
uniform vec2 uCenter;
uniform vec2 uViewport; // CSS pixels
uniform float uZoom;

vec4 project(vec2 world, vec2 offsetPx) {
  vec2 px = (world - uCenter) * uZoom + offsetPx;
  return vec4(px / uViewport * vec2(2.0, -2.0), 0.0, 1.0);
}`;

const header = `#version 300 es
precision highp float;`;

// Emphasis is 0 for dimmed, 1 for normal and 2 for traced.

export const linkVertex = /* glsl */ `${header}
${view}
${curve}
uniform float uSegments;
uniform float uOpacity;
uniform float uDimmed;
uniform float uString;
uniform float uShadow;
in vec2 aSource;
in vec2 aTarget;
in vec4 aSourceColor;
in vec4 aTargetColor;
in float aWidth;
in float aEmphasis;
out vec4 vColor;
out float vAcross;
out float vHalfWidth;
out float vAlong;

void main() {
  if (aEmphasis > 1.5) tension = 0.35; // Also in renderer.ts
  float t = float(gl_VertexID / 2) / uSegments;
  float side = float(gl_VertexID % 2) * 2.0 - 1.0;
  vec2 direction = directionAt(aSource, aTarget, t);
  // Links taper towards their target, which shows direction without motion.
  float width = aWidth * mix(1.3, 0.7, t) * (aEmphasis > 1.5 ? 1.5 : 1.0);
  // String is a thing on the board, so it grows with it and doesn't taper.
  if (uString > 0.5) width = aWidth * 1.6 * clamp(uZoom, 0.3, 2.5);
  vAlong = t * distance(aSource, aTarget) * uZoom;
  vHalfWidth = width * 0.5;
  vAcross = side * (vHalfWidth + 1.0);
  gl_Position = project(
    pointAt(aSource, aTarget, t),
    vec2(-direction.y, direction.x) * vAcross
      + uShadow * vec2(2.0, 5.0) * clamp(uZoom, 0.2, 2.5)
  );
  float opacity =
    aEmphasis < 0.5 ? uDimmed : aEmphasis > 1.5 ? 0.95 : uOpacity;
  vColor = mix(aSourceColor, aTargetColor, t);
  vColor.a *= opacity;
}`;

export const linkFragment = /* glsl */ `${header}
uniform float uString;
uniform float uShadow;
in vec4 vColor;
in float vAcross;
in float vHalfWidth;
in float vAlong;
out vec4 color;

void main() {
  float cover = clamp(vHalfWidth + 0.5 - abs(vAcross), 0.0, 1.0);
  if (uShadow > 0.5) {
    color = vec4(0.0, 0.0, 0.0, 0.32 * vColor.a * cover);
    return;
  }
  vec3 rgb = vColor.rgb;
  if (uString > 0.5) {
    float across = clamp(vAcross / max(vHalfWidth, 0.5), -1.0, 1.0);
    float twist = sin((vAlong / max(vHalfWidth, 0.5) + across * 1.2) * 1.6);
    // Below a couple of pixels the twist would only shimmer.
    twist *= smoothstep(0.7, 1.6, vHalfWidth);
    rgb *= mix(0.62, 1.12, sqrt(1.0 - across * across)) + twist * 0.16;
  }
  color = vec4(min(rgb, 1.0), 1.0) * vColor.a * cover;
}`;

export const nodeVertex = /* glsl */ `${header}
${view}
uniform float uDimmed;
in vec2 aPosition;
in vec4 aColor;
in float aRadius;
in float aShape;
in float aEmphasis;
out vec4 vColor;
out vec2 vOffset;
out float vRadius;
flat out int vShape;

void main() {
  vec2 corner = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2.0 - 1.0;
  // Never smaller than a pixel or so, or distant nodes would flicker.
  vRadius = max(aRadius * uZoom, 1.2);
  vOffset = corner * vRadius * 3.0;
  vShape = int(aShape);
  vColor = aColor;
  vColor.a *= aEmphasis < 0.5 ? max(uDimmed, 0.12) : 1.0;
  gl_Position = project(aPosition, vOffset);
}`;

export const nodeFragment = /* glsl */ `${header}
uniform float uGlow;
in vec4 vColor;
in vec2 vOffset;
in float vRadius;
flat in int vShape;
out vec4 color;

float distanceToShape(vec2 p) {
  if (vShape == 1) {
    vec2 q = abs(p) - vRadius * 0.86;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  }
  if (vShape == 2) return (abs(p.x) + abs(p.y) - vRadius * 1.2) * 0.7071;
  return length(p) - vRadius;
}

/** A glossy ball seen from above, with its shadow on the board. */
vec4 pin(float opacity) {
  vec2 p = vOffset / vRadius;
  float shadow = 0.45 * smoothstep(1.5, 0.5, length(p - vec2(0.35, 0.6)));
  float ball = clamp((1.0 - length(p)) * vRadius + 0.5, 0.0, 1.0);
  float shade = mix(1.12, 0.5, smoothstep(0.1, 1.5, length(p + vec2(0.35, 0.4))));
  float shine = smoothstep(0.34, 0.1, length(p + vec2(0.36, 0.4)));
  vec3 rgb = mix(min(vColor.rgb * shade, 1.0), vec3(1.0), shine * 0.85);
  return vec4(rgb * ball, ball + shadow * (1.0 - ball)) * opacity;
}

void main() {
  if (vShape == 3) {
    color = pin(vColor.a);
    return;
  }
  float d = distanceToShape(vOffset);
  float fill = clamp(0.5 - d, 0.0, 1.0);
  // Fades to exactly nothing at the edge of the quad.
  float reach = clamp(1.0 - max(d, 0.0) / (vRadius * 1.9), 0.0, 1.0);
  float glow = uGlow * 0.55 * reach * reach * reach;
  color = vec4(vColor.rgb, 1.0) * vColor.a * max(fill, glow);
}`;

export const pulseVertex = /* glsl */ `${header}
${view}
${curve}
uniform float uTime;
uniform float uRadius;
in vec2 aSource;
in vec2 aTarget;
in float aPhase;
out vec2 vOffset;
out float vFade;

const float SPEED = 110.0; // world units per second

void main() {
  float span = max(distance(aSource, aTarget), 60.0);
  float t = fract(aPhase + uTime * SPEED / span);
  vec2 corner = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2.0 - 1.0;
  vOffset = corner * 3.0;
  // Eases in and out so pulses don't pop at the nodes.
  vFade = smoothstep(0.0, 0.08, t) * smoothstep(1.0, 0.92, t);
  gl_Position = project(pointAt(aSource, aTarget, t), vOffset * uRadius);
}`;

export const pulseFragment = /* glsl */ `${header}
uniform vec4 uColor;
in vec2 vOffset;
in float vFade;
out vec4 color;

void main() {
  float d = length(vOffset);
  float core = smoothstep(1.1, 0.8, d);
  float reach = clamp(1.0 - d / 3.0, 0.0, 1.0);
  color = vec4(uColor.rgb, 1.0) * uColor.a * vFade * max(core, 0.5 * reach * reach);
}`;

const noise = /* glsl */ `
float hash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}
float noise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(cell), hash(cell + vec2(1.0, 0.0)), f.x),
    mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0, 1.0)), f.x),
    f.y
  );
}`;

export const cardVertex = /* glsl */ `${header}
${view}
uniform float uDimmed;
in vec2 aPosition;
in vec2 aSize;
in float aAngle;
in vec4 aColor;
in float aEmphasis;
out vec2 vPoint; // World units from the middle of the card
out vec2 vHalf;
out vec4 vAccent;
out float vOpacity;

const float SHADOW = 12.0;
const float PIN_INSET = 9.0; // Also in cards.ts

void main() {
  vec2 corner = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2.0 - 1.0;
  vHalf = aSize * 0.5;
  vPoint = corner * (vHalf + SHADOW);
  vAccent = aColor;
  vOpacity = aEmphasis < 0.5 ? max(uDimmed, 0.12) : 1.0;
  vec2 hanging = vPoint + vec2(0.0, vHalf.y - PIN_INSET);
  float c = cos(aAngle);
  float s = sin(aAngle);
  gl_Position = project(aPosition + mat2(c, s, -s, c) * hanging, vec2(0.0));
}`;

export const cardFragment = /* glsl */ `${header}
${noise}
uniform vec4 uPaper;
uniform float uZoom;
in vec2 vPoint;
in vec2 vHalf;
in vec4 vAccent;
in float vOpacity;
out vec4 color;

float box(vec2 p, vec2 halfSize) {
  vec2 q = abs(p) - halfSize;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
}

void main() {
  float cover = clamp(0.5 - box(vPoint, vHalf) * uZoom, 0.0, 1.0);
  float shadow = 0.38 * smoothstep(7.0, -3.0, box(vPoint - vec2(2.0, 4.0), vHalf));
  float grain = noise(vPoint * 1.7 + vAccent.rg * 50.0) - 0.5;
  // Lit from above, and tinted along the bottom edge by the node's color.
  vec3 paper = uPaper.rgb * (1.0 + grain * 0.05 - vPoint.y / vHalf.y * 0.03);
  float edge = smoothstep(-0.5, 0.5, (vPoint.y - vHalf.y + 3.5) * uZoom);
  paper = mix(paper, vAccent.rgb, edge * 0.85);
  color = vec4(paper * cover, cover + shadow * (1.0 - cover)) * vOpacity;
}`;

export const surfaceVertex = /* glsl */ `${header}
uniform vec2 uCenter;
uniform vec2 uViewport;
uniform float uZoom;
out vec2 vWorld;
out vec2 vScreen;

void main() {
  vScreen = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2.0 - 1.0;
  vWorld = uCenter + vScreen * vec2(0.5, -0.5) * uViewport / uZoom;
  gl_Position = vec4(vScreen, 0.0, 1.0);
}`;

export const surfaceFragment = /* glsl */ `${header}
${noise}
uniform vec4 uColor;
uniform float uZoom;
in vec2 vWorld;
in vec2 vScreen;
out vec4 color;

void main() {
  // Each grain size fades out before it gets finer than the pixels. Turning
  // each one differently hides the grid that the noise is made on.
  float fine = smoothstep(0.35, 0.9, uZoom);
  float medium = smoothstep(0.08, 0.25, uZoom);
  mat2 turn = mat2(0.8, 0.6, -0.6, 0.8);
  vec2 p = turn * vWorld;
  vec2 q = turn * p + 17.0;
  vec2 r = turn * q + 41.0;
  float light = (noise(p * 0.03) - 0.5) * 0.12;
  light += (noise(q * 0.14) - 0.5) * 0.16 * medium;
  light += (noise(r * 0.45) - 0.5) * 0.18 * fine;
  // Dark flecks and pale ones, where two sizes of noise agree.
  float flecks = noise(r * 0.2) * 0.65 + noise(q * 0.5) * 0.35;
  light -= smoothstep(0.66, 0.78, flecks) * 0.22 * medium;
  light += smoothstep(0.34, 0.22, flecks) * 0.12 * medium;
  float vignette = 1.0 - 0.30 * smoothstep(0.5, 1.5, length(vScreen));
  color = vec4(uColor.rgb * (1.0 + light) * vignette, 1.0) * uColor.a;
}`;
