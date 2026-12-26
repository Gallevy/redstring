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

// Emphasis is 0 for dimmed, 1 for normal, 2 for traced and, for nodes only,
// 3 for the one that was picked.

export const gridVertex = /* glsl */ `${header}
${view}
out vec2 vOffset;

void main() {
  vec2 corner = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2.0 - 1.0;
  vOffset = corner * uViewport * 0.5;
  gl_Position = vec4(corner * vec2(1.0, -1.0), 0.0, 1.0);
}`;

export const gridFragment = /* glsl */ `${header}
uniform vec2 uCenter;
uniform float uZoom;
uniform vec4 uColor;
in vec2 vOffset;
out vec4 color;

void main() {
  // Doubles its spacing when zoomed out, so the dots never crowd.
  float gap = 28.0 * uZoom;
  gap *= exp2(max(0.0, ceil(log2(20.0 / gap))));
  vec2 cell = (fract((vOffset + uCenter * uZoom) / gap + 0.5) - 0.5) * gap;
  float dots = 1.0 - smoothstep(0.6, 1.3, length(cell));
  color = vec4(uColor.rgb, 1.0) * uColor.a * dots;
}`;

export const linkVertex = /* glsl */ `${header}
${view}
uniform float uCurvature;
uniform float uSegments;
uniform float uOpacity;
uniform float uDimmed;
in vec2 aSource;
in vec2 aTarget;
in vec4 aColor;
in vec4 aFlowColor;
in float aWidth;
in float aPhase;
in float aEmphasis;
out float vAcross;
out float vAlong;
flat out vec4 vColor;
flat out vec4 vFlowColor;
flat out float vLength;
flat out float vHalfWidth;
flat out float vScale;
flat out float vPhase;
flat out float vTraced;
flat out float vOpacity;

const float LOOP_RADIUS = 20.0;

void main() {
  float t = float(gl_VertexID / 2) / uSegments;
  float side = float(gl_VertexID % 2) * 2.0 - 1.0;
  vec2 along = aTarget - aSource;
  vec2 point;
  vec2 direction;
  float worldLength;
  if (length(along) < 0.001) {
    // From a node to itself: a small loop.
    float angle = t * 6.2831853;
    point = aSource + LOOP_RADIUS * vec2(sin(angle), cos(angle) - 1.0);
    direction = vec2(cos(angle), -sin(angle));
    worldLength = LOOP_RADIUS * 6.2831853;
  } else {
    // Links bow to their left, so two nodes that link to each other get two
    // separate links.
    vec2 control =
      (aSource + aTarget) * 0.5 + vec2(along.y, -along.x) * uCurvature;
    point = mix(mix(aSource, control, t), mix(control, aTarget, t), t);
    direction = normalize(
      mix(control - aSource, aTarget - control, t) + vec2(1e-6, 0.0)
    );
    worldLength = (length(along) + distance(aSource, control) +
      distance(control, aTarget)) * 0.5;
  }

  vTraced = step(1.5, aEmphasis);
  vScale = clamp(uZoom * 1.2, 0.35, 1.6);
  vHalfWidth = aWidth * 0.45 * vScale * (1.0 + 0.7 * vTraced);
  vLength = worldLength * uZoom;
  vAlong = t * vLength;
  vAcross = side * (vHalfWidth + 1.0 + 5.0 * vScale);
  vColor = aColor;
  vFlowColor = aFlowColor;
  vPhase = aPhase;
  vOpacity = aEmphasis < 0.5 ? uDimmed : mix(uOpacity, 1.0, vTraced);
  gl_Position = project(point, vec2(-direction.y, direction.x) * vAcross);
}`;

