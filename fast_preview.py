import logging

from PIL import Image

try:
    import cv2
    HAS_CV2 = True
except ImportError:
    logging.warning("OpenCV not installed")
    HAS_CV2 = False

try:
    from server import BinaryEventTypes, PromptServer
except ImportError:
    PromptServer = None
    BinaryEventTypes = None

from comfy_api.latest import io
from comfy_execution.utils import get_executing_context


class FastPreview(io.ComfyNode):
    """Fast image preview using the binary websocket, from KJNodes FastPreview."""

    @classmethod
    def define_schema(cls) -> io.Schema:
        return io.Schema(
            node_id="FastPreview_Cherry",
            display_name="Fast Preview 🍒",
            category="image",
            description="Fast image preview using binary websocket, bypassing base64/JSON overhead. The image output is the input, unchanged.",
            search_aliases=["view image", "fast", "preview", "image", "jpeg", "cherry"],
            is_output_node=True,
            inputs=[
                io.Image.Input("image"),
            ],
            outputs=[
                io.Image.Output(display_name="IMAGE", tooltip="The same image, unchanged."),
            ],
            hidden=[
                io.Hidden.unique_id,
            ],
        )

    @classmethod
    def execute(cls, image) -> io.NodeOutput:
        format = "JPEG"
        max_size = 384

        arr = image[0].cpu().mul(255).clamp(0, 255).byte().numpy()
        h, w = arr.shape[:2]
        if w > max_size or h > max_size:
            scale = max_size / max(w, h)
            new_w, new_h = int(w * scale), int(h * scale)
            if HAS_CV2:
                arr = cv2.resize(arr, (new_w, new_h), interpolation=cv2.INTER_LINEAR)
                pil_image = Image.fromarray(arr)
            else:
                pil_image = Image.fromarray(arr).resize((new_w, new_h), Image.BILINEAR)
        else:
            pil_image = Image.fromarray(arr)

        if format == "JPEG" and pil_image.mode != "RGB":
            pil_image = pil_image.convert("RGB")

        unique_id = cls.hidden.unique_id if cls.hidden is not None else None
        # This ComfyUI build does not inject a PROMPT_ID hidden input.
        ctx = get_executing_context()
        prompt_id = ctx.prompt_id if ctx is not None else None

        if PromptServer is not None and unique_id is not None:
            server = PromptServer.instance
            client_supports_metadata = False
            if hasattr(BinaryEventTypes, "PREVIEW_IMAGE_WITH_METADATA"):
                try:
                    from comfy_api import feature_flags
                    client_supports_metadata = feature_flags.supports_feature(
                        server.sockets_metadata, server.client_id, "supports_preview_metadata"
                    )
                except Exception:
                    client_supports_metadata = False

            if client_supports_metadata:
                server.send_sync(
                    BinaryEventTypes.PREVIEW_IMAGE_WITH_METADATA,
                    (
                        (format, pil_image, None),
                        {
                            "node_id": unique_id,
                            "display_node_id": unique_id,
                            "prompt_id": prompt_id or "",
                        },
                    ),
                    server.client_id,
                )
            else:
                server.send_sync(
                    BinaryEventTypes.UNENCODED_PREVIEW_IMAGE,
                    (format, pil_image, None),
                    server.client_id,
                )

        return io.NodeOutput(image, ui={"fast_preview": [True]})
