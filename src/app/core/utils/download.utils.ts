export function triggerAnchorDownload(url: string, filename: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  triggerAnchorDownload(url, filename);
  URL.revokeObjectURL(url);
}

export function downloadTextFile(
  content: string,
  mimeType: string,
  filename: string,
): void {
  const blob = new Blob([content], {type: mimeType});
  downloadBlob(blob, filename);
}
