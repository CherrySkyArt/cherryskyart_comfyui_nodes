import { app } from "/scripts/app.js";
import { api } from "/scripts/api.js";

const NODE_TYPE = "PreviewImageOnClick_Cherry";
// Output node queued in place of NODE_TYPE. The canvas node stays a non-output,
// which is what hides ComfyUI's selection play button.
const RUN_TYPE = "PreviewImageOnClickRun_Cherry";
const MODE_NEVER = 2;
const MODE_BYPASS = 4;

function toast(severity, summary, detail) {
  const add = app.extensionManager?.toast?.add;
  if (typeof add === "function") {
    add({ severity, summary, detail, life: severity === "error" ? 7000 : 4000 });
  } else {
    console.warn("[Cherry Preview]", summary, detail || "");
  }
}

function isOutputNode(classType) {
  const nodeData = globalThis.LiteGraph?.registered_node_types?.[classType]?.nodeData;
  if (!nodeData) return null;
  return nodeData.output_node === true;
}

function linkSourceId(value) {
  if (!Array.isArray(value) || value.length !== 2) return null;
  const source = value[0];
  if ((typeof source === "string" || typeof source === "number") && typeof value[1] === "number") {
    return String(source);
  }
  return null;
}

function referencedNodeIds(output) {
  const refs = new Set();
  const visit = (value) => {
    const source = linkSourceId(value);
    if (source) {
      refs.add(source);
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
    }
  };
  for (const node of Object.values(output)) {
    const inputs = node?.inputs;
    if (!inputs) continue;
    for (const value of Object.values(inputs)) visit(value);
  }
  return refs;
}

// Drop this node from a normal Run only when nothing is wired to its output.
// Wired nodes stay, so the image passes through. partial_execution_targets
// still runs it when ComfyUI itself is asked to execute that node id.
function stripOnClickNodes(output, keepIds) {
  const removed = [];
  let changed = true;
  while (changed) {
    changed = false;
    const refs = referencedNodeIds(output);
    for (const [id, node] of Object.entries(output)) {
      if (node?.class_type !== NODE_TYPE) continue;
      if (keepIds.has(String(id))) continue;
      if (refs.has(String(id))) continue;
      delete output[id];
      removed.push(String(id));
      changed = true;
    }
  }
  if (!removed.length) return false;
  const gone = new Set(removed);
  for (const node of Object.values(output)) {
    const inputs = node?.inputs;
    if (!inputs) continue;
    for (const key of Object.keys(inputs)) {
      const value = inputs[key];
      if (linkSourceId(value) && gone.has(linkSourceId(value))) {
        delete inputs[key];
      }
    }
  }
  return true;
}

function promptHasSomeOutput(output) {
  let unknown = false;
  for (const node of Object.values(output)) {
    const flag = isOutputNode(node?.class_type);
    if (flag === true) return true;
    if (flag === null) unknown = true;
  }
  return unknown;
}

function findSubgraphPath(graph, target) {
  for (const node of graph?.nodes || []) {
    if (!node?.subgraph) continue;
    if (node.subgraph === target) return [String(node.id)];
    const nested = findSubgraphPath(node.subgraph, target);
    if (nested) return [String(node.id), ...nested];
  }
  return null;
}

function executionIdFor(node, output) {
  const localId = String(node.id);
  if (output[localId]?.class_type === NODE_TYPE) return localId;

  const root = app.rootGraph || app.graph;
  if (node.graph && root && node.graph !== root) {
    const path = findSubgraphPath(root, node.graph);
    if (path) {
      const id = [...path, localId].join(":");
      if (output[id]?.class_type === NODE_TYPE) return id;
    }
  }

  const suffix = ":" + localId;
  const hits = Object.keys(output).filter(
    (key) => output[key]?.class_type === NODE_TYPE && (key === localId || key.endsWith(suffix))
  );
  return hits[0] || null;
}

function formatError(body) {
  const parts = [];
  const message = body?.error?.message || (typeof body?.error === "string" ? body.error : "");
  if (message) parts.push(message);
  if (typeof body?.error?.details === "string" && body.error.details) parts.push(body.error.details);
  const nodeErrors = body?.node_errors;
  if (nodeErrors && typeof nodeErrors === "object") {
    for (const [id, info] of Object.entries(nodeErrors)) {
      for (const err of info?.errors || []) {
        const text = [err?.message, err?.details].filter(Boolean).join(" — ");
        if (text) parts.push(`Node ${id}: ${text}`);
      }
    }
  }
  return parts.join("\n") || "Could not queue the preview.";
}

