from comfy_api.latest import io, ui


def _image_outputs():
    return [
        io.Image.Output(
            display_name="IMAGE",
            tooltip="The same image, unchanged.",
        )
    ]


def _pass_through(images) -> io.NodeOutput:
    return io.NodeOutput(images)


def _preview(cls, images) -> io.NodeOutput:
    return io.NodeOutput(images, ui=ui.PreviewImage(images, cls=cls))


class PreviewImageOnClick(io.ComfyNode):
    """Preview on click, with the image passed through unchanged."""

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
            is_output_node=True,
        )

    @classmethod
    def execute(cls, images) -> io.NodeOutput:
        # No preview here. A normal Run only forwards the image.
        # The Preview button queues PreviewImageOnClickRun, which draws it.
        return _pass_through(images)


class PreviewImageOnClickRun(io.ComfyNode):
    """Output node the Preview button swaps in. Not placed on the canvas."""

    @classmethod
    def define_schema(cls) -> io.Schema:
        return io.Schema(
            node_id="PreviewImageOnClickRun_Cherry",
            display_name="Preview Image on Click Run 🍒",
            category="image",
            description="Internal. The Preview button queues this so ComfyUI has an output to run.",
            inputs=[
                io.Image.Input("images"),
            ],
            outputs=_image_outputs(),
            is_output_node=False,
            # is_dev_only=True,
        )

    @classmethod
    def execute(cls, images) -> io.NodeOutput:
        return _preview(cls, images)
