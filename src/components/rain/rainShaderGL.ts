import { createProgramFromSources } from 'twgl.js';
import fragSrc from './rainShader.frag?raw';
import vertSrc from './rainShader.vert?raw';

const INITIAL_CAPACITY = 2501;
const COMPONENTS_PER_DROP = 4;
const U16_RANGE = 65536;

function createDropData(
    capacity: number,
    previousData?: Uint16Array,
): Uint16Array<ArrayBuffer> {
    const data = new Uint16Array(capacity * COMPONENTS_PER_DROP);

    // Preserve existing drops so increasing the count does not reshuffle the rain
    if (previousData) {
        data.set(previousData);
    }

    // Pack X position, speed factor, length factor, and starting phase into 8 bytes
    for (let i = previousData?.length ?? 0; i < data.length; i++) {
        data[i] = Math.floor(Math.random() * U16_RANGE);
    }

    return data;
}

export class RainShaderGLRenderer {
    // GPU resources shared by every frame
    private readonly gl: WebGL2RenderingContext;
    private readonly program: WebGLProgram;
    private readonly dropBuffer: WebGLBuffer;
    private readonly timeUniform: WebGLUniformLocation | null;
    private dropData = createDropData(INITIAL_CAPACITY);

    // Rain settings
    private dropCount = 0;
    private paused = false;

    // The animation clock only advances while rain is animating
    private accumulatedTime = 0;
    private lastTimestamp = 0;
    private animationFrameId: number | null = null;
    private stopped = false;

    public constructor(private readonly canvas: OffscreenCanvas) {
        const gl = canvas.getContext('webgl2', {
            alpha: true,
            premultipliedAlpha: true,
            depth: false,
            stencil: false,
            antialias: false,
        });

        if (!gl) {
            throw new Error('WebGL2 is unavailable on the offscreen canvas');
        }

        this.gl = gl;
        this.program = createProgramFromSources(gl, [vertSrc, fragSrc]);

        if (!this.program) {
            throw new Error('Failed to compile the WebGL rain shaders');
        }

        // Attached shaders can be released once the linked program owns their code
        for (const shader of gl.getAttachedShaders(this.program) ?? []) {
            gl.deleteShader(shader);
        }

        const dropBuffer = gl.createBuffer();

        if (!dropBuffer) {
            gl.deleteProgram(this.program);
            throw new Error('Failed to create the rain instance buffer');
        }

        this.dropBuffer = dropBuffer;
        gl.useProgram(this.program);
        this.timeUniform = gl.getUniformLocation(this.program, 'u_time');

        // Upload once and let WebGL normalize the integers to values between 0 and 1
        gl.bindBuffer(gl.ARRAY_BUFFER, this.dropBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, this.dropData, gl.STATIC_DRAW);

        const dropLocation = gl.getAttribLocation(this.program, 'a_drop');
        gl.enableVertexAttribArray(dropLocation);
        gl.vertexAttribPointer(
            dropLocation,
            COMPONENTS_PER_DROP,
            gl.UNSIGNED_SHORT,
            true,
            0,
            0,
        );
        gl.vertexAttribDivisor(dropLocation, 1);

        // The vertex shader premultiplies RGB to match transparent canvas compositing
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.clearColor(0, 0, 0, 0);
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    }

    private ensureCapacity(required: number): void {
        let capacity = this.dropData.length / COMPONENTS_PER_DROP;

        if (required <= capacity) {
            return;
        }

        // Grow in batches to avoid reallocating the buffer for every slider update
        while (capacity < required) {
            capacity *= 2;
        }

        this.dropData = createDropData(capacity, this.dropData);
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.dropBuffer);
        this.gl.bufferData(
            this.gl.ARRAY_BUFFER,
            this.dropData,
            this.gl.STATIC_DRAW,
        );
    }

    private render(): void {
        this.gl.clear(this.gl.COLOR_BUFFER_BIT);

        if (this.dropCount > 0) {
            // Cache the uniform location so the frame loop only updates elapsed time
            this.gl.uniform1f(this.timeUniform, this.accumulatedTime);
            this.gl.drawArraysInstanced(this.gl.LINES, 0, 2, this.dropCount);
        }
    }

    private readonly drawFrame = (now: DOMHighResTimeStamp): void => {
        this.accumulatedTime += (now - this.lastTimestamp) / 1000;
        this.lastTimestamp = now;

        this.render();
        this.animationFrameId = requestAnimationFrame(this.drawFrame);
    };

    public start(): void {
        if (
            this.stopped ||
            this.paused ||
            this.dropCount === 0 ||
            this.animationFrameId !== null
        ) {
            return;
        }

        this.lastTimestamp = performance.now();
        this.render();
        this.animationFrameId = requestAnimationFrame(this.drawFrame);
    }

    private cancelAnimation(): void {
        if (this.animationFrameId !== null) {
            cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
        }
    }

    public stop(): void {
        if (this.stopped) {
            return;
        }

        this.stopped = true;
        this.cancelAnimation();

        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, null);
        this.gl.useProgram(null);
        this.gl.deleteBuffer(this.dropBuffer);
        this.gl.deleteProgram(this.program);
    }

    public resize(width: number, height: number, dpr: number): void {
        const pixelWidth = Math.max(1, Math.round(width * dpr));
        const pixelHeight = Math.max(1, Math.round(height * dpr));

        if (
            this.canvas.width === pixelWidth &&
            this.canvas.height === pixelHeight
        ) {
            return;
        }

        // Reassigning a canvas dimension discards its drawing buffer
        if (this.canvas.width !== pixelWidth) {
            this.canvas.width = pixelWidth;
        }

        if (this.canvas.height !== pixelHeight) {
            this.canvas.height = pixelHeight;
        }

        this.gl.viewport(
            0,
            0,
            this.gl.drawingBufferWidth,
            this.gl.drawingBufferHeight,
        );
    }

    public setDrops(count: number): void {
        const nextCount = Math.max(0, Math.floor(count));

        if (nextCount === this.dropCount) {
            return;
        }

        this.dropCount = nextCount;
        this.ensureCapacity(this.dropCount);

        if (this.dropCount === 0) {
            // Clear the last frame, then leave the GPU idle until rain is enabled again
            this.cancelAnimation();
            this.render();
        } else {
            this.start();
        }
    }

    public setVisibility(hidden: boolean): void {
        this.paused = hidden;

        if (hidden) {
            this.cancelAnimation();
        } else {
            this.start();
        }
    }
}
