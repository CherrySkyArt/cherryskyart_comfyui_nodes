from comfy_api.latest import io


class GenerationTimer(io.ComfyNode):
    """
    Live minutes:seconds clock for the current run.

    The browser starts it when generation starts and stops it when that run
    finishes. The node can sit at the end of the workflow; the clock does not
    wait until this node executes.
    """

    @classmethod
    def define_schema(cls) -> io.Schema:
        return io.Schema(
            node_id="CherryGenerationTimer",
            display_name="Generation Timer 🍒",
            category="utils",
            description=(
                "Live minutes:seconds clock for the current run. "
                "Starts when generation starts and stops when that run finishes, "
                "including cancel and error. Place it anywhere, including the end "
                "of the workflow. The optional input is passed through unchanged."
            ),
            search_aliases=["timer", "time", "elapsed", "stopwatch", "duration", "clock", "cherry"],
            inputs=[
                io.Custom("*").Input(
                    "anything",
                    optional=True,
                    tooltip="Optional. Passed through unchanged so this can sit at the end of a chain.",
                ),
            ],
            outputs=[
                io.Custom("*").Output(display_name="ANY"),
            ],
        )

    @classmethod
    def execute(cls, anything=None) -> io.NodeOutput:
        return io.NodeOutput(anything)
