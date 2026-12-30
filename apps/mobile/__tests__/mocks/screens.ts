/** The screens every window is sized for: the window, the status and bottom bars, and the tablet scale. */
export const SCREENS = {
  "iPhone SE (1st gen)": { width: 320, height: 568, top: 20, bottom: 0, scale: 1 },
  "iPhone SE (3rd gen)": { width: 375, height: 667, top: 20, bottom: 0, scale: 1 },
  "small Android": { width: 360, height: 640, top: 24, bottom: 0, scale: 1 },
  "iPhone 13 mini": { width: 375, height: 812, top: 50, bottom: 34, scale: 1 },
  "iPhone 15 Pro": { width: 393, height: 852, top: 59, bottom: 34, scale: 1 },
  "iPhone 15 Pro Max": { width: 430, height: 932, top: 62, bottom: 34, scale: 1 },
  "iPad 10.9": { width: 820, height: 1180, top: 24, bottom: 20, scale: 1.3 },
};
export type Screen = keyof typeof SCREENS;
