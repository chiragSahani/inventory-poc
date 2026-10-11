// A manual popover is drawn in the top layer, above an open modal <dialog>. Where popovers are missing
// (old browsers, jsdom) the element stays a plain fixed box.
export const TOP_LAYER: "manual" | undefined =
  typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype ? "manual" : undefined;
