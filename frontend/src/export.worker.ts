import { midi, wav } from "./tempo";
self.onmessage = (e) => {
  try {
    const { line, s, type } = e.data;
    const buffer = type === "wav" ? wav(line, s) : midi(line, s.speed).buffer;
    self.postMessage({ buffer }, { transfer: [buffer] });
  } catch (e) {
    self.postMessage({ error: String(e) });
  }
};
