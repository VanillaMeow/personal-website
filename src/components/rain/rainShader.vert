#version 300 es

in vec4 a_drop;
uniform float u_time;

flat out mediump vec4 v_color;

// Speed and length scale with the canvas height, using 1080p as the baseline
const float MIN_SPEED = 250.0 / 1080.0;
const float MAX_SPEED = 1248.0 / 1080.0;
const float MIN_LENGTH = 15.0 / 1080.0;
const float MAX_LENGTH = 40.0 / 1080.0;

const float MIN_OPACITY = 0.1;
const float MAX_OPACITY = 0.4;

const vec3 RAIN_COLOR = vec3(0.682, 0.761, 0.878);

void main() {
    // The instance buffer packs X position, speed factor, length factor, and phase
    float xPosition = a_drop.x;
    float speed = mix(MIN_SPEED, MAX_SPEED, a_drop.y);
    float length = mix(MIN_LENGTH, MAX_LENGTH, a_drop.z);
    float startingPhase = a_drop.w;

    // Vertex 0 is the top endpoint; vertex 1 adds the drop's length
    float topPosition = fract(startingPhase + speed * u_time);
    float bottomOffset = float(gl_VertexID) * length;
    float yPosition = topPosition + bottomOffset;

    // Map directly to clip space and flip Y so positive motion falls downward
    vec2 clipPosition = vec2(xPosition, yPosition) * 2.0 - 1.0;
    gl_Position = vec4(clipPosition.x, -clipPosition.y, 0.0, 1.0);

    // Reuse the random length factor so longer drops are brighter
    float opacity = mix(MIN_OPACITY, MAX_OPACITY, a_drop.z);

    // Premultiply once per endpoint and share the color across the entire line
    v_color = vec4(RAIN_COLOR * opacity, opacity);
}
