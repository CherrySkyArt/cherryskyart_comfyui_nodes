import folder_paths

from comfy_api.internal import classproperty
from comfy_api.latest import io


def _checkpoint_names() -> list[str]:
    return folder_paths.get_filename_list("checkpoints")


class _CheckpointNameOutput(io.Combo.Output):
    @property
    def io_type(self):
        # Load Checkpoint types ckpt_name as this filename list, not the string "COMBO".
        # The frontend turns a list output type into a COMBO socket, which is what that input accepts.
        return self.options


class CheckpointPath(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        names = _checkpoint_names()
        return io.Schema(
            node_id="CherryCheckpointPath",
            display_name="Checkpoint Path 🍒",
            category="model/loaders",
            description=(
                "Dropdown of the same checkpoint files as the built-in Load Checkpoint node. "
                "Outputs that checkpoint name as a COMBO, so it can connect to Load Checkpoint."
            ),
            search_aliases=[
                "checkpoint",
                "ckpt",
                "load checkpoint",
                "model",
                "combo",
                "cherry",
            ],
            inputs=[
                io.Combo.Input(
                    "ckpt_name",
                    options=names,
                    tooltip="Same checkpoint list as the built-in Load Checkpoint node.",
                ),
            ],
            outputs=[
                _CheckpointNameOutput(
                    "ckpt_name",
                    display_name="ckpt_name",
                    options=names,
                    tooltip="Checkpoint name for Load Checkpoint.",
                ),
            ],
        )

    @classproperty
    def RETURN_TYPES(cls):
        # Kept live so a model refresh still matches Load Checkpoint's input list.
        return (_checkpoint_names(),)

    @classmethod
    def execute(cls, ckpt_name: str) -> io.NodeOutput:
        return io.NodeOutput(ckpt_name)
