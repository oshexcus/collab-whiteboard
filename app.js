// Grab the canvas and its 2D drawing context
const canvas = document.getElementById("board");
const ctx = canvas.getContext("2d");

// --- Data model ---------------------------------------------------------
//
// Everything that's on the board lives in `strokes`. The canvas itself is
// just a *view* of this array — we never treat pixels as the source of truth.
// Each stroke is a self-contained object so it can be drawn independently:
//   { id, color, width, points: [{x, y}, ...] }
// Drawing from state (instead of straight to the canvas) is what lets us
// repaint on resize today, and sync/undo/persist later — the canvas can be
// thrown away and rebuilt from `strokes` at any moment.
const strokes = [];

// The stroke currently being drawn (null when the pointer is up). We hold a
// direct reference so move events can append points to the right stroke.
let currentStroke = null;

// --- Current tool state -------------------------------------------------
//
// These hold the *current* pen settings, driven by the toolbar. They only
// affect FUTURE strokes — each stroke bakes in a copy of these at creation
// time (see startStroke), so changing them never mutates past strokes.
let currentColor = "#333333";
let currentWidth = 2;
let currentTool = "pen"; // 'pen' | 'eraser'

// The eraser draws strokes in the canvas background color, so they paint over
// existing ink. We still tag the stroke as tool:'eraser' (see startStroke) so
// real stroke-removal erasing can be added later without a data-model change.
const ERASER_COLOR = "#fafafa"; // must match #board background in style.css

// --- Canvas sizing ------------------------------------------------------
//
// IMPORTANT: a canvas has TWO sizes that must match:
//   - its CSS display size (how big it looks on screen)
//   - its drawing buffer size (canvas.width / canvas.height, in pixels)
// If they don't match, everything you draw comes out stretched or offset.
// So we set the buffer size to match the window, now and on every resize.
//
// Resizing the canvas ALSO clears its pixels — so we repaint from `strokes`
// afterward. Because the drawing is held in state, nothing is lost.
function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  render();
}

// --- Rendering ----------------------------------------------------------
//
// render() rebuilds the entire canvas from `strokes`. We call it whenever the
// data changes (every move) rather than drawing incrementally, so the canvas
// always reflects state exactly. It's the single place pixels get produced,
// which keeps "what's drawn" and "what's stored" from drifting apart.
function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (const stroke of strokes) {
    const points = stroke.points;
    if (points.length === 0) continue;

    // Per-stroke style, so each stroke can have its own color/width later.
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.width;
    // Round caps/joins make the stroke look smooth instead of jagged.
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, points[i].y);
    }
    ctx.stroke();
  }
}

// --- Stroke building ----------------------------------------------------

// Begin a new stroke at (x, y) and push it into `strokes` immediately, so the
// array is always the live record of what's being drawn.
function startStroke(x, y) {
  // Bake a snapshot of the current toolbar settings into the stroke. After
  // this, changing the toolbar won't affect this stroke — it owns its style.
  const isEraser = currentTool === "eraser";
  currentStroke = {
    id: crypto.randomUUID(),
    tool: currentTool, // 'pen' | 'eraser' — kept for future real erasing
    color: isEraser ? ERASER_COLOR : currentColor,
    width: currentWidth,
    points: [{ x, y }],
  };
  strokes.push(currentStroke);
  render();
}

// Append a point to the in-progress stroke, then repaint from state. Chaining
// these points and re-rendering is what makes a continuous freehand line.
function addPoint(x, y) {
  if (!currentStroke) return;
  currentStroke.points.push({ x, y });
  render();
}

// Finalize the stroke. It's already in `strokes`; we just stop adding to it.
function endStroke() {
  currentStroke = null;
}

// --- Event listeners ----------------------------------------------------

// Mouse events. The canvas fills the window with no offset, so offsetX/offsetY
// already give canvas-relative coordinates.
canvas.addEventListener("mousedown", (e) => startStroke(e.offsetX, e.offsetY));
canvas.addEventListener("mousemove", (e) => addPoint(e.offsetX, e.offsetY));
canvas.addEventListener("mouseup", endStroke);
// Treat the cursor leaving the canvas as the end of the stroke.
canvas.addEventListener("mouseleave", endStroke);

// Touch events. preventDefault stops the page from scrolling while drawing.
// Touches don't have offsetX/offsetY, but since the canvas has no offset the
// touch's clientX/clientY are already canvas-relative.
canvas.addEventListener("touchstart", (e) => {
  e.preventDefault();
  const touch = e.touches[0];
  startStroke(touch.clientX, touch.clientY);
});
canvas.addEventListener("touchmove", (e) => {
  e.preventDefault();
  const touch = e.touches[0];
  addPoint(touch.clientX, touch.clientY);
});
canvas.addEventListener("touchend", (e) => {
  e.preventDefault();
  endStroke();
});

// --- Toolbar wiring -----------------------------------------------------
//
// The toolbar only writes to the current-tool state variables above; it never
// touches existing strokes. That's the whole point: tool changes apply to the
// NEXT stroke, while everything already in `strokes` keeps its baked-in style.
const toolbar = document.getElementById("toolbar");
const penBtn = document.getElementById("tool-pen");
const eraserBtn = document.getElementById("tool-eraser");
const colorInput = document.getElementById("color");
const widthInput = document.getElementById("width");
const widthValue = document.getElementById("width-value");
const clearBtn = document.getElementById("clear");

// Stop toolbar clicks/drags from falling through to the canvas underneath and
// accidentally starting a stroke.
toolbar.addEventListener("mousedown", (e) => e.stopPropagation());
toolbar.addEventListener("touchstart", (e) => e.stopPropagation());

// Color input -> currentColor (future strokes only).
colorInput.addEventListener("input", (e) => {
  currentColor = e.target.value;
});

// Range input -> currentWidth, and keep the little number label in sync.
widthInput.addEventListener("input", (e) => {
  currentWidth = Number(e.target.value);
  widthValue.textContent = e.target.value;
});

// Pen/Eraser are a toggle: set the tool and move the .active highlight.
function setTool(tool) {
  currentTool = tool;
  penBtn.classList.toggle("active", tool === "pen");
  eraserBtn.classList.toggle("active", tool === "eraser");
}
penBtn.addEventListener("click", () => setTool("pen"));
eraserBtn.addEventListener("click", () => setTool("eraser"));

// Clear: wipe the data model and repaint. render() reflects the now-empty
// array, so the canvas goes blank — pixels follow state, as always.
clearBtn.addEventListener("click", () => {
  strokes.length = 0;
  render();
});

// Kick things off: size the canvas (which also does the first render) and keep
// it sized to the window.
resizeCanvas();
window.addEventListener("resize", resizeCanvas);
