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
                paintLayer: null,
                strokeStart: null,
                strokeDirty: false,
                baseCanvas: null,
                baseCanvasImg: null,
                baseCanvasSrc: null,
                baseBlob: null,
                baseBlobImg: null,
                baseBlobSrc: null,
                lastImgEl: null,
                lastImgSrc: null,
                keepMaskCanvas: null,
                keepMaskUntil: 0,
                frozenMode: false,
                internalUndo: false,
                historyBusy: false,
                historyChain: Promise.resolve(),
                historyGen: 0,
                history: {entries: [], index: -1},
                frozenMask: null,
                hasPendingPaint: false,
                tempBake: null,
                baking: false,
                bypassGenerateHook: false,
                eyedropper: false,
                altHeld: false,
                pointerOverCanvas: false,
                altPicking: false,
                sliderOpen: {erase: false, paint: false, opacity: false, maskOpacity: false},
                paintColor: '#ffffff',
                paintOpacity: 100,
                maskColor: '#0b0f19',
                maskOpacity: 52.5,
                maskPreviewRaf: 0,
                eraserRadius: null,
                paintRadius: null,
                paintEraseRadius: null,
                maskRadius: null,
                autoOpenedBrushSlider: false,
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
        state.strokeDirty = false;
    }

    function hardResetState(state) {
        resetPaintHistory(state);
        state.tool = 'mask';
        state.sliderOpen = {erase: false, paint: false, opacity: false, maskOpacity: false};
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

    function cloneCanvas(src) {
        const out = document.createElement('canvas');
        out.width = src.width;
        out.height = src.height;
        out.getContext('2d').drawImage(src, 0, 0);
        return out;
    }

    function layerScale(container) {
        const tempCanvas = container.querySelector('canvas[key="temp"]');
        const maskCanvas = container.querySelector('canvas[key="mask"]');
        if (tempCanvas && maskCanvas && maskCanvas.width > 0) {
            return tempCanvas.width / maskCanvas.width;
        }
        return window.devicePixelRatio || 1;
    }

    function ensurePaintLayer(container, state) {
        const tempCanvas = container.querySelector('canvas[key="temp"]');
        if (!tempCanvas) {
            return null;
        }
        let layer = state.paintLayer;
        if (!layer) {
            layer = document.createElement('canvas');
            state.paintLayer = layer;
        }
        if (layer.width !== tempCanvas.width) {
            layer.width = tempCanvas.width;
        }
        if (layer.height !== tempCanvas.height) {
            layer.height = tempCanvas.height;
        }
        return layer;
    }

    function imgKey(img) {
        if (!img) {
            return '';
        }
        return (img.currentSrc || img.getAttribute('src') || '') + '|' + img.naturalWidth + 'x' + img.naturalHeight;
    }

    function ensureBaseCanvas(container, state) {
        const img = container.querySelector('img.absolute-img');
        const tempCanvas = container.querySelector('canvas[key="temp"]');
        if (!img || !tempCanvas || !img.complete || img.naturalWidth <= 0) {
            return null;
        }
        const key = imgKey(img);
        if (state.baseCanvasImg !== img || state.baseCanvasSrc !== key || !state.baseCanvas) {
            const canvas = state.baseCanvas || document.createElement('canvas');
            canvas.width = img.naturalWidth;
            canvas.height = img.naturalHeight;
            canvas.getContext('2d').drawImage(img, 0, 0);
            state.baseCanvasImg = img;
            state.baseCanvasSrc = key;
            state.baseCanvas = canvas;
        }
        return state.baseCanvas;
    }

    function composeTemp(container, state) {
        const tempCanvas = container.querySelector('canvas[key="temp"]');
        const drawingCanvas = container.querySelector('canvas[key="drawing"]');
        if (!tempCanvas) {
            return;
        }
        const base = ensureBaseCanvas(container, state);
        if (!base) {
            return;
        }
        const ctx = tempCanvas.getContext('2d');
        const layer = ensurePaintLayer(container, state);
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, tempCanvas.width, tempCanvas.height);
        ctx.drawImage(base, 0, 0, tempCanvas.width, tempCanvas.height);
        if (layer) {
            ctx.drawImage(layer, 0, 0, tempCanvas.width, tempCanvas.height);
        }
        ctx.restore();
        if (drawingCanvas) {
            copyCanvas(tempCanvas, drawingCanvas);
        }
    }

    function snapshotStroke(container, state) {
        const layer = ensurePaintLayer(container, state);
        if (!layer) {
            return;
        }
        let snap = state.strokeStart;
        if (!snap) {
            snap = document.createElement('canvas');
            state.strokeStart = snap;
        }
        if (snap.width !== layer.width) {
            snap.width = layer.width;
        }
        if (snap.height !== layer.height) {
            snap.height = layer.height;
        }
        copyCanvas(layer, snap);
    }

    function paintStroke(container, state, ops, lineWidth, color, opacity, erase) {
        const layer = ensurePaintLayer(container, state);
        if (!layer) {
            return;
        }
        const ctx = layer.getContext('2d');
        const scale = layerScale(container);
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, layer.width, layer.height);
        if (state.strokeStart) {
            ctx.drawImage(state.strokeStart, 0, 0);
        }
        ctx.restore();
        ctx.save();
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        if (erase) {
            ctx.globalCompositeOperation = 'destination-out';
            strokeOps(ctx, ops, lineWidth, '#000000', 1);
            ctx.globalCompositeOperation = 'source-over';
        } else {
            strokeOps(ctx, ops, lineWidth, color, opacity);
        }
        ctx.restore();
        composeTemp(container, state);
    }

    function clearPaintLayer(container, state) {
        const layer = ensurePaintLayer(container, state);
        if (layer) {
            const ctx = layer.getContext('2d');
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, layer.width, layer.height);
            ctx.restore();
        }
        state.hasPendingPaint = false;
    }

    function canvasHasContent(canvas) {
        if (!canvas || canvas.width <= 0 || canvas.height <= 0) {
            return false;
        }
        try {
            const mini = document.createElement('canvas');
            mini.width = 32;
            mini.height = 32;
            const mctx = mini.getContext('2d');
            mctx.drawImage(canvas, 0, 0, 32, 32);
            const data = mctx.getImageData(0, 0, 32, 32).data;
            for (let i = 3; i < data.length; i += 4) {
                if (data[i] > 0) {
                    return true;
                }
            }
        } catch (error) {
            return true;
        }
        return false;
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
        const origDrawImage = maskCtx.drawImage.bind(maskCtx);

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
            scheduleMaskPreview(container, state);
            return result;
        };
        maskCtx.drawImage = function (...args) {
            const result = origDrawImage(...args);
            scheduleMaskPreview(container, state);
            return result;
        };
        maskCtx.stroke = function (...args) {
            if (!state.pointerDown && state.frozenMode) {
                return undefined;
            }
            if (state.pointerDown) {
                state.strokeDirty = true;
            }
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
            } else if (state.pointerDown && state.tool === 'paintErase') {
                kind = {type: 'paintErase', width: activeRadius(state, maskCtx.lineWidth)};
                state.strokeKinds.set(sig, kind);
            } else if (state.pointerDown && state.tool === 'mask') {
                kind = {type: 'mask', width: activeRadius(state, maskCtx.lineWidth)};
                state.strokeKinds.set(sig, kind);
            }

            const width = kind && typeof kind.width === 'number' ? kind.width : null;

            if (kind && kind.type === 'paint') {
                const opacity = typeof kind.opacity === 'number' ? kind.opacity : 1;
                const paintWidth = width != null ? width : maskCtx.lineWidth;
                if (state.pointerDown) {
                    paintStroke(container, state, ops, paintWidth, kind.color, opacity, false);
                }
                return undefined;
            }
            if (kind && kind.type === 'paintErase') {
                const paintWidth = width != null ? width : maskCtx.lineWidth;
                if (state.pointerDown) {
                    paintStroke(container, state, ops, paintWidth, '#000000', 1, true);
                    state.hasPendingPaint = canvasHasContent(state.paintLayer);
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
                scheduleMaskPreview(container, state);
                return result;
            }
            if (kind && kind.type === 'mask' && width != null) {
                const savedWidth = maskCtx.lineWidth;
                maskCtx.lineWidth = width;
                const result = origStroke(...args);
                maskCtx.lineWidth = savedWidth;
                scheduleMaskPreview(container, state);
                return result;
            }
            const fallback = origStroke(...args);
            scheduleMaskPreview(container, state);
            return fallback;
        };
    }

    function activeRadius(state, fallback) {
        if (state.tool === 'erase' && state.eraserRadius != null) {
            return state.eraserRadius;
        }
        if (state.tool === 'paintErase' && state.paintEraseRadius != null) {
            return state.paintEraseRadius;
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
            if ((state.tool === 'paint' || state.tool === 'paintErase') && !state.cropping && !state.eyedropper) {
                snapshotStroke(container, state);
            }
        };
        const up = () => {
            setTimeout(() => {
                if (!state.pointerDown) {
                    return;
                }
                state.pointerDown = false;
                if (state.strokeDirty) {
                    state.strokeDirty = false;
                    composeTemp(container, state);
                    const layer = state.paintLayer;
                    state.hasPendingPaint = !!(layer && canvasHasContent(layer));
                    stampHistory(container, state);
                }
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
            const target = String(state.maskRadius);
            if (input.value !== target) {
                input.value = target;
                input.dispatchEvent(new Event('input', {bubbles: true}));
            }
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
            if (state.tool !== 'erase' && state.tool !== 'paint' && state.tool !== 'paintErase') {
                return;
            }
            const key = state.tool === 'erase' ? 'eraserRadius' : state.tool === 'paintErase' ? 'paintEraseRadius' : 'paintRadius';
            const selector = state.tool === 'erase'
                ? '.paint-all-eraser-radius'
                : state.tool === 'paintErase'
                    ? '.paint-all-paint-erase-radius'
                    : '.paint-all-paint-radius';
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
            state[radiusKey] = 50 * scale;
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
            paintEraseSlider: container.querySelector('.paint-all-paint-erase-radius'),
        };
    }

    const SLIDER_SPANS = {
        erase: '.paint-all-erase',
        paint: '.paint-all-paint',
        paintErase: '.paint-all-paint-erase',
        opacity: '.paint-all-opacity',
        maskOpacity: '.paint-all-mask-opacity',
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
        const maskOpacity = container.querySelector('.paint-all-mask-opacity-button');
        const paintEraser = container.querySelector('.paint-all-paint-erase-button');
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
        if (paintEraser) {
            paintEraser.classList.toggle('is-active', idle && state.tool === 'paintErase');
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
        if (maskOpacity) {
            maskOpacity.classList.toggle('is-active', !!state.sliderOpen.maskOpacity);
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

    function applyMaskColor(container, state, color) {
        state.maskColor = color;
        const swatch = container.querySelector('.mask-all-swatch');
        if (swatch) {
            swatch.style.background = color;
        }
        const colorInput = container.querySelector('.mask-all-color-input');
        if (colorInput && colorInput.value !== color) {
            colorInput.value = color;
        }
        scheduleMaskPreview(container, state);
    }

    function ensureMaskPreview(container) {
        const maskCanvas = container.querySelector('canvas[key="mask"]');
        if (!maskCanvas || !maskCanvas.parentElement) {
            return null;
        }
        let preview = maskCanvas.parentElement.querySelector('canvas.paint-all-mask-preview');
        if (!preview) {
            preview = document.createElement('canvas');
            preview.className = 'paint-all-mask-preview';
            maskCanvas.parentElement.insertBefore(preview, maskCanvas.nextSibling);
        }
        if (preview.width !== maskCanvas.width) {
            preview.width = maskCanvas.width;
        }
        if (preview.height !== maskCanvas.height) {
            preview.height = maskCanvas.height;
        }
        if (preview.style.width !== maskCanvas.style.width) {
            preview.style.width = maskCanvas.style.width;
        }
        if (preview.style.height !== maskCanvas.style.height) {
            preview.style.height = maskCanvas.style.height;
        }
        if (preview.style.zIndex !== maskCanvas.style.zIndex) {
            preview.style.zIndex = maskCanvas.style.zIndex;
        }
        container.classList.add('paint-all-mask-preview-on');
        return preview;
    }

    function renderMaskPreview(container, state) {
        const maskCanvas = container.querySelector('canvas[key="mask"]');
        const preview = ensureMaskPreview(container);
        if (!maskCanvas || !preview) {
            return;
        }
        const ctx = preview.getContext('2d');
        if (!ctx) {
            return;
        }
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, preview.width, preview.height);
        ctx.drawImage(maskCanvas, 0, 0);
        ctx.globalCompositeOperation = 'source-in';
        ctx.fillStyle = state.maskColor;
        ctx.fillRect(0, 0, preview.width, preview.height);
        ctx.restore();
        preview.style.opacity = String(state.maskOpacity / 100);
    }

    function scheduleMaskPreview(container, state) {
        if (state.maskPreviewRaf) {
            return;
        }
        state.maskPreviewRaf = requestAnimationFrame(() => {
            state.maskPreviewRaf = 0;
            renderMaskPreview(container, state);
        });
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
            setSliderOpen(container, state, 'paintErase', tool === 'paintErase');

            const slider = tool === 'erase' ? els.eraserSlider : tool === 'paintErase' ? els.paintEraseSlider : els.paintSlider;
            const radiusKey = tool === 'erase' ? 'eraserRadius' : tool === 'paintErase' ? 'paintEraseRadius' : 'paintRadius';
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
            setSliderOpen(container, state, 'paintErase', false);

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

    function canvasToBlob(canvas) {
        return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    }

    function blobToImage(blob) {
        return new Promise((resolve, reject) => {
            const url = URL.createObjectURL(blob);
            const img = new Image();
            img.onload = () => {
                URL.revokeObjectURL(url);
                resolve(img);
            };
            img.onerror = () => {
                URL.revokeObjectURL(url);
                reject(new Error('History image decode failed'));
            };
            img.src = url;
        });
    }

    function imageToCanvas(img) {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        canvas.getContext('2d').drawImage(img, 0, 0);
        return canvas;
    }

    function updateHistoryButtons(container, state) {
        const hist = state.history;
        const undoBtn = container.querySelector('button[aria-label="Undo"]');
        const redoBtn = container.querySelector('.paint-all-redo-button');
        if (undoBtn) {
            undoBtn.classList.toggle('paint-all-history-off', hist.index <= 0);
        }
        if (redoBtn) {
            redoBtn.classList.toggle('paint-all-history-off', hist.index >= hist.entries.length - 1);
        }
    }

    function resetHistory(container, state) {
        state.historyGen += 1;
        state.history = {entries: [], index: -1};
        state.tempBake = null;
        state.baseCanvas = null;
        state.baseCanvasImg = null;
        state.baseCanvasSrc = null;
        state.baseBlob = null;
        state.baseBlobImg = null;
        state.baseBlobSrc = null;
        state.historyChain = Promise.resolve();
        updateHistoryButtons(container, state);
    }

    function stampHistory(container, state) {
        const gen = state.historyGen;
        state.historyChain = state.historyChain
            .then(() => doStampHistory(container, state, gen))
            .catch((error) => console.error('History save failed:', error));
        return state.historyChain;
    }

    async function doStampHistory(container, state, gen) {
        if (gen !== state.historyGen || state.baking || state.historyBusy) {
            return;
        }
        const img = container.querySelector('img.absolute-img');
        const maskCanvas = container.querySelector('canvas[key="mask"]');
        if (!img || !maskCanvas) {
            return;
        }
        if (!img.complete || img.naturalWidth <= 0) {
            await new Promise((resolve) => {
                img.addEventListener('load', resolve, {once: true});
                setTimeout(resolve, 2000);
            });
        }
        if (gen !== state.historyGen || state.historyBusy || !img.complete || img.naturalWidth <= 0) {
            return;
        }
        const key = imgKey(img);
        let baseBlob = state.baseBlob;
        if (state.baseBlobImg !== img || state.baseBlobSrc !== key || !baseBlob) {
            baseBlob = await canvasToBlob(imageToCanvas(img));
        }
        const layer = state.paintLayer;
        const paintBlob = layer && canvasHasContent(layer) ? await canvasToBlob(layer) : null;
        const maskBlob = canvasHasContent(maskCanvas) ? await canvasToBlob(maskCanvas) : null;
        if (gen !== state.historyGen || state.historyBusy) {
            return;
        }
        state.baseBlob = baseBlob;
        state.baseBlobImg = img;
        state.baseBlobSrc = key;
        const hist = state.history;
        hist.entries = hist.entries.slice(0, hist.index + 1);
        hist.entries.push({base: baseBlob, paint: paintBlob, mask: maskBlob});
        while (hist.entries.length > 100) {
            hist.entries.shift();
        }
        hist.index = hist.entries.length - 1;
        updateHistoryButtons(container, state);
    }

    function refreshMaskNative(container, state) {
        const undoBtn = container.querySelector('button[aria-label="Undo"]');
        if (!undoBtn) {
            return;
        }
        state.internalUndo = true;
        state.frozenMode = true;
        try {
            undoBtn.click();
        } finally {
            state.internalUndo = false;
            state.frozenMode = false;
        }
    }

    function setPaintFromCanvas(container, state, source) {
        const layer = ensurePaintLayer(container, state);
        if (!layer) {
            return;
        }
        const ctx = layer.getContext('2d');
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, layer.width, layer.height);
        if (source) {
            ctx.drawImage(source, 0, 0, layer.width, layer.height);
        }
        ctx.restore();
    }

    async function restoreEntry(container, state, entry, prevBase) {
        const maskImg = entry.mask ? await blobToImage(entry.mask) : null;
        const baseChanged = entry.base !== prevBase;
        state.frozenMask = maskImg;
        if (baseChanged) {
            state.baking = true;
            try {
                await swapImageBlob(container, state, entry.base, maskImg);
            } finally {
                state.baking = false;
            }
            const newImg = container.querySelector('img.absolute-img');
            state.baseCanvas = null;
            state.baseCanvasImg = null;
            state.baseCanvasSrc = null;
            state.baseBlob = entry.base;
            state.baseBlobImg = newImg;
            state.baseBlobSrc = imgKey(newImg);
        } else {
            state.frozenMask = maskImg;
            refreshMaskNative(container, state);
        }
        const paintCanvas = entry.paint ? imageToCanvas(await blobToImage(entry.paint)) : null;
        setPaintFromCanvas(container, state, paintCanvas);
        state.hasPendingPaint = !!paintCanvas;
        state.strokeKinds.clear();
        state.strokeDirty = false;
        composeTemp(container, state);
    }

    async function historyStep(container, state, dir) {
        if (state.baking || state.historyBusy) {
            return;
        }
        const hist = state.history;
        const next = hist.index + dir;
        if (next < 0 || next >= hist.entries.length) {
            return;
        }
        cancelEyedropper(container, state);
        if (state.cropping) {
            exitCrop(container, state);
        }
        state.historyBusy = true;
        try {
            await state.historyChain;
            const prev = hist.entries[hist.index];
            const entry = hist.entries[next];
            hist.index = next;
            await restoreEntry(container, state, entry, prev ? prev.base : null);
            layoutToolGaps(container);
        } catch (error) {
            console.error('History step failed:', error);
        } finally {
            state.historyBusy = false;
            updateHistoryButtons(container, state);
            updateToolHighlight(container, state);
        }
    }

    function clearMaskOnly(container, state) {
        if (state.baking || state.historyBusy) {
            return;
        }
        cancelEyedropper(container, state);
        if (state.cropping) {
            exitCrop(container, state);
        }
        state.frozenMask = null;
        refreshMaskNative(container, state);
        state.strokeKinds.clear();
        composeTemp(container, state);
        stampHistory(container, state);
    }

    function clearPaintOnly(container, state) {
        if (state.baking || state.historyBusy) {
            return;
        }
        cancelEyedropper(container, state);
        if (state.cropping) {
            exitCrop(container, state);
        }
        clearPaintLayer(container, state);
        composeTemp(container, state);
        stampHistory(container, state);
    }

    async function bakePaint(container, state, temporary = false) {
        if (state.baking) {
            return false;
        }
        const tempCanvas = container.querySelector('canvas[key="temp"]');
        const maskCanvas = container.querySelector('canvas[key="mask"]');
        if (!tempCanvas || !maskCanvas) {
            return false;
        }
        composeTemp(container, state);

        let saved = null;
        if (temporary) {
            const base = ensureBaseCanvas(container, state);
            const img = container.querySelector('img.absolute-img');
            const layer = state.paintLayer;
            const baseKey = imgKey(img);
            let baseBlob = state.baseBlob;
            if (!base || !baseBlob || state.baseBlobImg !== img || state.baseBlobSrc !== baseKey) {
                baseBlob = base ? await canvasToBlob(base) : null;
            }
            if (base && baseBlob) {
                saved = {
                    baseBlob: baseBlob,
                    paintCanvas: layer ? cloneCanvas(layer) : null,
                };
            }
        }

        state.baking = true;
        let ok = false;
        try {

            const out = document.createElement('canvas');
            out.width = maskCanvas.width;
            out.height = maskCanvas.height;
            out.getContext('2d').drawImage(tempCanvas, 0, 0, out.width, out.height);

            const frozen = await loadMaskImage(maskCanvas.toDataURL('image/png'));
            state.frozenMask = frozen;

            await swapImage(container, state, out, frozen);
            ok = true;
            return true;
        } catch (error) {
            console.error('Bake paint failed:', error);
            return false;
        } finally {
            state.baking = false;
            if (ok) {
                clearPaintLayer(container, state);
                composeTemp(container, state);
                if (saved) {
                    state.tempBake = saved;
                } else {
                    stampHistory(container, state);
                }
            }
        }
    }

    async function revertTempBake(container, state) {
        const saved = state.tempBake;
        if (!saved) {
            return;
        }
        state.tempBake = null;
        cancelEyedropper(container, state);
        const maskCanvas = container.querySelector('canvas[key="mask"]');
        state.baking = true;
        try {
            const frozen = maskCanvas ? await loadMaskImage(maskCanvas.toDataURL('image/png')) : null;
            state.frozenMask = frozen;
            await swapImageBlob(container, state, saved.baseBlob, frozen);
            const newImg = container.querySelector('img.absolute-img');
            state.baseCanvas = null;
            state.baseCanvasImg = null;
            state.baseCanvasSrc = null;
            state.baseBlob = saved.baseBlob;
            state.baseBlobImg = newImg;
            state.baseBlobSrc = imgKey(newImg);
            const layer = ensurePaintLayer(container, state);
            if (layer) {
                const ctx = layer.getContext('2d');
                ctx.save();
                ctx.setTransform(1, 0, 0, 1, 0, 0);
                ctx.clearRect(0, 0, layer.width, layer.height);
                if (saved.paintCanvas) {
                    ctx.drawImage(saved.paintCanvas, 0, 0, layer.width, layer.height);
                }
                ctx.restore();
            }
            state.hasPendingPaint = !!(layer && canvasHasContent(layer));
            state.strokeKinds.clear();
            state.strokeDirty = false;
            composeTemp(container, state);
        } catch (error) {
            console.error('Revert bake failed:', error);
        } finally {
            state.baking = false;
            updateToolHighlight(container, state);
        }
    }

    async function swapImage(container, state, outCanvas, frozen) {
        const blob = await new Promise((resolve) => outCanvas.toBlob(resolve, 'image/png'));
        if (!blob) {
            throw new Error('Image could not be made');
        }
        return swapImageBlob(container, state, blob, frozen);
    }

    async function swapImageBlob(container, state, blob, frozen) {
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
        if (newMaskCtx && frozen) {
            try {
                newMaskCtx.drawImage(frozen, 0, 0, newMask.width, newMask.height);
            } catch (error) {
                console.error('Mask restore failed:', error);
            }
        }
        await wait(260);

        state.strokeKinds.clear();
        state.hasPendingPaint = false;
        state.sliderOpen = {erase: false, paint: false, opacity: false, maskOpacity: false};
        const undoButton = container.querySelector('button[aria-label="Undo"]');
        state.internalUndo = true;
        state.frozenMode = true;
        try {
            if (undoButton) {
                undoButton.click();
            }
        } finally {
            state.internalUndo = false;
            state.frozenMode = false;
        }
        await wait(120);

        state.lastImgEl = container.querySelector('img.absolute-img');
        state.lastImgSrc = imgKey(state.lastImgEl);
        injectPaintAllButton();
    }

    async function runBake(container, state, temporary = false) {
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
        return bakePaint(container, state, temporary);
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
        let ok = false;
        try {
            const frozen = await loadMaskImage(maskOut.toDataURL('image/png'));
            state.frozenMask = frozen;
            state.hasPendingPaint = false;
            state.strokeKinds.clear();
            await swapImage(container, state, out, frozen);
            ok = true;
        } catch (error) {
            console.error('Crop failed:', error);
        } finally {
            state.baking = false;
            if (ok) {
                clearPaintLayer(container, state);
                composeTemp(container, state);
                stampHistory(container, state);
            }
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

    function restorePreservedMask(container, state, snapshot, maskCanvas) {
        if (!snapshot || !maskCanvas || !canvasHasContent(snapshot)) {
            return;
        }
        const ctx = maskCanvas.getContext('2d');
        if (!ctx) {
            return;
        }
        const frozen = new Image();
        state.frozenMask = frozen;
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
        ctx.drawImage(snapshot, 0, 0, maskCanvas.width, maskCanvas.height);
        ctx.restore();
        frozen.onload = () => {
            if (state.frozenMask !== frozen) {
                return;
            }
            const current = container.querySelector('canvas[key="mask"]');
            if (!current || canvasHasContent(current)) {
                return;
            }
            const currentCtx = current.getContext('2d');
            if (!currentCtx) {
                return;
            }
            currentCtx.save();
            currentCtx.setTransform(1, 0, 0, 1, 0, 0);
            currentCtx.drawImage(frozen, 0, 0, current.width, current.height);
            currentCtx.restore();
            scheduleMaskPreview(container, state);
        };
        frozen.src = snapshot.toDataURL('image/png');
        scheduleMaskPreview(container, state);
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
        const imgSrc = imgKey(imgEl);
        if (imgEl && imgSrc !== state.lastImgSrc && !state.baking) {
            const keepMask = Date.now() <= state.keepMaskUntil;
            const snapshot = state.keepMaskCanvas;
            state.keepMaskUntil = 0;
            state.keepMaskCanvas = null;
            if (keepMask) {
                const maskCanvas = container.querySelector('canvas[key="mask"]');
                restorePreservedMask(container, state, snapshot, maskCanvas);
            } else if (state.lastImgSrc != null) {
                hardResetState(state);
                const maskCanvas = container.querySelector('canvas[key="mask"]');
                if (maskCanvas) {
                    maskCanvas.getContext('2d').clearRect(0, 0, maskCanvas.width, maskCanvas.height);
                }
            }
            clearPaintLayer(container, state);
            resetHistory(container, state);
            composeTemp(container, state);
            stampHistory(container, state);
        }
        if (imgEl) {
            state.lastImgEl = imgEl;
            state.lastImgSrc = imgSrc;
        }

        if (state.maskRadius == null) {
            const maskCanvas = container.querySelector('canvas[key="mask"]');
            const interfaceCanvas = container.querySelector('canvas[key="interface"]');
            const layoutWidth = interfaceCanvas ? (interfaceCanvas.offsetWidth || interfaceCanvas.getBoundingClientRect().width) : 0;
            if (maskCanvas && layoutWidth > 0) {
                state.maskRadius = 50 * (maskCanvas.width / layoutWidth);
            }
        }
        if (nativeInput && state.tool === 'mask' && state.maskRadius != null) {
            const target = String(state.maskRadius);
            if (nativeInput.value !== target) {
                nativeInput.value = target;
                nativeInput.dispatchEvent(new Event('input', {bubbles: true}));
            }
        }

        if (!container.__paintAllResetHooked) {
            container.__paintAllResetHooked = true;
            container.addEventListener('click', (event) => {
                const target = event.target instanceof Element
                    ? event.target.closest('button[aria-label="Clear"], button[aria-label="Remove Image"], button[aria-label="Undo"]')
                    : null;
                if (!target) {
                    return;
                }
                const label = target.getAttribute('aria-label');
                const st = getState(container);
                if (label === 'Undo') {
                    if (st.internalUndo || st.historyBusy || st.baking) {
                        return;
                    }
                    event.preventDefault();
                    event.stopImmediatePropagation();
                    historyStep(container, st, -1);
                    return;
                }
                if (st.baking || st.historyBusy) {
                    return;
                }
                if (st.cropping) {
                    exitCrop(container, st);
                }
                cancelEyedropper(container, st);
                if (label === 'Remove Image') {
                    hardResetState(st);
                    clearPaintLayer(container, st);
                    resetHistory(container, st);
                    st.lastImgEl = null;
                    st.lastImgSrc = null;
                }
            }, true);
        }

        const nativeClear = container.querySelector('button[aria-label="Clear"]');
        if (nativeClear) {
            nativeClear.classList.add('paint-all-native-clear');
        }
        const nativeUndo = container.querySelector('button[aria-label="Undo"]');
        if (nativeUndo && !container.querySelector('.paint-all-redo-button')) {
            const redo = cloneBrushButton(nativeUndo, 'paint-all-redo-button', 'Redo');
            redo.button.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                historyStep(container, state, 1);
            });
            nativeUndo.parentElement.insertBefore(redo.button, nativeUndo.nextSibling);
        }

        if (!settingsWrap.querySelector('.paint-all-button')) {
            const span = document.createElement('span');
            span.className = 'paint-all';

            const made = cloneBrushButton(brushButton, 'paint-all-button', 'Fill Mask');
            const button = made.button;
            if (made.icon) {
                made.icon.innerHTML = '';
                const text = document.createElement('span');
                text.textContent = 'FILL';
                made.icon.appendChild(text);
            } else {
                button.textContent = 'FILL';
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

        if (!settingsWrap.querySelector('.paint-all-clear-button')) {
            const span = document.createElement('span');
            span.className = 'paint-all-clear';
            const made = cloneBrushButton(brushButton, 'paint-all-clear-button', 'Clear Mask');
            const button = made.button;
            if (made.icon) {
                made.icon.innerHTML = '';
                const text = document.createElement('span');
                text.textContent = 'CLR';
                made.icon.appendChild(text);
            } else {
                button.textContent = 'CLR';
            }
            button.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                clearMaskOnly(container, state);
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

        if (!settingsWrap.querySelector('.paint-all-mask-opacity-button')) {
            const span = document.createElement('span');
            span.className = 'paint-all-mask-opacity';

            const made = cloneBrushButton(brushButton, 'paint-all-mask-opacity-button', 'Mask Opacity');
            const button = made.button;
            if (made.icon) {
                made.icon.innerHTML = OPACITY_SVG;
            }

            const slider = document.createElement('input');
            slider.type = 'range';
            slider.min = '0';
            slider.max = '100';
            slider.step = '0.5';
            slider.value = String(state.maskOpacity);
            slider.className = 'paint-all-mask-opacity-slider';
            slider.setAttribute('aria-label', 'Mask opacity');
            slider.addEventListener('input', () => {
                state.maskOpacity = Number(slider.value);
                scheduleMaskPreview(container, state);
            });

            button.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                setSliderOpen(container, state, 'maskOpacity', !state.sliderOpen.maskOpacity);
            });

            span.appendChild(button);
            span.appendChild(slider);
            settingsWrap.appendChild(span);
        }

        if (!settingsWrap.querySelector('.paint-all-mask-color-button')) {
            const span = document.createElement('span');
            span.className = 'paint-all-mask-color';

            const made = cloneBrushButton(brushButton, 'paint-all-mask-color-button', 'Mask Color');
            const button = made.button;
            if (made.icon) {
                made.icon.innerHTML = '<span class="mask-all-swatch"></span>';
            }

            const colorInput = document.createElement('input');
            colorInput.type = 'color';
            colorInput.className = 'mask-all-color-input';
            colorInput.setAttribute('aria-label', 'Mask color value');
            colorInput.value = state.maskColor;
            colorInput.addEventListener('input', () => {
                applyMaskColor(container, state, colorInput.value);
            });

            button.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                colorInput.click();
            });

            span.appendChild(button);
            span.appendChild(colorInput);
            settingsWrap.appendChild(span);

            const swatch = span.querySelector('.mask-all-swatch');
            if (swatch) {
                swatch.style.background = state.maskColor;
            }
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

        if (!settingsWrap.querySelector('.paint-all-paint-erase-button')) {
            const span = document.createElement('span');
            span.className = 'paint-all-paint-erase';
            const made = cloneBrushButton(brushButton, 'paint-all-paint-erase-button', 'Paint Eraser');
            const button = made.button;
            if (made.icon) {
                made.icon.innerHTML = ERASER_SVG;
            }

            const slider = document.createElement('input');
            slider.type = 'range';
            slider.className = 'paint-all-paint-erase-radius';
            slider.setAttribute('aria-label', 'Paint eraser radius');
            slider.addEventListener('input', () => {
                state.paintEraseRadius = Number(slider.value);
                if (state.tool !== 'paintErase') {
                    return;
                }
                const wrap = brushButton.closest('.wrap');
                if (wrap) {
                    setBrushInputValue(wrap, state.paintEraseRadius);
                }
            });

            button.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                if (state.baking || state.historyBusy) {
                    return;
                }
                if (state.tool === 'paintErase' && !state.eyedropper) {
                    setSliderOpen(container, state, 'paintErase', !state.sliderOpen.paintErase);
                    return;
                }
                if (button.dataset.busy) {
                    return;
                }
                button.dataset.busy = '1';
                setTool(container, state, 'paintErase')
                    .catch((error) => console.error('Paint eraser toggle failed:', error))
                    .finally(() => {
                        delete button.dataset.busy;
                    });
            });

            span.appendChild(button);
            span.appendChild(slider);
            settingsWrap.appendChild(span);
        }

        if (!settingsWrap.querySelector('.paint-all-paint-clear-button')) {
            const span = document.createElement('span');
            span.className = 'paint-all-paint-clear';
            const made = cloneBrushButton(brushButton, 'paint-all-paint-clear-button', 'Clear Paint');
            const button = made.button;
            if (made.icon) {
                made.icon.innerHTML = '';
                const text = document.createElement('span');
                text.textContent = 'CLR';
                made.icon.appendChild(text);
            } else {
                button.textContent = 'CLR';
            }
            button.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                clearPaintOnly(container, state);
            });
            span.appendChild(button);
            settingsWrap.appendChild(span);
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

        const eraserSpan = settingsWrap.querySelector('.paint-all-erase');
        const clearSpan = settingsWrap.querySelector('.paint-all-clear');
        if (eraserSpan && clearSpan && (clearSpan.compareDocumentPosition(eraserSpan) & Node.DOCUMENT_POSITION_FOLLOWING)) {
            settingsWrap.insertBefore(eraserSpan, clearSpan);
        }

        const brushAnchor = brushButton.closest('.brush') || brushButton;
        const maskOpacitySpan = settingsWrap.querySelector('.paint-all-mask-opacity');
        const maskColorSpan = settingsWrap.querySelector('.paint-all-mask-color');
        if (brushAnchor.parentElement === settingsWrap) {
            if (maskOpacitySpan && maskOpacitySpan.parentElement === settingsWrap && brushAnchor.nextElementSibling !== maskOpacitySpan) {
                settingsWrap.insertBefore(maskOpacitySpan, brushAnchor.nextSibling);
            }
            if (maskColorSpan && maskColorSpan.parentElement === settingsWrap && maskOpacitySpan && maskOpacitySpan.nextElementSibling !== maskColorSpan) {
                settingsWrap.insertBefore(maskColorSpan, maskOpacitySpan.nextSibling);
            }
        }

        scheduleMaskPreview(container, state);
        layoutToolGaps(container);
        updateToolHighlight(container, state);
        updateHistoryButtons(container, state);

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
        const isPaintErase = tool === 'paintErase';
        const isPaint = tool === 'paint' || isPaintErase;
        const key = tool === 'erase' ? 'eraserRadius' : isPaintErase ? 'paintEraseRadius' : isPaint ? 'paintRadius' : 'maskRadius';
        const slider = tool === 'erase'
            ? container.querySelector('.paint-all-eraser-radius')
            : isPaintErase
                ? container.querySelector('.paint-all-paint-erase-radius')
                : isPaint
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
            value = nativeInput ? Number(nativeInput.value) : 50 * (max / MAX_BRUSH);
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
            ? event.target.closest('button[id$="_send_to_inpaint"], #inpaint_tab')
            : null;
        if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true') {
            return;
        }
        const app = gradioApp();
        const container = app ? app.querySelector(SKETCH_SELECTOR) : null;
        if (!container) {
            return;
        }
        const state = getState(container);
        const maskCanvas = container.querySelector('canvas[key="mask"]');
        state.keepMaskCanvas = maskCanvas ? cloneCanvas(maskCanvas) : null;
        state.keepMaskUntil = Date.now() + 15000;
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
        runBake(container, state, true)
            .then(() => {
                finish();
                if (state.tempBake) {
                    state.baking = true;
                    setTimeout(() => {
                        revertTempBake(container, state).catch((error) => {
                            console.error('Revert bake failed:', error);
                            state.baking = false;
                        });
                    }, 500);
                }
            })
            .catch((error) => {
                console.error('Bake before Generate failed:', error);
                finish();
            });
    }, true);

    document.addEventListener('keydown', (event) => {
        if (!(event.ctrlKey || event.metaKey) || event.altKey) {
            return;
        }
        const key = event.key.toLowerCase();
        const isUndo = key === 'z' && !event.shiftKey;
        const isRedo = key === 'y' || (key === 'z' && event.shiftKey);
        if (!isUndo && !isRedo) {
            return;
        }
        const target = event.target;
        if (target instanceof Element) {
            const tag = target.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
                return;
            }
        }
        const container = visibleSketchContainer();
        if (!container) {
            return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        const state = getState(container);
        historyStep(container, state, isRedo ? 1 : -1);
    }, true);

    onUiLoaded(injectPaintAllButton);
    onAfterUiUpdate(injectPaintAllButton);
})();
