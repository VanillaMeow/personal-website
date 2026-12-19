#version 300 es

precision mediump float;

flat in mediump vec4 v_color;
out vec4 fragColor;

void main() {
    fragColor = v_color;
}
