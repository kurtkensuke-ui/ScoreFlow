// Backups keep sample thumbnails as /t1.png etc. Resolve them only for display
// so the same backup works on both a domain root and a Pages project URL.
export const basePath = import.meta.env.BASE_URL;
export const asset = (path: string) =>
  path.startsWith("/") ? basePath + path.slice(1) : path;
