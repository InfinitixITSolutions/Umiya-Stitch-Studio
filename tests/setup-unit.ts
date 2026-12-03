import '@testing-library/jest-dom/vitest'

// jsdom has no pointer capture; vaul (ConfirmSheet) calls it when a sheet is dragged or tapped.
if (typeof Element !== 'undefined' && !Element.prototype.setPointerCapture) {
  Element.prototype.setPointerCapture = () => {}
  Element.prototype.releasePointerCapture = () => {}
  Element.prototype.hasPointerCapture = () => false
}
