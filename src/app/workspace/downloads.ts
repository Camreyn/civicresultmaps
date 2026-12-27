import { recordAction } from "../explorer-actions";

export function downloadBlob(filename: string, content: BlobPart[], type: string) {
  const blob = new Blob(content, { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  recordAction("download");
  URL.revokeObjectURL(url);
}

export function downloadTextFile(filename: string, content: string, type: string) {
  downloadBlob(filename, [content], type);
}

export function downloadSvgElement(elementId: string, filename: string) {
  const svg = document.getElementById(elementId);
  if (!svg) {
    return;
  }

  const content = new XMLSerializer().serializeToString(svg);
  downloadTextFile(filename, content, "image/svg+xml;charset=utf-8");
}
