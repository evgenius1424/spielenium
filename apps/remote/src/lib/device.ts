export const isTouch = window.matchMedia("(pointer: coarse)").matches;
export const isDesktop = window.matchMedia(
  "(min-width: 768px) and (pointer: fine)",
).matches;
export const menuKeys = /Mac/.test(navigator.platform)
  ? ["⌘", "K"]
  : ["Ctrl", "K"];
