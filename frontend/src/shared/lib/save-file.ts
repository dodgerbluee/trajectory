/** Saves `blob` to the device as `filename`. */
export function saveFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Safari reads the file after click() returns
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