export const linkFragment = /* glsl */ `${header}
uniform float uTime;
uniform float uGlow;
uniform vec4 uBackground;
in float vAcross;
in float vAlong;
flat in vec4 vColor;
flat in vec4 vFlowColor;
flat in float vLength;
flat in float vHalfWidth;
flat in float vScale;
flat in float vPhase;
flat in float vTraced;
flat in float vOpacity;
out vec4 color;

float cover(float halfWidth) {
  return clamp(halfWidth + 0.5 - abs(vAcross), 0.0, 1.0);
}

void main() {
  float line = cover(vHalfWidth) * mix(0.7, 0.8, vTraced) * vColor.a;

  // Lights run from source to target, each with a tail behind it. There is a
  // whole number of them, so that even the shortest link has one.
  float speed = mix(54.0, 92.0, vTraced) * vScale;
  float wanted = mix(118.0, 84.0, vTraced) * vScale;
  // Adding the distance from the middle makes the front pointed.
  float gap = max(1.0, vLength / max(1.0, floor(vLength / wanted + 0.5)));
  float behind = (1.0 - fract((vAlong + abs(vAcross) - uTime * speed) / gap + vPhase)) * gap;
  float tail = exp(-behind / (15.0 * vScale));
  float head = exp(-behind / (3.4 * vScale));
  float halo = exp(-vAcross * vAcross / (6.5 * vScale * vScale));
  vec3 light =
    vFlowColor.rgb * halo * tail * (0.4 + uGlow) +
    mix(vFlowColor.rgb, vec3(1.0), 0.62) * cover(vHalfWidth + 0.4 * vScale) * head;

  // The light covers a little of what is behind it, or it would vanish on a
  // light background.
  float lit = max(halo * tail * 0.6, cover(vHalfWidth + 0.4 * vScale) * tail) * vFlowColor.a;
  // On a light background, glowing would only wash the color out.
  bool onLight = dot(uBackground.rgb, vec3(0.33)) > 0.5;
  if (onLight) light = vFlowColor.rgb * lit;
  color = vec4(vColor.rgb * line * (1.0 - lit) + light * vFlowColor.a, line + lit * (1.0 - line));
  color *= vOpacity;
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
flat out float vRadius;
flat out float vPhase;
flat out float vTraced;
flat out int vShape;

void main() {
  vec2 corner = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2.0 - 1.0;
  // Never smaller than a pixel or so, or distant nodes would flicker.
  vRadius = max(aRadius * uZoom, 1.4) * (aEmphasis > 2.5 ? 1.2 : 1.0);
  vOffset = corner * vRadius * 3.0;
  vShape = int(aShape);
  vTraced = step(1.5, aEmphasis);
  vPhase = fract(dot(aPosition, vec2(0.0731, 0.0417)));
  vColor = aColor;
  vColor.a *= aEmphasis < 0.5 ? uDimmed * 1.4 : 1.0;
  gl_Position = project(aPosition, vOffset);
}`;

export const nodeFragment = /* glsl */ `${header}
uniform float uGlow;
uniform float uTime;
uniform vec4 uBackground;
in vec4 vColor;
in vec2 vOffset;
flat in float vRadius;
flat in float vPhase;
flat in float vTraced;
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
float cover(float d) {
  return clamp(0.5 - d, 0.0, 1.0);
}

const float CORE = 0.4;

void main() {
  float d = distanceToShape(vOffset);
  float core = distanceToShape(vOffset / CORE) * CORE;
  vec3 base = vColor.rgb;

  // From the outside in: a bright rim, a dark body and a lit core.
  vec3 body = mix(uBackground.rgb, base, 0.12);
  float rim = cover(abs(d + vRadius * 0.08) - vRadius * 0.08);
  vec3 pin = mix(body, base, rim * mix(0.85, 1.0, vTraced));
  float middle = clamp(-core / (vRadius * CORE), 0.0, 1.0);
  vec3 lit = mix(base, vec3(1.0), middle * mix(0.55, 0.8, vTraced));
  pin = mix(pin, lit, cover(core));
  // Too small for detail, a pin is a plain dot.
  pin = mix(base, pin, smoothstep(2.0, 4.0, vRadius));

  float fill = cover(d);
  float beat = 0.5 + 0.5 * sin(uTime * 2.4 + vPhase * 6.2831853);
  // Fades to exactly nothing at the edge of the quad.
  float reach = clamp(1.0 - max(d, 0.0) / (vRadius * 1.9), 0.0, 1.0);
  float glow = uGlow * mix(0.36 + 0.14 * beat, 0.8, vTraced) * reach * reach * reach;
  color = vec4(mix(base * glow, pin, fill), mix(glow, 1.0, fill)) * vColor.a;
}`;

export const markerVertex = /* glsl */ `${header}
${view}
uniform vec2 uPosition;
uniform float uRadius;
out vec2 vOffset;

void main() {
  vec2 corner = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2.0 - 1.0;
  vOffset = corner * (uRadius * 5.0 + 2.0);
  gl_Position = project(uPosition, vOffset);
}`;

export const markerFragment = /* glsl */ `${header}
uniform vec4 uColor;
uniform float uRadius; // CSS pixels
uniform float uAge; // Seconds since the click
uniform float uTime;
uniform float uRipple; // 1 for where a click landed, 0 for the picked node
in vec2 vOffset;
out vec4 color;

float ring(float radius, float halfWidth) {
  return clamp(halfWidth + 0.5 - abs(length(vOffset) - radius), 0.0, 1.0);
}

void main() {
  float shown;
  if (uRipple > 0.5) {
    float left = 1.0 - clamp(uAge / 0.6, 0.0, 1.0);
    shown = ring(mix(uRadius * 4.4, 3.0, left * left * left), 1.2) * left * 0.8;
  } else {
    // Closes in on the node, then keeps turning around it.
    float radius = uRadius * 1.75 * (1.0 + 0.9 * exp(-uAge * 9.0));
    float angle = atan(vOffset.y, vOffset.x) / 6.2831853;
    float wave = fract(uTime * 0.6);
    shown = max(
      ring(radius, 1.2) * step(0.32, fract(angle * 3.0 + uTime * 0.12)),
      ring(radius * (1.0 + wave * 1.3), 0.8) * (1.0 - wave) * 0.8
    );
  }
  color = vec4(uColor.rgb, 1.0) * uColor.a * shown;
}`;
