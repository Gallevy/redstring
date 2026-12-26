/**
 * Where a link runs, shared by links and pulses so that a pulse can never
 * leave its link. A link from a node to itself is drawn as a small loop.
 */
const curve = /* glsl */ `
uniform float uCurvature;
const float LOOP_RADIUS = 14.0;

vec2 control(vec2 a, vec2 b) {
  vec2 along = b - a;
  return (a + b) * 0.5 + vec2(along.y, -along.x) * uCurvature;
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
in vec2 aSource;
in vec2 aTarget;
in vec4 aSourceColor;
in vec4 aTargetColor;
in float aWidth;
in float aEmphasis;
out vec4 vColor;
out float vAcross;
out float vHalfWidth;

void main() {
  float t = float(gl_VertexID / 2) / uSegments;
  float side = float(gl_VertexID % 2) * 2.0 - 1.0;
  vec2 direction = directionAt(aSource, aTarget, t);
  // Links taper towards their target, which shows direction without motion.
  float width = aWidth * mix(1.3, 0.7, t) * (aEmphasis > 1.5 ? 1.5 : 1.0);
  vHalfWidth = width * 0.5;
  vAcross = side * (vHalfWidth + 1.0);
  gl_Position = project(
    pointAt(aSource, aTarget, t),
    vec2(-direction.y, direction.x) * vAcross
  );
  float opacity =
    aEmphasis < 0.5 ? uDimmed : aEmphasis > 1.5 ? 0.95 : uOpacity;
  vColor = mix(aSourceColor, aTargetColor, t);
  vColor.a *= opacity;
}`;

export const linkFragment = /* glsl */ `${header}
in vec4 vColor;
in float vAcross;
in float vHalfWidth;
out vec4 color;

void main() {
  float cover = clamp(vHalfWidth + 0.5 - abs(vAcross), 0.0, 1.0);
  color = vec4(vColor.rgb, 1.0) * vColor.a * cover;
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

void main() {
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
