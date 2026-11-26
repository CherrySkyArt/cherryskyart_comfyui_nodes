from comfy_api.latest import io


def _image_outputs():
    return [
        io.Image.Output(
            display_name="IMAGE",
            tooltip="The same image, unchanged.",
        )
    ]


class PreviewImageOnClick(io.ComfyNode):
    """Preview on click, with the image passed through unchanged.

    This node is not an output, so Run will not preview it. The Preview button
    queues ComfyUI's built-in PreviewImage class under this node's id.
    """

    @classmethod
    def define_schema(cls) -> io.Schema:
        return io.Schema(
            node_id="PreviewImageOnClick_Cherry",
            display_name="Preview Image on Click 🍒",
            category="image",
            search_aliases=["preview", "preview image", "button", "on click", "cherry"],
            description=(
                "Passes the image through unchanged. "
                "Click Preview on the node to show it. Pressing Run does not preview it."
            ),
            inputs=[
                io.Image.Input("images", tooltip="The images to preview."),
            ],
            outputs=_image_outputs(),
            is_output_node=False,
        )

    @classmethod
    def execute(cls, images) -> io.NodeOutput:
        return io.NodeOutput(images)
