import { app } from "/scripts/app.js";
import { api } from "/scripts/api.js";

const NODE_TYPE = "FastPreview_Cherry";

let execId = null;
api.addEventListener("executing", (e) => {
  execId = e.detail ?? null;
});

app.registerExtension({
  name: "Cherry.FastPreview",
  async beforeRegisterNodeDef(nodeType, nodeData) {
    if (nodeData?.name !== NODE_TYPE) return;

    const onNodeCreated = nodeType.prototype.onNodeCreated;
    nodeType.prototype.onNodeCreated = function () {
      const result = onNodeCreated?.apply(this, arguments);
      this.setSize([150, 230]);
      const nodeRef = this;

      const show = (blob) => {
        const img = new Image();
        img.onload = () => {
          nodeRef.imgs = [img];
          nodeRef.setDirtyCanvas(true);
        };
        img.src = URL.createObjectURL(blob);
      };

      const metaHandler = (e) => {
        const { blob, nodeId, displayNodeId } = e.detail;
        if (String(displayNodeId || nodeId) === String(nodeRef.id)) show(blob);
      };
      const plainHandler = (e) => {
        if (api.serverSupportsFeature?.("supports_preview_metadata")) return;
        if (String(execId) === String(nodeRef.id)) show(e.detail);
      };

      api.addEventListener("b_preview_with_metadata", metaHandler);
      api.addEventListener("b_preview", plainHandler);

      const onRemoved = nodeRef.onRemoved;
      nodeRef.onRemoved = function () {
        const removed = onRemoved?.apply(this, arguments);
        api.removeEventListener("b_preview_with_metadata", metaHandler);
        api.removeEventListener("b_preview", plainHandler);
        return removed;
      };

      return result;
    };
  },
});
