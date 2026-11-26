import { app } from "/scripts/app.js";
import { api } from "/scripts/api.js";

const NODE_TYPE = "CherryGenerationTimer";
const MIN_WIDTH = 420;
const MIN_HEIGHT = 220;
const NEON = "#3DFFE8";

// One clock for the run in progress. Every timer node on the graph shows it.
// Driven by the prompt lifecycle, not by this node executing: a node at the
// end of the graph only runs for an instant, after the work is already done.
let running = false;
let startedAt = 0;
let frozenMs = 0;
let status = "";
let promptId = null;
let ticker = null;

function formatElapsed(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const seconds = total % 60;
  const minutes = Math.floor(total / 60);
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function statusLabel(value) {
  if (value === "running") return "running";
  if (value === "done") return "done";
  if (value === "interrupted") return "interrupted";
  if (value === "error") return "error";
  return "";
}

function eachNode(fn) {
  const seen = new Set();
  const visit = (graph) => {
    if (!graph || seen.has(graph)) return;
    seen.add(graph);
    for (const node of graph.nodes || graph._nodes || []) {
      fn(node);
      if (node.subgraph) visit(node.subgraph);
    }
  };
  visit(app.rootGraph || app.graph);
}

function timerNodes() {
  const found = [];
  eachNode((node) => {
    if (node?.type === NODE_TYPE || node?.comfyClass === NODE_TYPE) found.push(node);
  });
  return found;
}

function elapsedMs() {
  return running ? performance.now() - startedAt : frozenMs;
}

function requestRedraw() {
  app.canvas?.setDirty?.(true, false);
  app.graph?.setDirtyCanvas?.(true, false);
}

function remember(text, nextStatus) {
  for (const node of timerNodes()) {
    node.properties = node.properties || {};
    node.properties.cherry_elapsed = text;
    node.properties.cherry_status = nextStatus;
  }
}

function ensureTicking() {
  if (ticker != null) return;
  ticker = setInterval(() => {
    if (!running) return;
    requestRedraw();
  }, 200);
}

function stopTicking() {
  if (ticker == null) return;
  clearInterval(ticker);
  ticker = null;
}

function startClock(id) {
  promptId = id || null;
  startedAt = performance.now();
  frozenMs = 0;
  running = true;
  status = "running";
  ensureTicking();
  requestRedraw();
}

function stopClock(nextStatus, id) {
  if (promptId && id && id !== promptId) return;
  if (running) {
    frozenMs = performance.now() - startedAt;
    running = false;
    stopTicking();
  }
  status = nextStatus;
  promptId = null;
  remember(formatElapsed(frozenMs), nextStatus);
  requestRedraw();
}

function clockText(node) {
  if (running) return formatElapsed(elapsedMs());
  return node.properties?.cherry_elapsed || "00:00";
}

function clockLabel(node) {
  if (running) return statusLabel(status);
  return statusLabel(node.properties?.cherry_status || "");
}

// Drawn in node space, so the time stays in the middle when the node is resized.
function drawClock(ctx) {
  if (this.flags?.collapsed) return;

  const text = clockText(this);
  const label = clockLabel(this);
  const cx = this.size[0] / 2;
  const cy = this.size[1] / 2;

  ctx.save();
  ctx.shadowBlur = 0;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = NEON;
  ctx.font = "600 90px Consolas, 'Cascadia Mono', monospace";
  if (label) {
    ctx.fillText(text, cx, cy - 18);
    ctx.font = "12px sans-serif";
    ctx.fillText(label, cx, cy + 46);
  } else {
    ctx.fillText(text, cx, cy);
  }
  ctx.restore();
}

function fitSize(node) {
  const size = node.computeSize?.() || [MIN_WIDTH, MIN_HEIGHT];
  const width = Math.max(size[0], MIN_WIDTH, node.size?.[0] || 0);
  const height = Math.max(size[1], MIN_HEIGHT, node.size?.[1] || 0);
  node.setSize?.([width, height]);
}

app.registerExtension({
  name: "Cherry.GenerationTimer",
  async beforeRegisterNodeDef(nodeType, nodeData) {
    if (nodeData.name !== NODE_TYPE) return;

    const onDrawForeground = nodeType.prototype.onDrawForeground;
    nodeType.prototype.onDrawForeground = function (ctx) {
      onDrawForeground?.apply(this, arguments);
      drawClock.call(this, ctx);
    };

    const onComputeSize = nodeType.prototype.computeSize;
    nodeType.prototype.computeSize = function () {
      const size = onComputeSize?.apply(this, arguments) || [MIN_WIDTH, MIN_HEIGHT];
      size[0] = Math.max(size[0], MIN_WIDTH);
      size[1] = Math.max(size[1], MIN_HEIGHT);
      return size;
    };

    const onNodeCreated = nodeType.prototype.onNodeCreated;
    nodeType.prototype.onNodeCreated = function () {
      const result = onNodeCreated?.apply(this, arguments);
      fitSize(this);
      return result;
    };

    const onConfigure = nodeType.prototype.onConfigure;
    nodeType.prototype.onConfigure = function () {
      const result = onConfigure?.apply(this, arguments);
      fitSize(this);
      requestRedraw();
      return result;
    };
  },

  async setup() {
    api.addEventListener("execution_start", (e) => {
      startClock(e.detail?.prompt_id);
    });
    api.addEventListener("execution_success", (e) => {
      stopClock("done", e.detail?.prompt_id);
    });
    api.addEventListener("execution_error", (e) => {
      stopClock("error", e.detail?.prompt_id);
    });
    api.addEventListener("execution_interrupted", (e) => {
      stopClock("interrupted", e.detail?.prompt_id);
    });
  },
});
