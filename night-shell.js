"use strict";

const finePointer = matchMedia("(min-width: 861px) and (hover: hover) and (pointer: fine)");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

function preparePhoto(image) {
  const photo = document.createElement("canvas");
  photo.width = image.naturalWidth;
  photo.height = image.naturalHeight;
  const context = photo.getContext("2d", { willReadFrequently: true });
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, photo.width, photo.height);

  for (let i = 0; i < pixels.data.length; i += 4) {
    const luminance = pixels.data[i] * 0.2126
      + pixels.data[i + 1] * 0.7152
      + pixels.data[i + 2] * 0.0722;
    const value = (luminance - 127.5) * 1.22 + 127.5;
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value;
  }

  context.putImageData(pixels, 0, 0);
  return photo;
}

function setupLantern(frame) {
  const canvas = frame.querySelector(".night-canvas");
  const image = frame.querySelector(".plate img");
  const ring = frame.querySelector(".night-ring");
  const context = canvas.getContext("2d");
  if (!context) return;

  const columns = 58;
  const rows = 34;
  const radius = 235;
  const pressedRadius = 340;
  const repR = 165;
  const brush = document.createElement("canvas");
  const brushContext = brush.getContext("2d");
  const sample = document.createElement("canvas");
  sample.width = columns;
  sample.height = rows;
  const sampleContext = sample.getContext("2d", { willReadFrequently: true });
  if (!brushContext || !sampleContext) return;
  sampleContext.imageSmoothingQuality = "high";

  const lumMap = new Float32Array(columns * rows);
  const offsetsX = new Float32Array(lumMap.length);
  const offsetsY = new Float32Array(lumMap.length);
  const velocitiesX = new Float32Array(lumMap.length);
  const velocitiesY = new Float32Array(lumMap.length);
  let photoRequest;
  let photo;
  let scene;
  let pointer;
  let light;
  let painted;
  let animation = 0;

  function ease(value, target, threshold) {
    return Math.abs(value - target) < threshold ? target : value + (target - value) * 0.13;
  }

  function clearLight() {
    if (!painted) return;
    const { x, y, extent } = painted;
    context.clearRect(x - extent, y - extent, extent * 2, extent * 2);
    painted = null;
  }

  function drawPhoto(x, y, r, dimAmt) {
    const { bounds, photoX, photoY, scale, dpr } = scene;
    const parX = (x / bounds.width - 0.5) * -16;
    const parY = (y / bounds.height - 0.5) * -10;
    const side = r * 2;

    // Mask just the part of the full-resolution photo inside the light.
    brushContext.globalCompositeOperation = "source-over";
    brushContext.clearRect(0, 0, side, side);
    brushContext.drawImage(
      photo,
      (x - r - photoX - parX) / scale, (y - r - photoY - parY) / scale,
      side / scale, side / scale,
      0, 0, side, side,
    );
    const mask = brushContext.createRadialGradient(r, r, 0, r, r, r);
    mask.addColorStop(0, "rgba(0, 0, 0, 1)");
    mask.addColorStop(0.5, "rgba(0, 0, 0, 0.74)");
    mask.addColorStop(0.84, "rgba(0, 0, 0, 0.14)");
    mask.addColorStop(1, "rgba(0, 0, 0, 0)");
    brushContext.globalCompositeOperation = "destination-in";
    brushContext.fillStyle = mask;
    brushContext.fillRect(0, 0, side, side);

    context.globalAlpha = 0.88 - dimAmt * 0.48;
    context.drawImage(brush, 0, 0, side * dpr, side * dpr, x - r, y - r, side, side);
  }

  function drawDots(x, y, r, dimAmt) {
    const { bounds } = scene;
    const stepX = bounds.width / columns;
    const stepY = bounds.height / rows;
    const range = r * 1.15;
    const dimScale = 1 - dimAmt * 0.42;
    let moving = false;

    for (let row = 0; row < rows; row++) {
      const anchorY = (row + 0.5) * stepY;
      for (let column = 0; column < columns; column++) {
        const i = row * columns + column;
        const anchorX = (column + 0.5) * stepX;
        const dx = anchorX + offsetsX[i] - x;
        const dy = anchorY + offsetsY[i] - y;
        const distance2 = dx * dx + dy * dy;
        const dist = Math.sqrt(distance2);
        const prox = Math.max(0, 1 - dist / repR);

        let vx = velocitiesX[i];
        let vy = velocitiesY[i];
        if (prox > 0) {
          const push = prox * prox * 9.5 * 0.28;
          vx += push * (dist ? dx / dist : 1);
          vy += push * (dist ? dy / dist : 0);
        }
        vx = (vx - offsetsX[i] * 0.12) * 0.78;
        vy = (vy - offsetsY[i] * 0.12) * 0.78;
        velocitiesX[i] = vx;
        velocitiesY[i] = vy;
        offsetsX[i] += vx;
        offsetsY[i] += vy;
        if (Math.max(Math.abs(vx), Math.abs(vy)) > 0.035) moving = true;
        if (dist >= range) continue;

        const lum = lumMap[i];
        const spotW = Math.max(0, 1 - dist / range);
        const rad = (0.7 + lum * 2.4) * (0.65 + prox * 0.65);
        const reflected = prox > 0.35 && lum > 0.22;
        context.fillStyle = reflected ? "rgb(209, 242, 0)" : "rgb(235, 235, 228)";
        context.globalAlpha = reflected
          ? prox * 0.55 * dimScale
          : (0.08 + lum * 0.28) * spotW * dimScale;
        context.beginPath();
        context.arc(anchorX + offsetsX[i], anchorY + offsetsY[i], rad, 0, 2 * Math.PI);
        context.fill();
      }
    }
    return moving;
  }

  function draw() {
    animation = 0;
    if (!pointer || !scene) return;

    const targetX = pointer.clientX - scene.bounds.left;
    const targetY = pointer.clientY - scene.bounds.top;
    const targetRadius = pointer.pressed && !pointer.dimmed ? pressedRadius : radius;
    const targetDim = Number(pointer.dimmed);

    light ??= { x: targetX, y: targetY, r: radius, dimAmt: targetDim };
    light.x = ease(light.x, targetX, 0.25);
    light.y = ease(light.y, targetY, 0.25);
    light.r = ease(light.r, targetRadius, 0.25);
    light.dimAmt = ease(light.dimAmt, targetDim, 0.002);

    const { x, y, r, dimAmt } = light;
    clearLight();
    drawPhoto(x, y, r, dimAmt);
    const dotsMoving = drawDots(x, y, r, dimAmt);
    context.globalAlpha = 1;
    painted = { x, y, extent: Math.ceil(r * 1.15 + 32) };
    ring.style.setProperty("--light-x", x + "px");
    ring.style.setProperty("--light-y", y + "px");

    if (dotsMoving || x !== targetX || y !== targetY || r !== targetRadius || dimAmt !== targetDim) {
      scheduleDraw();
    }
  }

  function scheduleDraw() {
    if (pointer && !animation) animation = requestAnimationFrame(draw);
  }

  function resize() {
    if (frame.dataset.lantern !== "on") return;
    const bounds = canvas.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const scale = Math.max((bounds.width + 16) / photo.width, (bounds.height + 10) / photo.height);
    const photoX = (bounds.width - photo.width * scale) / 2;
    const photoY = (bounds.height - photo.height * scale) / 2;
    scene = { bounds, dpr, scale, photoX, photoY };
    painted = null;

    canvas.width = Math.round(bounds.width * dpr);
    canvas.height = Math.round(bounds.height * dpr);
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    brush.width = brush.height = Math.ceil(pressedRadius * 2 * dpr);
    brushContext.setTransform(dpr, 0, 0, dpr, 0, 0);

    sampleContext.drawImage(
      photo, -photoX / scale, -photoY / scale, bounds.width / scale, bounds.height / scale,
      0, 0, columns, rows,
    );
    const sampled = sampleContext.getImageData(0, 0, columns, rows).data;
    for (let i = 0; i < lumMap.length; i++) lumMap[i] = sampled[i * 4] / 255;

    scheduleDraw();
  }

  function aim(event) {
    if (frame.dataset.lantern !== "on" || event.pointerType === "touch") return;
    pointer = {
      clientX: event.clientX,
      clientY: event.clientY,
      pressed: Boolean(event.buttons & 1),
      dimmed: Boolean(event.target.closest("[data-dim-zone]")),
    };
    frame.classList.add("is-lit");
    scheduleDraw();
  }

  function release() {
    if (!pointer) return;
    pointer.pressed = false;
    scheduleDraw();
  }

  function extinguish() {
    cancelAnimationFrame(animation);
    animation = 0;
    pointer = light = null;
    frame.classList.remove("is-lit");
    clearLight();
    for (const values of [offsetsX, offsetsY, velocitiesX, velocitiesY]) values.fill(0);
  }

  async function syncMode() {
    extinguish();
    frame.dataset.lantern = "off";
    if (!finePointer.matches || reducedMotion.matches) return;

    photoRequest ??= image.decode().then(() => preparePhoto(image));
    try {
      photo = await photoRequest;
    } catch {
      return;
    }
    if (!finePointer.matches || reducedMotion.matches) return;
    frame.dataset.lantern = "on";
    resize();
  }

  frame.addEventListener("pointerenter", aim, { passive: true });
  frame.addEventListener("pointermove", aim, { passive: true });
  frame.addEventListener("pointerdown", aim, { passive: true });
  frame.addEventListener("pointerleave", extinguish);
  frame.addEventListener("pointercancel", extinguish);
  window.addEventListener("pointerup", release, { passive: true });
  window.addEventListener("resize", resize);
  window.addEventListener("blur", extinguish);
  finePointer.addEventListener("change", syncMode);
  reducedMotion.addEventListener("change", syncMode);
  syncMode();
}

