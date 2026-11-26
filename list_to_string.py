from comfy_api.latest import io


class ListToString(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(
            node_id="CherryListToString",
            display_name="List to String 🍒",
            category="utils/list",
            description=(
                "Joins a ComfyUI list of strings into one normal string. "
                "Connect an output list; this node receives every item in a single call."
            ),
            search_aliases=["join", "concat", "concatenate", "list", "string", "combine", "merge", "cherry"],
            # Without this, ComfyUI runs the node once per list item and each call only sees one string.
            is_input_list=True,
            inputs=[
                io.String.Input(
                    "strings",
                    display_name="strings",
                    force_input=True,
                    tooltip="List of strings from a node whose string output is a list.",
                ),
                io.String.Input(
                    "separator",
                    default="",
                    socketless=True,
                    tooltip="Inserted between items. Leave empty to concatenate directly. Type \\n for a newline.",
                ),
            ],
            outputs=[
                io.String.Output(display_name="STRING"),
            ],
        )

    @classmethod
    def execute(cls, strings, separator="") -> io.NodeOutput:
        # is_input_list wraps every input, including the separator widget.
        if isinstance(separator, (list, tuple)):
            separator = separator[0] if separator else ""
        if separator is None:
            separator = ""
        separator = str(separator).replace("\\n", "\n").replace("\\t", "\t")

        return io.NodeOutput(separator.join(_as_strings(strings)))


def _as_strings(items) -> list[str]:
    """Flatten a ComfyUI input list into strings.

    An output list arrives as ["a", "b", "c"]. A python list passed through as
    one list item (Append Any To List) arrives as [["a", "b", "c"]].
    """
    if items is None:
        return []
    if not isinstance(items, (list, tuple)):
        items = [items]
    if len(items) == 1 and isinstance(items[0], (list, tuple)):
        items = items[0]

    out = []
    for item in items:
        if item is None:
            continue
        if isinstance(item, (list, tuple)):
            out.extend("" if part is None else str(part) for part in item)
        else:
            out.append(str(item))
    return out
