// Test helper for text on a translucent surface (ADR 21 "Glass").
/** Colours as they land: a theme's colours fade in over a moment, which is not what is read. */
export const still = document.createElement("style");

still.textContent = "* { transition: none !important; }";
