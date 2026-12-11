"""Infinite Concat Text — a separator plus text rows, joined top to bottom.

Autogrow's prefix template caps at 100 names. min=1 makes the frontend draw
two sockets on create (it always adds one spare). The browser adds the text
boxes and further rows.
"""

from comfy_api.latest import io

ROW_PREFIX = "text_"
MAX_ROWS = 100


class InfiniteConcatText(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(
            node_id="CherryInfiniteConcatText",
            display_name="Infinite Concat Text 🍒",
            category="utils/text",
            description=(
                "Joins text rows from top to bottom. Starts with two rows. "
                "Type in a row or connect a string. + Add row adds another. "
                "Blank rows are skipped."
            ),
            search_aliases=["concat", "concatenate", "join", "text", "string", "merge", "infinite", "cherry"],
            inputs=[
                io.String.Input(
                    "separator",
                    default="",
                    multiline=False,
                    socketless=True,
                    tooltip="Inserted between rows. Leave empty to glue the text together. Type \\n for a newline or \\t for a tab.",
                ),
                io.Autogrow.Input(
                    "texts",
                    template=io.Autogrow.TemplatePrefix(
                        input=io.String.Input("text", multiline=False, default=""),
                        prefix=ROW_PREFIX,
                        min=1,
                        max=MAX_ROWS,
                    ),
                ),
            ],
            outputs=[
                io.String.Output(display_name="STRING"),
            ],
        )

    @classmethod
    def execute(cls, separator: str, texts: io.Autogrow.Type) -> io.NodeOutput:
        sep = "" if separator is None else str(separator)
        sep = sep.replace("\\n", "\n").replace("\\t", "\t")
        parts = []
        for name in _row_names(texts):
            part = _row_text(texts.get(name))
            if part is not None:
                parts.append(part)
        return io.NodeOutput(sep.join(parts))


def _row_names(texts) -> list[str]:
    if not isinstance(texts, dict):
        return []

    def ordinal(name: str) -> int:
        try:
            return int(str(name).rsplit("_", 1)[-1])
        except ValueError:
            return 0

    return sorted(texts, key=ordinal)


def _row_text(value):
    # An unconnected socket can arrive as None or as the strings "None" / "null".
    if value is None:
        return None
    text = str(value)
    if text in ("", "None", "null"):
        return None
    return text
