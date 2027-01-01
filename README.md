# Inpaint Toolbox
![Inpaint Toolbox](inpaint-toolbox.png)
An extension for Automatic1111 Stable Diffusion WebUI. It adds tools to the Inpaint tab mask editor (`#img2maskimg`). All code is in `javascript/inpaint-toolbox.js` and `style.css`. No WebUI or Gradio files are changed.

## Requirements

- **WebUI/Gradio version:** built for and tested on Automatic1111 WebUI **v1.10.1** with **Gradio 3.41.2**. It may also work on other WebUI versions with Gradio 3.41.2 (1.6 - 1.9 series). The code uses Gradio 3.41.2 canvas names, CSS classes and button labels (`Use brush`, `Undo`, `Clear`, `Remove Image`). It will probably not work on WebUI versions with Gradio 4.
- **Browser:** a current Chrome or Edge. The layout uses CSS `:has()`.
- **Canvas Hotkeys settings:** the default settings of the built-in "Canvas Zoom and Pan" extension work as-is:
  - Ctrl + wheel = brush size
  - Alt + wheel = zoom
  - Q = smaller brush, W = bigger brush (or `Settings > Canvas Hotkeys`)

  The extension reads these keys from the WebUI settings. If you change them, the extension follows them.
- No Python dependencies. No extra install steps.

## Install

1. Copy the folder `inpaint-toolbox` (or `inpaint-toolbox-main`) into `stable-diffusion-webui/extensions/`.
2. Restart the WebUI. The WebUI scans the `extensions` folder only at startup.
3. Reload the browser page and open the Inpaint tab.
4. If the extension does not show in the Extensions tab, enable it there and restart.

## Tools

The buttons use the same button shape and size as Gradio's default buttons.

- **Undo / Redo:** steps back and forward through the full history.
- **Close (Remove Image):** Gradio's remove button. It clears the image and the mask.
- **Mask Brush:** Gradio's normal mask brush. Click it to go back to mask mode.
- **Mask Opacity:** sets how strong the mask preview looks, 0 to 100 (default 52.5). Click again to open or close its slider. It is a preview only: the mask sent to the WebUI stays fully opaque.
- **Mask Color:** opens a color picker for the mask preview. It is a preview only: the mask sent to the WebUI and the mask in the history do not change.
- **FILL:** paints the full image into the mask with one stroke.
- **Eraser (Mask Eraser):** erases mask paint. Click again to open or close its own size slider. The tool stays active.
- **CLR (Clear Mask):** clears the whole mask. It does not touch unbaked paint.
- **Paint:** paints real colors on the image (not the mask). Click again to open or close its own size slider. The tool stays active.
- **Opacity:** sets the paint opacity, 0 to 100.
- **Color swatch:** opens a color picker. It holds the paint color.
- **Eyedropper:** click the button, then click the image to take its color. The color goes to Paint Color. Turns off after one pick.
- **Alt + Paint Brush:** like Photoshop. Hold Alt while the Paint Brush is on and the pointer is over the image. The cursor becomes the eyedropper and the brush ring hides. Click to take a color. Release Alt to paint again.
- **Paint Eraser:** erases paint that is not baked yet. It does not change the mask. Click again to open or close its own size slider. The tool stays active.
- **CLR (Clear Paint):** clears all unbaked paint. It does not change the mask.
- **Bake:** moves painted colors into the image itself and keeps the mask.
- **Crop:** drag a box on the image, then use Apply or Cancel.

**Generate** bakes your paint for the request only. After a short delay the editor goes back to the original image with your paint still unbaked, so you can keep painting or erase paint. The mask and history stay as they were. A full Bake (the Bake button) still bakes for good.

## Extra features (quality of life)

- **Bigger brush sizes:** up to 6x Gradio's normal limit (450 screen pixels radius). This applies to all tools and to the native mask slider. Slider steps are 0.5 image pixels.
- **Brush ring:** a thin ring with a soft glow, drawn on a full-screen overlay at screen resolution. Its color adapts to light and dark images. It is hidden while the eyedropper, Alt picking or crop is on.
- **Edge painting:** strokes keep going when the pointer leaves the image but stays within the brush radius. This makes it easy to paint mask right to the image edge.
- **Hotkey size steps:** one wheel notch or key press changes the size by 1 image pixel. A second one within 100 ms uses a fast step: 1% of the full size range while the brush is below 25% of the maximum size, then 3% above that. Same for Q/W keys.
- **Slider toggle:** a second click on Eraser, Paint or Paint Eraser closes its slider. The tool stays on.
- **Tool highlight:** the active tool has an outline, so you always see which mode you are in.
- **Bigger, centered buttons:** toolbar buttons are larger, and the native brush size slider is centered.
- **Tooltips:** each added button has a short text hint.
- **Full history:** Undo and Redo cover every step: mask strokes, paint, erases, FILL, both CLR buttons, Bake and Crop. History is kept until the image is removed or the page is closed. Undo after Bake or Crop puts the old image back. Snapshots stay in browser memory only (no files are written to the outputs folder) and the newest 100 steps are kept. Keyboard: Ctrl+Z undoes, Ctrl+Y or Ctrl+Shift+Z redoes.

## Notes for maintainers

- Gradio's mask editor draws every mask stroke with `ctx.mask.stroke()` and keeps the stroke list for Undo and redraws. This script patches `ctx.mask` so eraser strokes use `destination-out` and paint strokes are drawn on the image canvas. Strokes are matched to their saved paths, so Undo and redraws keep the right order.
- Gradio cannot send an edited image and a mask together. Paint stays on the canvas until Bake. Bake removes the image, uploads the painted image again through the image input, saves the mask pixels and draws them again, then sends a mask refresh with both values.
- Gradio's brush slider recenters the brush on any slider input event. The hotkey code changes the size without firing a native input event, to prevent the ring from jumping to the center.
- Internal CSS class names and state keys use the old name `paint-all`. This is only an internal name and has no effect on behavior.
- The extension folder name can be anything, such as `inpaint-toolbox` or `inpaint-toolbox-main`. The WebUI loads `javascript/*.js` and `style.css` from every folder in `extensions/`. The folder name only becomes the extension name in the Extensions tab and in the disabled extensions list.
