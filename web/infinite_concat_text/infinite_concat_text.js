import { app } from "/scripts/app.js"

// V3 node_id, becomes the litegraph node type name.
const NODE_TYPE = "CherryInfiniteConcatText"
// Autogrow input id ("texts") + TemplatePrefix prefix ("text_") from infinite_concat_text.py.
const GROUP_NAME = "texts"
const ROW_PREFIX = "text_"
const MAX_ROWS = 100
const MIN_ROWS = 2
const ROW_RE = new RegExp(`^${GROUP_NAME}\\.${ROW_PREFIX}(\\d+)$`)

function rowOrdinal(name) {
  const match = ROW_RE.exec(name)
  return match ? parseInt(match[1], 10) : -1
}

function rowInputs(node) {
  return (node.inputs ?? []).filter((input) => ROW_RE.test(input.name)).sort((a, b) => rowOrdinal(a.name) - rowOrdinal(b.name))
}

/**
 * A one-input Autogrow template is created as a socket only. Bind a single-line
 * string widget so the row can be typed or connected.
 */
function ensureRowWidget(node, input) {
  let widget = node.widgets?.find((item) => item.name === input.name)
  if (!widget) {
    widget = node.addWidget("string", input.name, "", () => {}, { multiline: false })
  }
  const label = `text ${rowOrdinal(input.name) + 1}`
  widget.label = label
  input.label = label
  input.widget = { name: input.name }
  return widget
}

function ensureAllRowWidgets(node) {
  for (const input of rowInputs(node)) {
    ensureRowWidget(node, input)
  }
  placeRowWidgets(node)
}

function addRow(node) {
  const existing = rowInputs(node)
  const nextOrdinal = existing.length ? rowOrdinal(existing[existing.length - 1].name) + 1 : 0
  if (nextOrdinal >= MAX_ROWS) return null

  const name = `${GROUP_NAME}.${ROW_PREFIX}${nextOrdinal}`
  const input = node.addInput(name, "STRING", {})
  ensureRowWidget(node, input)
  placeRowWidgets(node)
  fitHeight(node)
  return input
}

function ensureMinRows(node) {
  while (rowInputs(node).length < MIN_ROWS) {
    if (!addRow(node)) break
  }
}

function ensureButton(node) {
  if (node.widgets?.some((widget) => widget.type === "button" && widget.name === "+ Add row")) return
  node.addWidget("button", "+ Add row", null, () => addRow(node))
}

/** Separator stays on top, text rows follow in number order, the button stays last. */
function placeRowWidgets(node) {
  const rows = (node.widgets ?? []).filter((widget) => ROW_RE.test(widget.name)).sort((a, b) => rowOrdinal(a.name) - rowOrdinal(b.name))
  const button = node.widgets?.find((widget) => widget.type === "button" && widget.name === "+ Add row")
  const others = (node.widgets ?? []).filter((widget) => !ROW_RE.test(widget.name) && widget !== button)
  node.widgets = button ? [...others, ...rows, button] : [...others, ...rows]
}

/**
 * Native Autogrow deletes trailing unconnected sockets on disconnect.
 * Raising its frontend min after the two starter rows exist keeps rows
 * added by the button.
 */
function keepAddedRows(node) {
  const spec = node.comfyDynamic?.autogrow?.[GROUP_NAME]
  if (spec) spec.min = MAX_ROWS
}

function fitHeight(node) {
  node.size[1] = node.computeSize([...node.size])[1]
  node.setDirtyCanvas(true, true)
}

app.registerExtension({
  name: "cherryFrontend.InfiniteConcatText",
  async beforeRegisterNodeDef(nodeType, nodeData) {
    if (nodeData.name !== NODE_TYPE) return

    const onNodeCreated = nodeType.prototype.onNodeCreated
    nodeType.prototype.onNodeCreated = function () {
      const result = onNodeCreated?.apply(this, arguments)
      const node = this

      ensureAllRowWidgets(node)
      ensureMinRows(node)
      ensureButton(node)
      placeRowWidgets(node)
      keepAddedRows(node)

      const onConnectionsChange = node.onConnectionsChange
      node.onConnectionsChange = function () {
        const before = rowInputs(this).length
        const out = onConnectionsChange?.apply(this, arguments)
        ensureAllRowWidgets(this)
        keepAddedRows(this)
        if (rowInputs(this).length !== before) fitHeight(this)
        return out
      }

      fitHeight(node)
      return result
    }

    // Widget values are restored by position, so row widgets have to exist
    // before litegraph's configure walks widgets_values.
    const configure = nodeType.prototype.configure
    nodeType.prototype.configure = function (info) {
      const node = this
      const savedRowInputs = (info?.inputs ?? [])
        .filter((input) => ROW_RE.test(input.name))
        .sort((a, b) => rowOrdinal(a.name) - rowOrdinal(b.name))

      node.widgets ??= []
      for (const savedInput of savedRowInputs) {
        if (node.widgets.some((widget) => widget.name === savedInput.name)) continue
        const widget = node.addWidget("string", savedInput.name, "", () => {}, { multiline: false })
        widget.label = `text ${rowOrdinal(savedInput.name) + 1}`
      }
      placeRowWidgets(node)

      const result = configure?.apply(node, arguments)

      for (const input of rowInputs(node)) {
        const label = `text ${rowOrdinal(input.name) + 1}`
        input.label = label
        input.widget = { name: input.name }
        const widget = node.widgets?.find((item) => item.name === input.name)
        if (widget) widget.label = label
      }
      ensureMinRows(node)
      ensureButton(node)
      placeRowWidgets(node)
      keepAddedRows(node)
      fitHeight(node)
      return result
    }
  },
})
