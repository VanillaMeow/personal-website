#version 300 es

uniform float u_time;

flat out vec4 v_color;

// Speed and length scale with the canvas height, using 1080p as the baseline
const float MIN_SPEED = 250.0 / 1080.0;
const float MAX_SPEED = 1248.0 / 1080.0;
const float MIN_LENGTH = 15.0 / 1080.0;
const float MAX_LENGTH = 40.0 / 1080.0;

const float MIN_OPACITY = 0.1;
const float MAX_OPACITY = 0.4;

const vec3 RAIN_COLOR = vec3(0.682, 0.761, 0.878);

// PCG hash: turns an integer into 32 well-mixed random bits
uint hash(uint v) {
    uint state = v * 747796405u + 2891336453u;
    uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
    return (word >> 22u) ^ word;
}

void main() {
    // Derive each drop's random values from its instance ID so no buffer is needed
    // IDs are stable, so changing the drop count keeps existing drops in place
    uint h1 = hash(uint(gl_InstanceID));
    uint h2 = hash(h1);
    vec4 drop = vec4(h1 >> 16u, h1 & 0xFFFFu, h2 >> 16u, h2 & 0xFFFFu) / 65536.0;

    float xPosition = drop.x;
    float speed = mix(MIN_SPEED, MAX_SPEED, drop.y);
    float length = mix(MIN_LENGTH, MAX_LENGTH, drop.z);
    float startingPhase = drop.w;

    // Vertex 0 is the top endpoint; vertex 1 adds the drop's length
    float topPosition = fract(startingPhase + speed * u_time);
    float bottomOffset = float(gl_VertexID) * length;
    float yPosition = topPosition + bottomOffset;

    // Map directly to clip space and flip Y so positive motion falls downward
    vec2 clipPosition = vec2(xPosition, yPosition) * 2.0 - 1.0;
    gl_Position = vec4(clipPosition.x, -clipPosition.y, 0.0, 1.0);

    // Reuse the random length factor so longer drops are brighter
    float opacity = mix(MIN_OPACITY, MAX_OPACITY, drop.z);

    // Premultiply once per endpoint and share the color across the entire line
    v_color = vec4(RAIN_COLOR * opacity, opacity);
}
