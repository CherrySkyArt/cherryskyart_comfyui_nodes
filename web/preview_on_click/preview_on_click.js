import { app } from "/scripts/app.js";
import { api } from "/scripts/api.js";

const NODE_TYPE = "PreviewImageOnClick_Cherry";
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

function linkSourceId(value) {
  if (!Array.isArray(value) || value.length !== 2) return null;
  const source = value[0];
  if ((typeof source === "string" || typeof source === "number") && typeof value[1] === "number") {
    return String(source);
  }
  return null;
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

function upstreamIds(output, rootId) {
  const keep = new Set();
  const stack = [String(rootId)];
  while (stack.length) {
    const id = stack.pop();
    if (keep.has(id) || !output[id]) continue;
    keep.add(id);
    const inputs = output[id].inputs || {};
    for (const value of Object.values(inputs)) {
      const direct = linkSourceId(value);
      if (direct) {
        stack.push(direct);
        continue;
      }
      if (!Array.isArray(value)) continue;
      for (const item of value) {
        const nested = linkSourceId(item);
        if (nested) stack.push(nested);
      }
    }
  }
  return keep;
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

    // ComfyUI only executes nodes whose class has OUTPUT_NODE = True.
    // This canvas node is not one of those, so the queued copy is the built-in
    // PreviewImage, under the same id, with only the image input it accepts.
    const keep = upstreamIds(output, executionId);
    const prompt = {};
    for (const [id, promptNode] of Object.entries(output)) {
      if (!keep.has(String(id))) continue;
      if (String(id) !== String(executionId)) {
        prompt[id] = promptNode;
        continue;
      }
      const images = promptNode.inputs?.images;
      if (!images) {
        toast("error", "Preview", "Connect an image to this node before clicking Preview.");
        return;
      }
      prompt[id] = {
        class_type: "PreviewImage",
        inputs: { images },
        _meta: promptNode._meta,
      };
    }
    const res = await api.fetchApi("/prompt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: api.clientId || api.initialClientId || "",
        prompt,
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
  async beforeRegisterNodeDef(nodeType, nodeData) {
    if (nodeData.name !== NODE_TYPE) return;

    nodeData.output_node = false;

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
