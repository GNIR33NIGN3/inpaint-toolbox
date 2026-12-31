/* Inpaint Toolbox */

(function () {
    'use strict';

    const SKETCH_SELECTOR = '#img2maskimg';
    const MASK_BRUSH_SELECTOR = 'button[aria-label="Use brush"], button[aria-label="Mask Brush"]';
    const MASK_BRUSH_TITLE = 'Mask Brush';

    const MAX_BRUSH = 450;

    const BRUSH_STEP = 0.5;

    function maskBrushButton(container) {
        return container.querySelector(MASK_BRUSH_SELECTOR);
    }

    const svg = (path) =>
        '<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true" focusable="false">' +
        '<path fill="currentColor" d="' + path + '"/>' +
        '</svg>';

    const ERASER_SVG = svg('M15.14 3c-.51 0-1.02.2-1.41.59L2.59 14.73c-.78.78-.78 2.05 0 2.83L5.03 20c.39.39.9.59 1.41.59s1.02-.2 1.41-.59l11.14-11.14c.78-.78.78-2.05 0-2.83l-2.44-2.44c-.39-.39-.9-.59-1.41-.59zM5.03 18.59 2.59 16.15l5.66-5.66 2.44 2.44-5.66 5.66zM15.73 4.59l2.44 2.44-2.83 2.83-2.44-2.44 2.83-2.83z');
    const PAINT_SVG = svg('M7 14c-1.66 0-3 1.34-3 3 0 1.31-1.16 2-2 2 .92 1.22 2.49 2 4 2 2.21 0 4-1.79 4-4 0-1.66-1.34-3-3-3zm13.71-9.37l-1.34-1.34a.996.996 0 0 0-1.41 0L9 12.25 11.75 15l8.96-8.96a.996.996 0 0 0 0-1.41z');
    const OPACITY_SVG = svg('M17.66 8L12 2.35 6.34 8C4.78 9.56 4 11.64 4 13.64s.78 4.11 2.34 5.67 3.61 2.35 5.66 2.35 4.1-.79 5.66-2.35 2.34-3.62 2.34-5.67S19.22 9.56 17.66 8zM6 14c.01-2 .62-3.27 1.76-4.4L12 5.27l4.24 4.38C17.38 10.77 17.99 12 18 14H6z');
    const PICKER_SVG = svg('M20.71 5.63l-2.34-2.34a.996.996 0 0 0-1.41 0l-3.12 3.12-1.93-1.91-1.41 1.41 1.42 1.42L3 16.25V21h4.75l8.92-8.92 1.42 1.42 1.41-1.41-1.92-1.92 3.12-3.12c.4-.4.4-1.03.01-1.42zM6.92 19L5 17.08l8.06-8.06 1.92 1.92L6.92 19z');
    const BAKE_SVG = svg('M17 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V7l-4-4zm-5 16c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3zm3-10H5V5h10v4z');
    const CROP_SVG = svg('M17 15h2V7c0-1.1-.9-2-2-2H9v2h8v8zM7 17V1H5v4H1v2h4v10c0 1.1.9 2 2 2h10v4h2v-4h4v-2H7z');
    const CHECK_SVG = svg('M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z');
    const CLOSE_SVG = svg('M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z');

    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    const states = new WeakMap();

    function getState(container) {
        let state = states.get(container);
        if (!state) {
            state = {
                tool: 'mask',
                pointerDown: false,
                strokeKinds: new Map(),
                frozenMask: null,
                hasPendingPaint: false,
                baking: false,
                bypassGenerateHook: false,
                eyedropper: false,
                altHeld: false,
                pointerOverCanvas: false,
                altPicking: false,
                sliderOpen: {erase: false, paint: false, opacity: false},
                paintColor: '#ffffff',
                paintOpacity: 100,
                eraserRadius: null,
                paintRadius: null,
                maskRadius: null,
                autoOpenedBrushSlider: false,
                lastImgEl: null,
                windowHooked: false,
                cropping: false,
                crop: null,
                ringCanvas: null,
                ringPoint: null,
                ringRaf: 0,
                lastWheelAt: 0,
                wheelStreak: 0,
                lastKeyAt: 0,
                keyStreak: 0,
            };
            states.set(container, state);
        }
        return state;
    }

    function resetPaintHistory(state) {
        state.strokeKinds.clear();
        state.frozenMask = null;
        state.hasPendingPaint = false;
    }

    function hardResetState(state) {
        resetPaintHistory(state);
        state.tool = 'mask';
        state.sliderOpen = {erase: false, paint: false, opacity: false};
        state.autoOpenedBrushSlider = false;
        state.maskRadius = null;
        state.eyedropper = false;
        state.altPicking = false;
    }

    function strokeOps(ctx, ops, lineWidth, color, opacity) {
        ctx.save();
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.globalAlpha = opacity;
        ctx.beginPath();
        for (const op of ops) {
            if (op[0] === 'Q') {
                ctx.quadraticCurveTo(op[1], op[2], op[3], op[4]);
            } else {
                ctx.lineTo(op[1], op[2]);
            }
        }
        ctx.stroke();
        ctx.restore();
    }

    function copyCanvas(src, dst) {
        const ctx = dst.getContext('2d');
        if (!ctx) {
            return;
        }
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, dst.width, dst.height);
        ctx.drawImage(src, 0, 0);
        ctx.restore();
    }

    function drawPaintPath(container, ops, lineWidth, color, opacity) {
        for (const key of ['temp', 'drawing']) {
            const canvas = container.querySelector('canvas[key="' + key + '"]');
            const ctx = canvas ? canvas.getContext('2d') : null;
            if (ctx) {
                strokeOps(ctx, ops, lineWidth, color, opacity);
            }
        }
    }

    function snapshotTemp(container, state) {
        const tempCanvas = container.querySelector('canvas[key="temp"]');
        if (!tempCanvas || tempCanvas.width <= 0 || tempCanvas.height <= 0) {
            state.paintSnapshot = null;
            return;
        }
        let snap = state.paintSnapshot;
        if (!snap) {
            snap = document.createElement('canvas');
            state.paintSnapshot = snap;
        }
        if (snap.width !== tempCanvas.width) {
            snap.width = tempCanvas.width;
        }
        if (snap.height !== tempCanvas.height) {
            snap.height = tempCanvas.height;
        }
        copyCanvas(tempCanvas, snap);
    }

    function drawPaintLive(container, state, ops, lineWidth, color, opacity) {
        const tempCanvas = container.querySelector('canvas[key="temp"]');
        const tempCtx = tempCanvas ? tempCanvas.getContext('2d') : null;
        const snap = state.paintSnapshot;
        if (!tempCtx || !snap) {
            drawPaintPath(container, ops, lineWidth, color, opacity);
            return;
        }
        tempCtx.save();
        tempCtx.setTransform(1, 0, 0, 1, 0, 0);
        tempCtx.clearRect(0, 0, tempCanvas.width, tempCanvas.height);
        tempCtx.drawImage(snap, 0, 0);
        tempCtx.restore();
        strokeOps(tempCtx, ops, lineWidth, color, opacity);
        const drawingCanvas = container.querySelector('canvas[key="drawing"]');
        if (drawingCanvas) {
            copyCanvas(tempCanvas, drawingCanvas);
        }
    }

    function patchMaskCanvas(container, state) {
        const maskCanvas = container.querySelector('canvas[key="mask"]');
        if (!maskCanvas) {
            return;
        }
        const maskCtx = maskCanvas.getContext('2d');
        if (!maskCtx || maskCtx.__paintAllPatched) {
            return;
        }
        maskCtx.__paintAllPatched = true;

        const origBeginPath = maskCtx.beginPath.bind(maskCtx);
        const origQuadraticCurveTo = maskCtx.quadraticCurveTo.bind(maskCtx);
        const origLineTo = maskCtx.lineTo.bind(maskCtx);
        const origStroke = maskCtx.stroke.bind(maskCtx);
        const origClearRect = maskCtx.clearRect.bind(maskCtx);

        const round = (value) => Math.round(value * 1000) / 1000;
        let ops = [];

        const signature = () => {
            let result = String(round(maskCtx.lineWidth));
            for (const op of ops) {
                result += '|' + op[0];
                for (let i = 1; i < op.length; i++) {
                    result += ',' + round(op[i]);
                }
            }
            return result;
        };

        maskCtx.beginPath = function () {
            ops = [];
            return origBeginPath();
        };
        maskCtx.quadraticCurveTo = function (cpx, cpy, x, y) {
            ops.push(['Q', cpx, cpy, x, y]);
            return origQuadraticCurveTo(cpx, cpy, x, y);
        };
        maskCtx.lineTo = function (x, y) {
            ops.push(['L', x, y]);
            return origLineTo(x, y);
        };
        maskCtx.clearRect = function (x, y, w, h) {
            const result = origClearRect(x, y, w, h);
            if (state.frozenMask && state.frozenMask.complete && state.frozenMask.naturalWidth > 0) {
                try {
                    maskCtx.drawImage(state.frozenMask, 0, 0, maskCanvas.width, maskCanvas.height);
                } catch (error) {
                    console.error('Mask restore failed:', error);
                }
            }
            return result;
        };
        maskCtx.stroke = function (...args) {

            const sig = signature();
            let kind = state.strokeKinds.get(sig);

            if (state.pointerDown && state.tool === 'erase') {
                kind = {type: 'erase', width: activeRadius(state, maskCtx.lineWidth)};
                state.strokeKinds.set(sig, kind);
            } else if (state.pointerDown && state.tool === 'paint') {
                kind = {
                    type: 'paint',
                    color: state.paintColor,
                    opacity: state.paintOpacity / 100,
                    width: activeRadius(state, maskCtx.lineWidth),
                };
                state.strokeKinds.set(sig, kind);
                state.hasPendingPaint = true;
            } else if (state.pointerDown && state.tool === 'mask') {
                kind = {type: 'mask', width: activeRadius(state, maskCtx.lineWidth)};
                state.strokeKinds.set(sig, kind);
            }

            const width = kind && typeof kind.width === 'number' ? kind.width : null;

            if (kind && kind.type === 'paint') {
                const opacity = typeof kind.opacity === 'number' ? kind.opacity : 1;
                const paintWidth = width != null ? width : maskCtx.lineWidth;
                if (state.pointerDown) {
                    drawPaintLive(container, state, ops, paintWidth, kind.color, opacity);
                } else {

                    drawPaintPath(container, ops, paintWidth, kind.color, opacity);
                }
                return undefined;
            }
            if (kind && kind.type === 'erase') {
                const savedWidth = maskCtx.lineWidth;
                if (width != null) {
                    maskCtx.lineWidth = width;
                }
                maskCtx.globalCompositeOperation = 'destination-out';
                const result = origStroke(...args);
                maskCtx.globalCompositeOperation = 'source-over';
                maskCtx.lineWidth = savedWidth;
                return result;
            }
            if (kind && kind.type === 'mask' && width != null) {
                const savedWidth = maskCtx.lineWidth;
                maskCtx.lineWidth = width;
                const result = origStroke(...args);
                maskCtx.lineWidth = savedWidth;
                return result;
            }
            return origStroke(...args);
        };
    }

    function activeRadius(state, fallback) {
        if (state.tool === 'erase' && state.eraserRadius != null) {
            return state.eraserRadius;
        }
        if (state.tool === 'paint' && state.paintRadius != null) {
            return state.paintRadius;
        }
        if (state.tool === 'mask' && state.maskRadius != null) {
            return state.maskRadius;
        }
        return fallback;
    }

    function brightnessUnderBrush(container, x, y, width, height) {
        try {
            const tempCanvas = container.querySelector('canvas[key="temp"]');
            if (!tempCanvas || !tempCanvas.width || !tempCanvas.height || width <= 0 || height <= 0) {
                return null;
            }
            const px = Math.max(0, Math.min(tempCanvas.width - 1, Math.floor((x / width) * tempCanvas.width)));
            const py = Math.max(0, Math.min(tempCanvas.height - 1, Math.floor((y / height) * tempCanvas.height)));
            const sx = Math.max(0, px - 2);
            const sy = Math.max(0, py - 2);
            const sw = Math.min(tempCanvas.width - sx, 5);
            const sh = Math.min(tempCanvas.height - sy, 5);
            const data = tempCanvas.getContext('2d').getImageData(sx, sy, sw, sh).data;
            let sum = 0;
            let count = 0;
            for (let i = 0; i < data.length; i += 4) {
                if (data[i + 3] < 16) {
                    continue;
                }
                sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
                count += 1;
            }
            return count > 0 ? sum / count / 255 : null;
        } catch (error) {
            return null;
        }
    }

    function strokeRingDevice(ctx, xDevice, yDevice, radiusDevice, brightness) {
        const lightBackground = brightness != null && brightness > 0.55;
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.strokeStyle = lightBackground ? 'rgba(0, 0, 0, 0.95)' : 'rgba(255, 255, 255, 0.95)';
        ctx.lineWidth = 1;
        ctx.shadowColor = lightBackground ? 'rgba(255, 255, 255, 0.6)' : 'rgba(0, 0, 0, 0.5)';
        ctx.shadowBlur = 5;
        ctx.beginPath();
        ctx.arc(Math.round(xDevice) + 0.5, Math.round(yDevice) + 0.5, Math.max(0.5, radiusDevice), 0, Math.PI * 2);
        ctx.stroke();
        ctx.stroke();
        ctx.restore();
    }

    function ensureRingOverlay(state) {
        let canvas = state.ringCanvas;
        if (!canvas) {
            canvas = document.createElement('canvas');
            canvas.className = 'paint-all-ring-overlay';
            canvas.style.position = 'fixed';
            canvas.style.left = '0';
            canvas.style.top = '0';
            canvas.style.pointerEvents = 'none';
            canvas.style.zIndex = '2147483000';
            canvas.style.display = 'none';
            document.body.appendChild(canvas);
            state.ringCanvas = canvas;
        }
        return canvas;
    }

    function distanceToRect(x, y, rect) {
        const dx = Math.max(rect.left - x, 0, x - rect.right);
        const dy = Math.max(rect.top - y, 0, y - rect.bottom);
        return Math.hypot(dx, dy);
    }

    function brushRadiusScreen(container, state, rect) {
        const maskCanvas = container.querySelector('canvas[key="mask"]');
        if (!maskCanvas || maskCanvas.width <= 0 || rect.width <= 0) {
            return 0;
        }

        let fallback = 0;
        const iface = container.querySelector('canvas[key="interface"]');
        if (iface && iface.__paintAllArc && iface.__paintAllArc.r > 0) {
            fallback = iface.__paintAllArc.r * 2;
        }
        if (!(fallback > 0)) {
            const nativeInput = container.querySelector('input[aria-label="Brush radius"]');
            fallback = nativeInput && Number(nativeInput.value) > 0
                ? Number(nativeInput.value)
                : maskCanvas.width / 20;
        }
        return activeRadius(state, fallback) / 2 * (rect.width / maskCanvas.width);
    }

    function renderRingOverlay(container, state) {
        const canvas = ensureRingOverlay(state);
        const hide = () => {
            if (canvas.style.display !== 'none') {
                canvas.style.display = 'none';
            }
            container.classList.remove('paint-all-ring-outside');
        };
        if (state.cropping || state.eyedropper || state.altPicking || container.offsetParent === null) {
            hide();
            return;
        }
        const iface = container.querySelector('canvas[key="interface"]');
        const maskCanvas = container.querySelector('canvas[key="mask"]');
        if (!iface || !maskCanvas || maskCanvas.width <= 0) {
            hide();
            return;
        }
        const rect = iface.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) {
            hide();
            return;
        }

        const point = state.ringPoint;
        const outside = !!point && (point.x < rect.left || point.x > rect.right
            || point.y < rect.top || point.y > rect.bottom);
        let cx = 0;
        let cy = 0;
        const radius = brushRadiusScreen(container, state, rect);
        if (outside) {

            if (distanceToRect(point.x, point.y, rect) > radius) {
                hide();
                return;
            }
            cx = point.x;
            cy = point.y;
        } else {

            const arc = iface.__paintAllArc;
            if (arc) {
                cx = rect.left + (arc.x / maskCanvas.width) * rect.width;
                cy = rect.top + (arc.y / maskCanvas.height) * rect.height;
            } else if (point) {
                cx = point.x;
                cy = point.y;
            } else {
                hide();
                return;
            }
        }
        container.classList.toggle('paint-all-ring-outside', outside);

        const dpr = window.devicePixelRatio || 1;
        const w = Math.max(1, Math.round(window.innerWidth * dpr));
        const h = Math.max(1, Math.round(window.innerHeight * dpr));
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
            canvas.style.width = window.innerWidth + 'px';
            canvas.style.height = window.innerHeight + 'px';
        }
        if (canvas.style.display !== 'block') {
            canvas.style.display = 'block';
        }
        const ctx = canvas.getContext('2d');
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, w, h);
        ctx.restore();
        const brightness = brightnessUnderBrush(
            container,
            ((cx - rect.left) / rect.width) * maskCanvas.width,
            ((cy - rect.top) / rect.height) * maskCanvas.height,
            maskCanvas.width,
            maskCanvas.height,
        );
        strokeRingDevice(ctx, cx * dpr, cy * dpr, radius * dpr, brightness);
    }

    function scheduleRingOverlay(container, state) {
        if (state.ringRaf) {
            return;
        }
        state.ringRaf = requestAnimationFrame(() => {
            state.ringRaf = 0;
            renderRingOverlay(container, state);
        });
    }

    function patchInterfaceCanvas(container, canvas) {
        const ctx = canvas.getContext('2d');
        if (!ctx || ctx.__paintAllRing) {
            return;
        }
        ctx.__paintAllRing = true;
        const origArc = ctx.arc.bind(ctx);
        const origClearRect = ctx.clearRect.bind(ctx);
        let firstFill = true;
        let pendingArc = null;
        ctx.clearRect = function (...args) {
            firstFill = true;
            return origClearRect(...args);
        };
        ctx.arc = function (x, y, r, ...rest) {
            pendingArc = {x: x, y: y, r: r};
            return origArc(x, y, r, ...rest);
        };
        ctx.fill = function () {
            const isBrush = firstFill;
            firstFill = false;
            if (!isBrush || !pendingArc) {
                return undefined;
            }
            canvas.__paintAllArc = pendingArc;
            scheduleRingOverlay(container, getState(container));
            return undefined;
        };
    }

    function trackPointer(container, state) {
        const interfaceCanvas = container.querySelector('canvas[key="interface"]');
        if (!interfaceCanvas || interfaceCanvas.__paintAllTracked) {
            return;
        }
        interfaceCanvas.__paintAllTracked = true;
        patchInterfaceCanvas(container, interfaceCanvas);

        const down = () => {
            state.pointerDown = true;
            if (state.tool === 'paint' && !state.cropping && !state.eyedropper) {
                snapshotTemp(container, state);
            }
        };
        const up = () => {
            setTimeout(() => {
                state.pointerDown = false;
            }, 0);
        };
        const pick = (event) => {

            if (!state.eyedropper && !state.altPicking) {
                return;
            }
            event.preventDefault();
            event.stopImmediatePropagation();

            let clientX = event.clientX;
            let clientY = event.clientY;
            if (event.changedTouches && event.changedTouches.length > 0) {
                clientX = event.changedTouches[0].clientX;
                clientY = event.changedTouches[0].clientY;
            }
            const rect = interfaceCanvas.getBoundingClientRect();
            const tempCanvas = container.querySelector('canvas[key="temp"]');
            if (rect.width <= 0 || rect.height <= 0 || !tempCanvas) {
                return;
            }
            const sx = Math.min(tempCanvas.width - 1, Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * tempCanvas.width)));
            const sy = Math.min(tempCanvas.height - 1, Math.max(0, Math.floor(((clientY - rect.top) / rect.height) * tempCanvas.height)));
            try {
                const data = tempCanvas.getContext('2d').getImageData(sx, sy, 1, 1).data;
                const hex = '#' + [data[0], data[1], data[2]]
                    .map((value) => value.toString(16).padStart(2, '0'))
                    .join('');
                applyPaintColor(container, state, hex);
            } catch (error) {
                console.error('Eyedropper failed:', error);
            }

            if (state.eyedropper) {
                cancelEyedropper(container, state);
            }
        };

        interfaceCanvas.addEventListener('mousedown', down, true);
        interfaceCanvas.addEventListener('touchstart', down, true);
        interfaceCanvas.addEventListener('mousedown', pick, true);
        interfaceCanvas.addEventListener('touchstart', pick, true);
        interfaceCanvas.addEventListener('mousedown', (event) => startCropSelection(container, state, event), true);
        interfaceCanvas.addEventListener('touchstart', (event) => startCropSelection(container, state, event), true);
        interfaceCanvas.addEventListener('mouseup', up);
        interfaceCanvas.addEventListener('mouseout', up);
        interfaceCanvas.addEventListener('blur', up);
        interfaceCanvas.addEventListener('touchend', up);
        interfaceCanvas.addEventListener('touchcancel', up);
        interfaceCanvas.addEventListener('mouseenter', () => {
            state.pointerOverCanvas = true;
            updateAltPick(container, state);
        });
        interfaceCanvas.addEventListener('mouseleave', () => {
            state.pointerOverCanvas = false;
            updateAltPick(container, state);
        });

        if (!state.windowHooked) {
            state.windowHooked = true;
            window.addEventListener('mouseup', up);
            window.addEventListener('touchend', up);
            window.addEventListener('mousemove', (event) => moveCropSelection(container, state, event));
            window.addEventListener('touchmove', (event) => moveCropSelection(container, state, event), {passive: true});
            window.addEventListener('mouseup', (event) => endCropSelection(container, state, event));
            window.addEventListener('touchend', (event) => endCropSelection(container, state, event));

            const currentInterface = () => container.querySelector('canvas[key="interface"]');
            const forwardToCanvas = (type, event) => {
                const canvas = currentInterface();
                if (!canvas) {
                    return;
                }
                const copy = new MouseEvent(type, {
                    bubbles: true,
                    cancelable: true,
                    view: window,
                    button: event.button,
                    buttons: event.buttons,
                    clientX: event.clientX,
                    clientY: event.clientY,
                });
                copy.__paintAllSynthetic = true;
                canvas.dispatchEvent(copy);
            };

            const nearImageOutside = (canvas, event) => {
                if (state.cropping || state.eyedropper) {
                    return false;
                }
                const rect = canvas.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) {
                    return false;
                }
                const outside = event.clientX < rect.left || event.clientX > rect.right
                    || event.clientY < rect.top || event.clientY > rect.bottom;
                if (!outside) {
                    return false;
                }
                return distanceToRect(event.clientX, event.clientY, rect) <= brushRadiusScreen(container, state, rect);
            };
            window.addEventListener('mouseout', (event) => {
                const canvas = currentInterface();
                if (!canvas || !state.pointerDown || state.cropping || state.eyedropper) {
                    return;
                }
                if (event.target === canvas) {

                    event.stopImmediatePropagation();
                }
            }, true);
            window.addEventListener('mousemove', (event) => {
                if (event.__paintAllSynthetic) {
                    return;
                }
                state.ringPoint = {x: event.clientX, y: event.clientY};
                scheduleRingOverlay(container, state);
                if (!state.pointerDown) {
                    return;
                }
                const canvas = currentInterface();
                if (!canvas || event.target === canvas) {
                    return;
                }
                if (state.cropping || state.eyedropper) {
                    return;
                }
                forwardToCanvas('mousemove', event);
            }, true);
            window.addEventListener('mousedown', (event) => {
                if (event.__paintAllSynthetic || event.button !== 0 || state.pointerDown) {
                    return;
                }
                const canvas = currentInterface();
                if (!canvas || event.target === canvas) {
                    return;
                }
                if (event.target instanceof Element
                    && event.target.closest('button, input, select, textarea, a, label, .paint-all-crop-layer')) {
                    return;
                }
                if (!nearImageOutside(canvas, event)) {
                    return;
                }

                event.preventDefault();
                forwardToCanvas('mousedown', event);
            }, true);
            window.addEventListener('mouseup', (event) => {
                if (event.__paintAllSynthetic || !state.pointerDown || state.cropping || state.eyedropper) {
                    return;
                }
                const canvas = currentInterface();
                if (!canvas || event.target === canvas) {
                    return;
                }
                forwardToCanvas('mouseup', event);
            }, true);
            window.addEventListener('blur', () => {
                state.pointerDown = false;
            });
            document.addEventListener('mouseleave', () => {
                state.ringPoint = null;
                scheduleRingOverlay(container, state);
            });
            window.addEventListener('scroll', () => scheduleRingOverlay(container, state), true);
            window.addEventListener('resize', () => scheduleRingOverlay(container, state));
            window.addEventListener('wheel', () => scheduleRingOverlay(container, state), {capture: true, passive: true});
        }
    }

    function brushInput(wrap) {
        return wrap.querySelector('input[aria-label="Brush radius"]');
    }

    function setBrushInputValue(wrap, value) {
        const input = brushInput(wrap);
        if (!input) {
            return false;
        }
        input.value = String(value);
        input.dispatchEvent(new Event('input', {bubbles: true}));
        return true;
    }

    function raiseMaskRange(container, input) {
        const maskCanvas = container.querySelector('canvas[key="mask"]');
        const interfaceCanvas = container.querySelector('canvas[key="interface"]');
        if (!input || !maskCanvas || !interfaceCanvas) {
            return;
        }
        const layoutWidth = interfaceCanvas.offsetWidth || interfaceCanvas.getBoundingClientRect().width;
        if (!(layoutWidth > 0)) {
            return;
        }
        const max = String(MAX_BRUSH * (maskCanvas.width / layoutWidth));
        if (input.max !== max) {
            input.max = max;
        }
        if (input.step !== String(BRUSH_STEP)) {
            input.step = String(BRUSH_STEP);
        }
    }

    function hookBrushInput(container, state, input) {
        if (!input) {
            return;
        }
        raiseMaskRange(container, input);
        if (state.tool === 'mask' && state.maskRadius != null) {

            input.value = String(state.maskRadius);
        }
        if (input.__paintAllInputHooked) {
            return;
        }
        input.__paintAllInputHooked = true;
        const sync = () => {
            const value = Number(input.value);
            if (!Number.isFinite(value)) {
                return;
            }
            if (state.tool === 'mask') {
                state.maskRadius = value;
                return;
            }
            if (state.tool !== 'erase' && state.tool !== 'paint') {
                return;
            }
            const key = state.tool === 'erase' ? 'eraserRadius' : 'paintRadius';
            const selector = state.tool === 'erase' ? '.paint-all-eraser-radius' : '.paint-all-paint-radius';
            const slider = container.querySelector(selector);
            if (slider) {
                slider.value = String(value);

                state[key] = Number(slider.value);
            } else {
                state[key] = value;
            }
        };
        input.addEventListener('input', sync);
        input.addEventListener('change', sync);
    }

    function setupToolSlider(container, state, slider, radiusKey) {
        const maskCanvas = container.querySelector('canvas[key="mask"]');
        const interfaceCanvas = container.querySelector('canvas[key="interface"]');
        if (!maskCanvas || !interfaceCanvas) {
            return;
        }

        const layoutWidth = interfaceCanvas.offsetWidth || interfaceCanvas.getBoundingClientRect().width;
        const scale = layoutWidth > 0 ? maskCanvas.width / layoutWidth : 1;
        const min = 0.5 * scale;
        const max = MAX_BRUSH * scale;
        slider.min = String(min);
        slider.max = String(max);
        slider.step = String(BRUSH_STEP);
        if (state[radiusKey] == null || state[radiusKey] < min || state[radiusKey] > max) {
            state[radiusKey] = 20 * scale;
        }
        slider.value = String(state[radiusKey]);

        state[radiusKey] = Number(slider.value);
    }

    function toolElements(container) {
        return {
            eraserButton: container.querySelector('.paint-all-eraser-button'),
            paintButton: container.querySelector('.paint-all-paint-button'),
            eraserSlider: container.querySelector('.paint-all-eraser-radius'),
            paintSlider: container.querySelector('.paint-all-paint-radius'),
        };
    }

    const SLIDER_SPANS = {
        erase: '.paint-all-erase',
        paint: '.paint-all-paint',
        opacity: '.paint-all-opacity',
    };

    function setSliderOpen(container, state, tool, open) {
        const selector = SLIDER_SPANS[tool];
        if (!selector) {
            return;
        }
        state.sliderOpen[tool] = open;
        const span = container.querySelector(selector);
        if (span) {
            span.classList.toggle('slider-open', open);
        }
        updateToolHighlight(container, state);
    }

    function updateToolHighlight(container, state) {
        const brushButton = maskBrushButton(container);
        const els = toolElements(container);
        const picker = container.querySelector('.paint-all-picker-button');
        const crop = container.querySelector('.paint-all-crop-button');
        const opacity = container.querySelector('.paint-all-opacity-button');
        const idle = !state.eyedropper && !state.cropping;
        if (brushButton) {
            brushButton.classList.toggle('is-active', idle && state.tool === 'mask');
        }
        if (els.eraserButton) {
            els.eraserButton.classList.toggle('is-active', idle && state.tool === 'erase');
        }
        if (els.paintButton) {
            els.paintButton.classList.toggle('is-active', idle && state.tool === 'paint');
        }
        if (picker) {
            picker.classList.toggle('is-active', state.eyedropper);
        }
        if (crop) {
            crop.classList.toggle('is-active', state.cropping);
        }
        if (opacity) {
            opacity.classList.toggle('is-active', !!state.sliderOpen.opacity);
        }
        scheduleRingOverlay(container, state);
    }

    function syncPickingClass(container, state) {
        container.classList.toggle('paint-all-picking', state.eyedropper || state.altPicking);
    }

    function updateAltPick(container, state) {
        const active = state.altHeld && state.pointerOverCanvas && state.tool === 'paint'
            && !state.cropping && !state.eyedropper;
        if (active === state.altPicking) {
            return;
        }
        state.altPicking = active;
        syncPickingClass(container, state);
        updateToolHighlight(container, state);
        scheduleRingOverlay(container, state);
    }

    function cancelEyedropper(container, state) {
        state.eyedropper = false;
        syncPickingClass(container, state);
        updateToolHighlight(container, state);
    }

    function applyPaintColor(container, state, color) {
        state.paintColor = color;
        const swatch = container.querySelector('.paint-all-swatch');
        if (swatch) {
            swatch.style.background = color;
        }
        const colorInput = container.querySelector('.paint-all-color-input');
        if (colorInput && colorInput.value !== color) {
            colorInput.value = color;
        }
    }

    async function setTool(container, state, tool) {
        const brushButton = maskBrushButton(container);
        if (!brushButton) {
            return;
        }
        const wrap = brushButton.closest('.wrap');
        if (!wrap) {
            return;
        }
        cancelEyedropper(container, state);

        exitCrop(container, state);

        const prev = state.tool;
        if (tool === prev) {
            updateToolHighlight(container, state);
            return;
        }
        const els = toolElements(container);

        if (tool !== 'mask') {
            let input = brushInput(wrap);
            if (!input) {
                state.autoOpenedBrushSlider = true;
                brushButton.click();
                await wait(50);
                input = brushInput(wrap);
            } else if (prev === 'mask') {
                state.autoOpenedBrushSlider = false;
            }
            if (prev === 'mask' && input && state.maskRadius == null) {
                state.maskRadius = Number(input.value);
            }
            if (input) {
                hookBrushInput(container, state, input);
            }

            state.tool = tool;
            wrap.classList.add('paint-all-tool-on');
            setSliderOpen(container, state, 'erase', tool === 'erase');
            setSliderOpen(container, state, 'paint', tool === 'paint');

            const slider = tool === 'erase' ? els.eraserSlider : els.paintSlider;
            const radiusKey = tool === 'erase' ? 'eraserRadius' : 'paintRadius';
            if (slider) {
                setupToolSlider(container, state, slider, radiusKey);

                if (input) {
                    input.value = slider.value;
                    input.dispatchEvent(new Event('input', {bubbles: true}));
                }
            }
        } else {
            state.tool = 'mask';
            wrap.classList.remove('paint-all-tool-on');
            setSliderOpen(container, state, 'erase', false);
            setSliderOpen(container, state, 'paint', false);

            const input = brushInput(wrap);
            if (input && state.maskRadius != null) {
                input.value = String(state.maskRadius);
                input.dispatchEvent(new Event('input', {bubbles: true}));
            }
            if (state.autoOpenedBrushSlider) {

                if (input) {
                    brushButton.click();
                }
                state.autoOpenedBrushSlider = false;
            }
        }
        updateToolHighlight(container, state);
        updateAltPick(container, state);
    }

    function loadMaskImage(dataUrl) {
        return new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = () => reject(new Error('Mask snapshot failed'));
            image.src = dataUrl;
        });
    }

    async function bakePaint(container, state) {
        if (state.baking) {
            return false;
        }
        const tempCanvas = container.querySelector('canvas[key="temp"]');
        const maskCanvas = container.querySelector('canvas[key="mask"]');
        if (!tempCanvas || !maskCanvas) {
            return false;
        }

        state.baking = true;
        try {

            const out = document.createElement('canvas');
            out.width = maskCanvas.width;
            out.height = maskCanvas.height;
            out.getContext('2d').drawImage(tempCanvas, 0, 0, out.width, out.height);

            const frozen = await loadMaskImage(maskCanvas.toDataURL('image/png'));
            state.frozenMask = frozen;

            await swapImage(container, state, out, frozen);
            return true;
        } catch (error) {
            console.error('Bake paint failed:', error);
            return false;
        } finally {
            state.baking = false;
        }
    }

    async function swapImage(container, state, outCanvas, frozen) {
        const removeButton = container.querySelector('button[aria-label="Remove Image"]');
        if (!removeButton) {
            throw new Error('Remove Image button not found');
        }

        removeButton.click();
        const removeStart = Date.now();
        while (Date.now() - removeStart < 3000 && container.querySelector('img.absolute-img')) {
            await wait(40);
        }
        await wait(80);

        const blob = await new Promise((resolve) => outCanvas.toBlob(resolve, 'image/png'));
        if (!blob) {
            throw new Error('Image could not be made');
        }
        const file = new File([blob], 'image.png', {type: 'image/png'});
        const fileInput = container.querySelector('[data-testid="image"] input[type="file"]');
        if (!fileInput) {
            throw new Error('Upload input not found');
        }
        const dt = new DataTransfer();
        dt.items.add(file);
        fileInput.files = dt.files;
        fileInput.dispatchEvent(new Event('change', {bubbles: true}));

        const uploadStart = Date.now();
        let ready = false;
        while (Date.now() - uploadStart < 8000) {
            const img = container.querySelector('img.absolute-img');
            const maskC = container.querySelector('canvas[key="mask"]');
            const tempC = container.querySelector('canvas[key="temp"]');
            if (img && img.complete && img.naturalWidth > 0 && maskC && tempC) {
                ready = true;
                break;
            }
            await wait(50);
        }
        if (!ready) {
            throw new Error('Image did not load');
        }

        patchMaskCanvas(container, state);
        trackPointer(container, state);
        const newMask = container.querySelector('canvas[key="mask"]');
        const newMaskCtx = newMask ? newMask.getContext('2d') : null;
        if (newMaskCtx) {
            try {
                newMaskCtx.drawImage(frozen, 0, 0, newMask.width, newMask.height);
            } catch (error) {
                console.error('Mask restore failed:', error);
            }
        }
        await wait(260);

        state.strokeKinds.clear();
        state.hasPendingPaint = false;
        state.sliderOpen = {erase: false, paint: false, opacity: false};
        const undoButton = container.querySelector('button[aria-label="Undo"]');
        if (undoButton) {
            undoButton.click();
        }
        await wait(120);

        state.lastImgEl = container.querySelector('img.absolute-img');
        injectPaintAllButton();
    }

    async function runBake(container, state) {
        if (state.baking) {
            return false;
        }
        if (!state.hasPendingPaint) {
            return true;
        }
        cancelEyedropper(container, state);
        exitCrop(container, state);
        if (state.tool !== 'mask') {
            await setTool(container, state, 'mask');
            await wait(50);
        }
        return bakePaint(container, state);
    }

    function exitCrop(container, state) {
        const crop = state.crop;
        state.cropping = false;
        state.crop = null;
        if (crop && crop.layer && crop.layer.parentElement) {
            crop.layer.parentElement.removeChild(crop.layer);
        }
        container.classList.remove('paint-all-cropping');
        updateToolHighlight(container, state);
    }

    function setCropBox(crop, x, y, w, h) {
        crop.sel = {x: x, y: y, w: w, h: h};
        crop.box.style.display = 'block';
        crop.box.style.left = x + 'px';
        crop.box.style.top = y + 'px';
        crop.box.style.width = w + 'px';
        crop.box.style.height = h + 'px';
    }

    function cropPoint(container, state, clientX, clientY) {
        const canvas = container.querySelector('canvas[key="interface"]');
        const crop = state.crop;
        if (!canvas || !crop) {
            return null;
        }
        const rect = canvas.getBoundingClientRect();
        return {
            x: Math.min(crop.layerW, Math.max(0, (clientX - rect.left) / crop.scaleX)),
            y: Math.min(crop.layerH, Math.max(0, (clientY - rect.top) / crop.scaleY)),
        };
    }

    function startCropSelection(container, state, event) {
        const crop = state.crop;
        if (!state.cropping || !crop) {
            return false;
        }
        event.preventDefault();
        event.stopImmediatePropagation();

        let clientX = event.clientX;
        let clientY = event.clientY;
        if (event.changedTouches && event.changedTouches.length > 0) {
            clientX = event.changedTouches[0].clientX;
            clientY = event.changedTouches[0].clientY;
        }
        const point = cropPoint(container, state, clientX, clientY);
        if (!point) {
            return true;
        }
        crop.dragging = true;
        crop.startX = point.x;
        crop.startY = point.y;
        crop.sel = null;
        crop.actions.style.display = 'none';
        setCropBox(crop, point.x, point.y, 0, 0);
        return true;
    }

    function moveCropSelection(container, state, event) {
        const crop = state.crop;
        if (!state.cropping || !crop || !crop.dragging) {
            return;
        }
        let clientX = event.clientX;
        let clientY = event.clientY;
        if (event.touches && event.touches.length > 0) {
            clientX = event.touches[0].clientX;
            clientY = event.touches[0].clientY;
        } else if (event.changedTouches && event.changedTouches.length > 0) {
            clientX = event.changedTouches[0].clientX;
            clientY = event.changedTouches[0].clientY;
        }
        const point = cropPoint(container, state, clientX, clientY);
        if (!point) {
            return;
        }
        setCropBox(
            crop,
            Math.min(crop.startX, point.x),
            Math.min(crop.startY, point.y),
            Math.abs(point.x - crop.startX),
            Math.abs(point.y - crop.startY),
        );
    }

    function endCropSelection(container, state) {
        const crop = state.crop;
        if (!state.cropping || !crop || !crop.dragging) {
            return;
        }
        crop.dragging = false;
        if (!crop.sel || crop.sel.w < 6 || crop.sel.h < 6) {
            crop.sel = null;
            crop.box.style.display = 'none';
            crop.actions.style.display = 'none';
            return;
        }
        crop.actions.style.display = 'flex';
        crop.actions.style.left = Math.min(crop.sel.x, Math.max(0, crop.layerW - 60)) + 'px';
        crop.actions.style.top = Math.min(crop.sel.y + 4, Math.max(0, crop.layerH - 30)) + 'px';
    }

    async function enterCrop(container, state) {
        const interfaceCanvas = container.querySelector('canvas[key="interface"]');
        const maskCanvas = container.querySelector('canvas[key="mask"]');
        const brushButton = maskBrushButton(container);
        if (!interfaceCanvas || !maskCanvas || !brushButton) {
            return;
        }
        cancelEyedropper(container, state);
        if (state.tool !== 'mask') {
            await setTool(container, state, 'mask');
            await wait(50);
        }
        exitCrop(container, state);

        const parent = interfaceCanvas.parentElement;
        if (!parent) {
            return;
        }
        const cRect = interfaceCanvas.getBoundingClientRect();
        const pRect = parent.getBoundingClientRect();
        const sx = parent.offsetWidth ? pRect.width / parent.offsetWidth : 1;
        const sy = parent.offsetHeight ? pRect.height / parent.offsetHeight : 1;
        const layerW = cRect.width / sx;
        const layerH = cRect.height / sy;

        const layer = document.createElement('div');
        layer.className = 'paint-all-crop-layer';
        layer.style.left = ((cRect.left - pRect.left) / sx) + 'px';
        layer.style.top = ((cRect.top - pRect.top) / sy) + 'px';
        layer.style.width = layerW + 'px';
        layer.style.height = layerH + 'px';

        const box = document.createElement('div');
        box.className = 'paint-all-crop-box';
        box.style.display = 'none';
        layer.appendChild(box);

        const actions = document.createElement('div');
        actions.className = 'paint-all-crop-actions';
        actions.style.display = 'none';

        const applyMade = cloneBrushButton(brushButton, 'paint-all-crop-apply', 'Apply crop');
        if (applyMade.icon) {
            applyMade.icon.innerHTML = CHECK_SVG;
        }
        const cancelMade = cloneBrushButton(brushButton, 'paint-all-crop-cancel', 'Cancel crop');
        if (cancelMade.icon) {
            cancelMade.icon.innerHTML = CLOSE_SVG;
        }

        applyMade.button.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            const crop = state.crop;
            if (state.baking || !crop || !crop.sel) {
                return;
            }
            finishCrop(container, state, {
                x0: crop.sel.x / crop.layerW,
                y0: crop.sel.y / crop.layerH,
                x1: (crop.sel.x + crop.sel.w) / crop.layerW,
                y1: (crop.sel.y + crop.sel.h) / crop.layerH,
            }).catch((error) => console.error('Crop failed:', error));
        });
        cancelMade.button.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            exitCrop(container, state);
        });

        actions.appendChild(applyMade.button);
        actions.appendChild(cancelMade.button);
        layer.appendChild(actions);
        parent.appendChild(layer);

        state.cropping = true;
        state.crop = {
            layer: layer,
            box: box,
            actions: actions,
            dragging: false,
            sel: null,
            layerW: layerW,
            layerH: layerH,
            scaleX: sx,
            scaleY: sy,
        };
        container.classList.add('paint-all-cropping');
        updateToolHighlight(container, state);
    }

    async function finishCrop(container, state, fractions) {
        if (state.baking) {
            return;
        }
        const tempCanvas = container.querySelector('canvas[key="temp"]');
        const maskCanvas = container.querySelector('canvas[key="mask"]');
        if (!tempCanvas || !maskCanvas) {
            exitCrop(container, state);
            return;
        }

        const naturalW = maskCanvas.width;
        const naturalH = maskCanvas.height;
        const x = Math.max(0, Math.min(naturalW - 1, Math.round(fractions.x0 * naturalW)));
        const y = Math.max(0, Math.min(naturalH - 1, Math.round(fractions.y0 * naturalH)));
        const x2 = Math.max(x + 1, Math.min(naturalW, Math.round(fractions.x1 * naturalW)));
        const y2 = Math.max(y + 1, Math.min(naturalH, Math.round(fractions.y1 * naturalH)));
        const w = x2 - x;
        const h = y2 - y;

        const out = document.createElement('canvas');
        out.width = w;
        out.height = h;
        const ratio = tempCanvas.width / naturalW;
        out.getContext('2d').drawImage(tempCanvas, x * ratio, y * ratio, w * ratio, h * ratio, 0, 0, w, h);

        const maskOut = document.createElement('canvas');
        maskOut.width = w;
        maskOut.height = h;
        maskOut.getContext('2d').drawImage(maskCanvas, x, y, w, h, 0, 0, w, h);

        exitCrop(container, state);

        state.baking = true;
        try {
            const frozen = await loadMaskImage(maskOut.toDataURL('image/png'));
            state.frozenMask = frozen;
            state.hasPendingPaint = false;
            state.strokeKinds.clear();
            await swapImage(container, state, out, frozen);
        } catch (error) {
            console.error('Crop failed:', error);
        } finally {
            state.baking = false;
        }
    }

    async function paintAll(container, brushButton, settingsWrap) {
        const interfaceCanvas = container.querySelector('canvas[key="interface"]');
        if (!interfaceCanvas) {
            return;
        }

        const state = getState(container);
        if (state.cropping) {
            exitCrop(container, state);
        }
        if (state.eyedropper || state.tool !== 'mask') {
            await setTool(container, state, 'mask');
            await wait(50);
        }

        let radiusInput = settingsWrap.querySelector('input[aria-label="Brush radius"]');
        const sliderWasClosed = !radiusInput;
        if (sliderWasClosed) {
            brushButton.click();
            await wait(50);
            radiusInput = settingsWrap.querySelector('input[aria-label="Brush radius"]');
        }
        if (!radiusInput) {
            return;
        }

        hookBrushInput(container, state, radiusInput);

        const originalMax = radiusInput.max;
        const originalValue = radiusInput.value;

        const dpr = window.devicePixelRatio || 1;
        const canvasWidth = interfaceCanvas.width / dpr;
        const canvasHeight = interfaceCanvas.height / dpr;
        const hugeRadius = Math.ceil(3 * Math.hypot(canvasWidth, canvasHeight));

        radiusInput.max = String(hugeRadius);
        radiusInput.value = String(hugeRadius);
        radiusInput.dispatchEvent(new Event('input', {bubbles: true}));
        await wait(50);

        const rect = interfaceCanvas.getBoundingClientRect();
        const startX = rect.left + rect.width / 2;
        const startY = rect.top + rect.height / 2;
        const endX = rect.right - 1;
        const endY = rect.bottom - 1;

        const makeMouseEvent = (type, clientX, clientY) => new MouseEvent(type, {
            bubbles: true,
            cancelable: true,
            view: window,
            button: 0,
            buttons: 1,
            clientX: clientX,
            clientY: clientY,
        });

        interfaceCanvas.dispatchEvent(makeMouseEvent('mousedown', startX, startY));
        const steps = 10;
        for (let i = 1; i <= steps; i++) {
            interfaceCanvas.dispatchEvent(makeMouseEvent(
                'mousemove',
                startX + ((endX - startX) * i) / steps,
                startY + ((endY - startY) * i) / steps,
            ));
        }
        interfaceCanvas.dispatchEvent(makeMouseEvent('mouseup', endX, endY));

        radiusInput.max = originalMax;
        radiusInput.value = originalValue;
        radiusInput.dispatchEvent(new Event('input', {bubbles: true}));

        if (sliderWasClosed) {
            brushButton.click();
        }
    }

    function cloneBrushButton(brushButton, className, label) {
        const button = brushButton.cloneNode(true);
        button.classList.remove('pending');
        button.classList.add(className);
        button.removeAttribute('style');
        button.setAttribute('aria-label', label);
        button.title = label;
        const icon = button.querySelector('div');
        if (icon) {
            icon.classList.add('paint-all-icon');
        }
        return {button: button, icon: icon};
    }

    function makeIconButton(brushButton, settingsWrap, spanClass, buttonClass, label, iconHtml) {
        if (settingsWrap.querySelector('.' + buttonClass)) {
            return null;
        }
        const span = document.createElement('span');
        span.className = spanClass;
        const made = cloneBrushButton(brushButton, buttonClass, label);
        if (made.icon) {
            made.icon.innerHTML = iconHtml;
        }
        span.appendChild(made.button);
        settingsWrap.appendChild(span);
        return {span: span, button: made.button};
    }

    function layoutToolGaps(container) {
        const brushButton = maskBrushButton(container);
        const settingsWrap = brushButton ? brushButton.closest('.wrap') : null;
        const closeButton = container.querySelector('button[aria-label="Remove Image"]');
        if (!brushButton || !settingsWrap || !closeButton) {
            return;
        }
        const paintSpan = settingsWrap.querySelector('.paint-all-paint');
        const cropSpan = settingsWrap.querySelector('.paint-all-crop');
        if (!paintSpan || !cropSpan) {
            return;
        }
        const brushRect = brushButton.getBoundingClientRect();
        const closeRect = closeButton.getBoundingClientRect();

        if (brushRect.height === 0 || closeRect.height === 0) {
            return;
        }
        const baseGap = parseFloat(getComputedStyle(settingsWrap).rowGap) || 0;

        const wrapWidth = settingsWrap.getBoundingClientRect().width;
        const scale = settingsWrap.offsetWidth > 0 && wrapWidth > 0 ? wrapWidth / settingsWrap.offsetWidth : 1;
        const gap = (brushRect.top - closeRect.bottom) / scale;
        const extra = Math.max(0, Math.round(gap - baseGap));
        const value = extra + 'px';
        if (paintSpan.style.marginTop !== value) {
            paintSpan.style.marginTop = value;
        }
        if (cropSpan.style.marginTop !== value) {
            cropSpan.style.marginTop = value;
        }
    }

    function injectPaintAllButton() {
        const container = gradioApp().querySelector(SKETCH_SELECTOR);
        if (!container) {
            return;
        }
        const brushButton = maskBrushButton(container);
        if (!brushButton) {
            return;
        }
        const settingsWrap = brushButton.closest('.wrap');
        if (!settingsWrap) {
            return;
        }

        if (brushButton.getAttribute('aria-label') !== MASK_BRUSH_TITLE) {
            brushButton.setAttribute('aria-label', MASK_BRUSH_TITLE);
        }
        if (brushButton.title !== MASK_BRUSH_TITLE) {
            brushButton.title = MASK_BRUSH_TITLE;
        }

        const state = getState(container);
        patchMaskCanvas(container, state);
        trackPointer(container, state);
        const nativeInput = brushInput(settingsWrap);
        if (nativeInput) {
            hookBrushInput(container, state, nativeInput);
        }

        const imgEl = container.querySelector('img.absolute-img');
        if (state.lastImgEl && imgEl && imgEl !== state.lastImgEl && !state.baking) {
            hardResetState(state);
        }
        if (imgEl) {
            state.lastImgEl = imgEl;
        }

        if (!container.__paintAllResetHooked) {
            container.__paintAllResetHooked = true;
            container.addEventListener('click', (event) => {
                const target = event.target instanceof Element
                    ? event.target.closest('button[aria-label="Clear"], button[aria-label="Remove Image"]')
                    : null;
                if (!target) {
                    return;
                }
                const st = getState(container);
                if (st.baking) {
                    return;
                }
                if (st.cropping) {
                    exitCrop(container, st);
                }
                if (target.getAttribute('aria-label') === 'Clear') {
                    resetPaintHistory(st);
                } else {
                    hardResetState(st);
                }
                cancelEyedropper(container, st);
            }, true);
        }

        if (!settingsWrap.querySelector('.paint-all-button')) {
            const span = document.createElement('span');
            span.className = 'paint-all';

            const made = cloneBrushButton(brushButton, 'paint-all-button', 'Mask All');
            const button = made.button;
            if (made.icon) {
                made.icon.innerHTML = '';
                const text = document.createElement('span');
                text.textContent = 'ALL';
                made.icon.appendChild(text);
            } else {
                button.textContent = 'ALL';
            }

            button.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                if (button.dataset.busy) {
                    return;
                }
                button.dataset.busy = '1';
                paintAll(container, brushButton, settingsWrap)
                    .catch((error) => console.error('Paint all failed:', error))
                    .finally(() => {
                        delete button.dataset.busy;
                    });
            });

            span.appendChild(button);
            settingsWrap.appendChild(span);
        }

        if (!settingsWrap.querySelector('.paint-all-eraser-button')) {
            const span = document.createElement('span');
            span.className = 'paint-all-erase';

            const made = cloneBrushButton(brushButton, 'paint-all-eraser-button', 'Mask Eraser');
            const button = made.button;
            if (made.icon) {
                made.icon.innerHTML = ERASER_SVG;
            }

            const slider = document.createElement('input');
            slider.type = 'range';
            slider.className = 'paint-all-eraser-radius';
            slider.setAttribute('aria-label', 'Eraser radius');
            slider.addEventListener('input', () => {
                state.eraserRadius = Number(slider.value);
                if (state.tool !== 'erase') {
                    return;
                }
                const wrap = brushButton.closest('.wrap');
                if (wrap) {
                    setBrushInputValue(wrap, state.eraserRadius);
                }
            });

            button.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                if (state.tool === 'erase' && !state.eyedropper) {

                    setSliderOpen(container, state, 'erase', !state.sliderOpen.erase);
                    return;
                }
                if (button.dataset.busy) {
                    return;
                }
                button.dataset.busy = '1';
                setTool(container, state, 'erase')
                    .catch((error) => console.error('Eraser toggle failed:', error))
                    .finally(() => {
                        delete button.dataset.busy;
                    });
            });

            span.appendChild(button);
            span.appendChild(slider);
            settingsWrap.appendChild(span);
        }

        if (!settingsWrap.querySelector('.paint-all-paint-button')) {
            const span = document.createElement('span');
            span.className = 'paint-all-paint';

            const made = cloneBrushButton(brushButton, 'paint-all-paint-button', 'Paint Brush');
            const button = made.button;
            if (made.icon) {
                made.icon.innerHTML = PAINT_SVG;
            }

            const slider = document.createElement('input');
            slider.type = 'range';
            slider.className = 'paint-all-paint-radius';
            slider.setAttribute('aria-label', 'Paint radius');
            slider.addEventListener('input', () => {
                state.paintRadius = Number(slider.value);
                if (state.tool !== 'paint') {
                    return;
                }
                const wrap = brushButton.closest('.wrap');
                if (wrap) {
                    setBrushInputValue(wrap, state.paintRadius);
                }
            });

            button.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                if (state.tool === 'paint' && !state.eyedropper) {

                    setSliderOpen(container, state, 'paint', !state.sliderOpen.paint);
                    return;
                }
                if (button.dataset.busy) {
                    return;
                }
                button.dataset.busy = '1';
                setTool(container, state, 'paint')
                    .catch((error) => console.error('Paint tool toggle failed:', error))
                    .finally(() => {
                        delete button.dataset.busy;
                    });
            });

            span.appendChild(button);
            span.appendChild(slider);
            settingsWrap.appendChild(span);
        }

        if (!settingsWrap.querySelector('.paint-all-opacity-button')) {
            const span = document.createElement('span');
            span.className = 'paint-all-opacity';

            const made = cloneBrushButton(brushButton, 'paint-all-opacity-button', 'Paint Opacity');
            const button = made.button;
            if (made.icon) {
                made.icon.innerHTML = OPACITY_SVG;
            }

            const slider = document.createElement('input');
            slider.type = 'range';
            slider.min = '0';
            slider.max = '100';
            slider.step = '1';
            slider.value = String(state.paintOpacity);
            slider.className = 'paint-all-opacity-slider';
            slider.setAttribute('aria-label', 'Paint opacity');
            slider.addEventListener('input', () => {
                state.paintOpacity = Number(slider.value);
            });

            button.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                setSliderOpen(container, state, 'opacity', !state.sliderOpen.opacity);
            });

            span.appendChild(button);
            span.appendChild(slider);
            settingsWrap.appendChild(span);
        }

        if (!settingsWrap.querySelector('.paint-all-color-button')) {
            const span = document.createElement('span');
            span.className = 'paint-all-color';

            const made = cloneBrushButton(brushButton, 'paint-all-color-button', 'Paint Color');
            const button = made.button;
            if (made.icon) {
                made.icon.innerHTML = '<span class="paint-all-swatch"></span>';
            }

            const colorInput = document.createElement('input');
            colorInput.type = 'color';
            colorInput.className = 'paint-all-color-input';
            colorInput.setAttribute('aria-label', 'Paint color value');
            colorInput.value = state.paintColor;
            colorInput.addEventListener('input', () => {
                applyPaintColor(container, state, colorInput.value);
            });

            button.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                colorInput.click();
            });

            span.appendChild(button);
            span.appendChild(colorInput);
            settingsWrap.appendChild(span);

            const swatch = span.querySelector('.paint-all-swatch');
            if (swatch) {
                swatch.style.background = state.paintColor;
            }
        }

        if (!settingsWrap.querySelector('.paint-all-picker-button')) {
            const made = makeIconButton(brushButton, settingsWrap, 'paint-all-picker', 'paint-all-picker-button', 'Eyedropper: click the image for color selection', PICKER_SVG);
            if (made) {
                made.button.addEventListener('click', (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    exitCrop(container, state);
                    const turnOn = !state.eyedropper;
                    cancelEyedropper(container, state);
                    if (turnOn) {
                        state.eyedropper = true;
                        updateAltPick(container, state);
                        syncPickingClass(container, state);
                        updateToolHighlight(container, state);
                    }
                });
            }
        }

        if (!settingsWrap.querySelector('.paint-all-bake-button')) {
            const made = makeIconButton(brushButton, settingsWrap, 'paint-all-bake', 'paint-all-bake-button', 'Bake paint into image', BAKE_SVG);
            if (made) {
                made.button.addEventListener('click', (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    if (made.button.dataset.busy || state.baking) {
                        return;
                    }
                    made.button.dataset.busy = '1';
                    runBake(container, state)
                        .catch((error) => console.error('Bake failed:', error))
                        .finally(() => {
                            delete made.button.dataset.busy;
                        });
                });
            }
        }

        if (!settingsWrap.querySelector('.paint-all-crop-button')) {
            const made = makeIconButton(brushButton, settingsWrap, 'paint-all-crop', 'paint-all-crop-button', 'Crop Image', CROP_SVG);
            if (made) {
                made.button.addEventListener('click', (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    if (state.baking) {
                        return;
                    }
                    if (state.cropping) {
                        exitCrop(container, state);
                    } else {
                        enterCrop(container, state)
                            .catch((error) => console.error('Crop start failed:', error));
                    }
                });
            }
        }

        layoutToolGaps(container);
        updateToolHighlight(container, state);

        if (!brushButton.__paintAllHooked) {
            brushButton.__paintAllHooked = true;
            brushButton.addEventListener('click', (event) => {
                if (state.tool === 'mask' && !state.eyedropper) {
                    return;
                }
                event.preventDefault();
                event.stopImmediatePropagation();
                const wasTool = state.tool !== 'mask';
                cancelEyedropper(container, state);
                const done = () => {
                    const wrap = brushButton.closest('.wrap');
                    if (wrap && !brushInput(wrap)) {
                        brushButton.click();
                    }
                };
                if (wasTool) {
                    setTool(container, state, 'mask').then(done)
                        .catch((error) => console.error('Tool switch failed:', error));
                } else {

                    brushButton.click();
                }
            }, true);
        }
    }

    function hotkeyModifier(value) {
        const name = String(value || '').toLowerCase();
        if (name === 'alt') {
            return 'alt';
        }
        if (name === 'ctrl' || name === 'control') {
            return 'ctrl';
        }
        if (name === 'shift') {
            return 'shift';
        }
        return '';
    }

    function hotkeyCode(value) {
        if (typeof value !== 'string' || !value || value === 'disable') {
            return '';
        }
        if (value.length === 1) {
            return 'Key' + value.toUpperCase();
        }
        if (value === 'Ctrl' || value === 'Alt' || value === 'Shift') {
            return '';
        }
        return value;
    }

    function hotkeys() {
        const opts = window.opts || {};
        const pick = (name, fallback) => (name in opts ? opts[name] : fallback);
        const adjust = hotkeyModifier(pick('canvas_hotkey_adjust', 'Ctrl'));
        const zoom = hotkeyModifier(pick('canvas_hotkey_zoom', 'Alt'));
        return {
            adjust: adjust,
            zoom: zoom,
            shrink: hotkeyCode(pick('canvas_hotkey_shrink_brush', 'KeyQ')),
            grow: hotkeyCode(pick('canvas_hotkey_grow_brush', 'KeyW')),
        };
    }

    function modifierDown(event, name) {
        if (name === 'alt') {
            return event.altKey;
        }
        if (name === 'ctrl') {
            return event.ctrlKey;
        }
        if (name === 'shift') {
            return event.shiftKey;
        }
        return false;
    }

    function visibleSketchContainer() {
        const app = gradioApp();
        const container = app ? app.querySelector(SKETCH_SELECTOR) : null;
        if (!container || container.offsetParent === null) {
            return null;
        }
        return container;
    }

    const HOTKEY_CHAIN_MS = 100;

    function hotkeyAdjust(container, state, direction, fast = false) {
        const tool = state.tool;
        const key = tool === 'erase' ? 'eraserRadius' : tool === 'paint' ? 'paintRadius' : 'maskRadius';
        const slider = tool === 'erase'
            ? container.querySelector('.paint-all-eraser-radius')
            : tool === 'paint'
                ? container.querySelector('.paint-all-paint-radius')
                : null;
        const nativeInput = container.querySelector('input[aria-label="Brush radius"]');

        let min = 0;
        let max = 0;
        if (tool === 'mask') {

            const maskCanvas = container.querySelector('canvas[key="mask"]');
            const interfaceCanvas = container.querySelector('canvas[key="interface"]');
            if (!maskCanvas || !interfaceCanvas) {
                return;
            }

            const layoutWidth = interfaceCanvas.offsetWidth || interfaceCanvas.getBoundingClientRect().width;
            const scale = layoutWidth > 0 ? maskCanvas.width / layoutWidth : 1;
            min = 0.5 * scale;
            max = MAX_BRUSH * scale;
        } else if (slider && Number(slider.max) > 0) {
            min = Number(slider.min);
            max = Number(slider.max);
        } else {
            return;
        }

        let value = state[key];
        if (value == null) {
            value = nativeInput ? Number(nativeInput.value) : 20 * (max / MAX_BRUSH);
        }
        if (!Number.isFinite(value)) {
            value = min;
        }
        let amount = 1;
        if (fast) {
            const share = max > 0 ? value / max : 0;
            amount = Math.max(BRUSH_STEP, max * (share < 0.25 ? 0.01 : 0.03));
        }
        const next = Math.min(max, Math.max(min, value + direction * amount));
        value = Math.round(next / BRUSH_STEP) * BRUSH_STEP;
        state[key] = value;

        if (slider) {
            slider.value = String(value);
            state[key] = Number(slider.value);
        }
        if (nativeInput) {

            nativeInput.value = String(state[key]);
            const snapped = Number(nativeInput.value);
            if (Number.isFinite(snapped)) {
                state[key] = snapped;
            }
        }

        if (tool !== 'mask') {
            setSliderOpen(container, state, tool, false);
        } else if (!state.eyedropper && !state.cropping) {

            const brushButton = maskBrushButton(container);
            const wrap = brushButton ? brushButton.closest('.wrap') : null;
            if (brushButton && wrap && brushInput(wrap)) {
                brushButton.click();
                state.autoOpenedBrushSlider = false;
            }
        }

        scheduleRingOverlay(container, state);
    }

    document.addEventListener('wheel', (event) => {
        const container = visibleSketchContainer();
        if (!container) {
            return;
        }
        if (!(event.target instanceof Node) || !container.contains(event.target)) {
            return;
        }
        const cfg = hotkeys();
        if (!cfg.adjust || cfg.adjust === cfg.zoom || !modifierDown(event, cfg.adjust)) {
            return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        const delta = event.deltaY || -event.wheelDelta || 0;
        if (delta === 0) {
            return;
        }
        const state = getState(container);

        const now = performance.now();
        if (now - state.lastWheelAt < HOTKEY_CHAIN_MS) {
            state.wheelStreak = Math.min(1, state.wheelStreak + 1);
        } else {
            state.wheelStreak = 0;
        }
        state.lastWheelAt = now;
        hotkeyAdjust(container, state, delta > 0 ? -1 : 1, state.wheelStreak >= 1);
    }, {capture: true, passive: false});

    document.addEventListener('keydown', (event) => {
        const container = visibleSketchContainer();
        if (!container || event.ctrlKey || event.altKey || event.metaKey) {
            return;
        }
        const target = event.target;
        if (target instanceof Element) {
            const tag = target.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
                return;
            }
        }
        const cfg = hotkeys();
        if (!cfg.shrink && !cfg.grow) {
            return;
        }
        if ((cfg.shrink && event.code === cfg.shrink) || (cfg.grow && event.code === cfg.grow)) {
            event.preventDefault();
            event.stopImmediatePropagation();
            const state = getState(container);

            const now = performance.now();
            if (now - state.lastKeyAt < HOTKEY_CHAIN_MS) {
                state.keyStreak = Math.min(1, state.keyStreak + 1);
            } else {
                state.keyStreak = 0;
            }
            state.lastKeyAt = now;
            const direction = cfg.grow && event.code === cfg.grow ? 1 : -1;
            hotkeyAdjust(container, state, direction, state.keyStreak >= 1);
        }
    }, true);

    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Alt') {
            return;
        }
        const container = visibleSketchContainer();
        if (!container) {
            return;
        }
        const state = getState(container);
        if (state.altHeld) {
            return;
        }
        state.altHeld = true;
        updateAltPick(container, state);
        if (state.altPicking) {

            event.preventDefault();
        }
    }, true);

    document.addEventListener('keyup', (event) => {
        if (event.key !== 'Alt') {
            return;
        }
        const app = gradioApp();
        const container = app ? app.querySelector(SKETCH_SELECTOR) : null;
        if (!container) {
            return;
        }
        const state = getState(container);
        state.altHeld = false;
        updateAltPick(container, state);
    }, true);

    window.addEventListener('blur', () => {
        const app = gradioApp();
        const container = app ? app.querySelector(SKETCH_SELECTOR) : null;
        if (!container) {
            return;
        }
        const state = getState(container);
        state.altHeld = false;
        updateAltPick(container, state);
    });

    document.addEventListener('click', () => {
        const app = gradioApp();
        const container = app ? app.querySelector(SKETCH_SELECTOR) : null;
        if (container) {
            layoutToolGaps(container);
        }
    }, true);

    document.addEventListener('click', (event) => {
        const button = event.target instanceof Element
            ? event.target.closest('#img2img_generate')
            : null;
        if (!button) {
            return;
        }
        const app = gradioApp();
        const container = app ? app.querySelector(SKETCH_SELECTOR) : null;
        if (!container || container.offsetParent === null) {
            return;
        }
        const state = getState(container);
        if (state.bypassGenerateHook) {
            state.bypassGenerateHook = false;
            return;
        }
        if (state.baking || !state.hasPendingPaint) {
            return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        const finish = () => {
            state.bypassGenerateHook = true;
            button.click();
        };
        runBake(container, state)
            .then(finish)
            .catch((error) => {
                console.error('Bake before Generate failed:', error);
                finish();
            });
    }, true);

    onUiLoaded(injectPaintAllButton);
    onAfterUiUpdate(injectPaintAllButton);
})();
