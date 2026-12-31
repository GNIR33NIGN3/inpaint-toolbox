# Inpaint Toolbox
![Inpaint Toolbox Screenshot](inpaint-toolbox.png)
An extension for Automatic1111 Stable Diffusion WebUI. It adds tools to the Inpaint tab mask editor (`#img2maskimg`). All code is in `javascript/inpaint-toolbox.js` and `style.css`. No WebUI or Gradio files are changed.

## Requirements

- **WebUI/Gradio version:** built for Automatic1111 WebUI with **Gradio 3.41.2** (WebUI 1.6 - 1.9 series). The code uses Gradio 3.41.2 canvas names, CSS classes and button labels (`Use brush`, `Undo`, `Clear`, `Remove Image`). It will probably not work on WebUI versions with Gradio 4.
- **Browser:** a current Chrome or Edge. The layout uses CSS `:has()`.
- **Canvas Hotkeys settings:** the default settings of the built-in "Canvas Zoom and Pan" extension work as-is:
  - Ctrl + wheel = brush size
  - Alt + wheel = zoom
  - Q = smaller brush, W = bigger brush (or `Settings > Canvas Hotkeys`)

  The extension reads these keys from the WebUI settings. If you change them, the extension follows them.
- No Python dependencies. No extra install steps.

## Install

1. Copy the folder `inpaint-toolbox` into `stable-diffusion-webui/extensions/`.
2. Restart the WebUI. The WebUI scans the `extensions` folder only at startup.
3. Reload the browser page and open the Inpaint tab.
4. If the extension does not show in the Extensions tab, enable it there and restart.

## Tools

The buttons are added next to Gradio's own "Mask Brush" button. They use the same button shape and size.

- **ALL (Mask All):** paints the full image into the mask with one stroke.
- **Eraser:** erases mask paint. Click again to open or close its own size slider. The tool stays active.
- **Paint:** paints real colors on the image (not the mask). Click again to open or close its own size slider. The tool stays active.
- **Opacity:** sets the paint opacity, 0 to 100.
- **Color swatch:** opens a color picker. It holds the paint color.
- **Eyedropper:** click the button, then click the image to take its color. The color goes to Paint Color. Turns off after one pick.
- **Alt + Paint Brush:** like Photoshop. Hold Alt while the Paint Brush is on and the pointer is over the image. The cursor becomes the eyedropper and the brush ring hides. Click to take a color. Release Alt to paint again.
- **Bake:** moves painted colors into the image itself and keeps the mask.
- **Crop:** drag a box on the image, then use Apply or Cancel.
- **Mask Brush:** Gradio's normal mask brush. Click it to go back to mask mode.

**Generate** also bakes first, so no paint is lost when you generate.

## Extra features (quality of life)

- **Bigger brush sizes:** up to 6x Gradio's normal limit (450 screen pixels radius). This applies to all tools and to the native mask slider. Slider steps are 0.5 image pixels.
- **Brush ring:** a thin ring with a soft glow, drawn on a full-screen overlay at screen resolution. Its color adapts to light and dark images. It is hidden while the eyedropper, Alt picking or crop is on.
- **Edge painting:** strokes keep going when the pointer leaves the image but stays within the brush radius. This makes it easy to paint mask right to the image edge.
- **Hotkey size steps:** one wheel notch or key press changes the size by 1 image pixel. A second one within 100 ms uses a fast step: 1% of the full size range while the brush is below 25% of the maximum size, then 3% above that. Same for Q/W keys.
- **Slider toggle:** a second click on Eraser or Paint closes its slider. The tool stays on.
- **Tool highlight:** the active tool has an outline, so you always see which mode you are in.
- **Bigger, centered buttons:** toolbar buttons are larger, and the native brush size slider is centered.
- **Tooltips:** each added button has a short text hint.

## Notes for maintainers

- Gradio's mask editor draws every mask stroke with `ctx.mask.stroke()` and keeps the stroke list for Undo and redraws. This script patches `ctx.mask` so eraser strokes use `destination-out` and paint strokes are drawn on the image canvas. Strokes are matched to their saved paths, so Undo and redraws keep the right order.
- Gradio cannot send an edited image and a mask together. Paint stays on the canvas until Bake. Bake removes the image, uploads the painted image again through the image input, saves the mask pixels and draws them again, then sends a mask refresh with both values.
- Gradio's brush slider recenters the brush on any slider input event. The hotkey code changes the size without firing a native input event, to prevent the ring from jumping to the center.
- Internal CSS class names and state keys use the old name `paint-all`. This is only an internal name and has no effect on behavior.
- The extension folder must be named `inpaint-toolbox`: the WebUI takes the extension name from the folder name.