function alignSelectedWorks(home) {
  const nav = home.querySelector(".nav");
  const selected = home.querySelector(".home-right");

  function measure() {
    if (!finePointer.matches) return;
    const width = nav.getBoundingClientRect().width;
    const rounded = Math.ceil(width);
    selected.style.setProperty("--nav-w", rounded + "px");
    const offset = nav.firstElementChild.getBoundingClientRect().left - selected.getBoundingClientRect().left;
    selected.style.setProperty("--nav-rounding", Math.max(0, offset) + "px");
  }

  window.addEventListener("resize", measure);
  window.addEventListener("load", measure, { once: true });
  finePointer.addEventListener("change", measure);
  measure();
}

function setupDirectory(directory) {
  const preview = directory.querySelector("[data-night-preview]");
  const panels = new Map();
  let hovered = null;
  let focused = null;
  let active = null;

  function getPanel(row) {
    if (panels.has(row)) return panels.get(row);

    const panel = document.createElement("a");
    panel.className = "night-preview-panel";
    panel.href = row.getAttribute("href");
    panel.tabIndex = -1;
    panel.setAttribute("aria-hidden", "true");

    const media = row.querySelector(".night-row-media");
    if (media) {
      const image = media.querySelector("img").cloneNode();
      image.loading = "eager";
      panel.classList.add("night-preview-image");
      if (media.classList.contains("night-cover-soft")) panel.classList.add("night-cover-soft");
      panel.append(image);
    } else {
      panel.classList.add("night-preview-essay");
      const heading = document.createElement("span");
      heading.className = "night-meta";
      heading.textContent = "ESSAY · " + row.querySelector(".night-year").textContent;
      const summary = document.createElement("p");
      summary.textContent = row.querySelector(".night-row-essay").textContent;
      const linkLabel = document.createElement("span");
      linkLabel.className = "night-meta";
      linkLabel.textContent = "阅读全文 →";
      panel.append(heading, summary, linkLabel);
    }

    preview.append(panel);
    panels.set(row, panel);
    return panel;
  }

  function update() {
    const next = finePointer.matches ? focused ?? hovered : null;
    if (next === active) return;

    active?.removeAttribute("data-active");
    panels.get(active)?.removeAttribute("data-visible");
    active = next;

    directory.toggleAttribute("data-previewing", Boolean(active));
    if (active) {
      active.toggleAttribute("data-active", true);
      getPanel(active).toggleAttribute("data-visible", true);
    }
  }

  function syncMode() {
    directory.toggleAttribute("data-hover-preview", finePointer.matches);
    hovered = null;
    focused = null;
    update();
  }

  directory.addEventListener("pointerover", event => {
    if (!finePointer.matches || event.pointerType === "touch") return;
    if (!event.target.closest(".night-directory-list")) return;
    hovered = event.target.closest(".night-directory-link");
    update();
  });
  directory.addEventListener("pointerleave", () => {
    hovered = null;
    update();
  });
  directory.addEventListener("focusin", event => {
    focused = event.target.matches(".night-directory-link:focus-visible") ? event.target : null;
    update();
  });
  directory.addEventListener("focusout", () => {
    focused = null;
    update();
  });

  finePointer.addEventListener("change", syncMode);
  syncMode();
}

const lantern = document.querySelector("[data-night-lantern]");
const directory = document.querySelector("[data-night-directory]");

if (lantern) {
  setupLantern(lantern);
  alignSelectedWorks(lantern);
}
if (directory) setupDirectory(directory);