function waitForPrompt(promptId) {
  const want = String(promptId);
  return new Promise((resolve) => {
    const finish = (result) => {
      api.removeEventListener("execution_success", onSuccess);
      api.removeEventListener("execution_error", onError);
      api.removeEventListener("execution_interrupted", onInterrupt);
      resolve(result);
    };
    const onSuccess = (event) => {
      if (String(event.detail?.prompt_id) === want) finish("success");
    };
    const onError = (event) => {
      if (String(event.detail?.prompt_id) === want) finish("error");
    };
    const onInterrupt = (event) => {
      if (String(event.detail?.prompt_id) === want) finish("interrupted");
    };
    api.addEventListener("execution_success", onSuccess);
    api.addEventListener("execution_error", onError);
    api.addEventListener("execution_interrupted", onInterrupt);
  });
}

function setButtonLabel(widget, text) {
  widget.label = text;
  widget.node?.setDirtyCanvas?.(true, true);
}

async function runPreview(node, widget) {
  if (node.__cherryPreviewRunning) return;
  if (node.mode === MODE_NEVER || node.mode === MODE_BYPASS) {
    toast("warn", "Preview", "This node is muted or bypassed, so it can't run.");
    return;
  }

  node.__cherryPreviewRunning = true;
  setButtonLabel(widget, "Previewing…");
  try {
    const { output, workflow } = await app.graphToPrompt();
    const executionId = executionIdFor(node, output);
    if (!executionId) {
      toast("error", "Preview", "Connect an image to this node before clicking Preview.");
      return;
    }

    const prompt = {
      ...output,
      [executionId]: { ...output[executionId], class_type: RUN_TYPE },
    };
    const res = await api.fetchApi("/prompt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: api.clientId || api.initialClientId || "",
        prompt,
        partial_execution_targets: [executionId],
        extra_data: {
          extra_pnginfo: { workflow },
          ...(api.authToken ? { auth_token_comfy_org: api.authToken } : {}),
          ...(api.apiKey ? { api_key_comfy_org: api.apiKey } : {}),
        },
      }),
    });

    const text = await res.text();
    let parsed = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { error: { message: text || res.statusText } };
    }
    if (!res.ok) {
      toast("error", "Preview failed", formatError(parsed));
      return;
    }
    if (parsed.prompt_id) await waitForPrompt(parsed.prompt_id);
  } catch (err) {
    console.error("[Cherry Preview]", err);
    toast("error", "Preview failed", err?.message || String(err));
  } finally {
    node.__cherryPreviewRunning = false;
    setButtonLabel(widget, "Preview");
  }
}

app.registerExtension({
  name: "Cherry.PreviewImageOnClick",
  async setup() {
    const runner = globalThis.LiteGraph?.registered_node_types?.[RUN_TYPE];
    if (runner) runner.skip_list = true;

    const original = api.queuePrompt;
    api.queuePrompt = async function (number, data, options) {
      if (!data?.output) return original.call(this, number, data, options);

      const targets = options?.partialExecutionTargets;
      const keep = new Set(Array.isArray(targets) ? targets.map(String) : []);
      const removed = stripOnClickNodes(data.output, keep);
      if (removed && keep.size === 0 && !promptHasSomeOutput(data.output)) {
        toast(
          "info",
          "Nothing to run",
          "Preview Image on Click does not run from the Run button. Click Preview on the node."
        );
        return { node_errors: null };
      }
      return original.call(this, number, data, options);
    };
  },

  async beforeRegisterNodeDef(nodeType, nodeData) {
    if (nodeData.name !== NODE_TYPE) return;

    const onNodeCreated = nodeType.prototype.onNodeCreated;
    nodeType.prototype.onNodeCreated = function () {
      const result = onNodeCreated?.apply(this, arguments);
      const node = this;
      if (!node.widgets?.some((widget) => widget.name === "Preview")) {
        const widget = node.addWidget(
          "button",
          "Preview",
          null,
          () => {
            void runPreview(node, widget);
          },
          { serialize: false }
        );
        widget.serialize = false;
        widget.label = "Preview";
      }
      const size = node.computeSize?.();
      if (size) node.setSize?.(size);
      return result;
    };
  },
});
