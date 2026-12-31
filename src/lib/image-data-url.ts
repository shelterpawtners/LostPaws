/**
 * An image file as a data: address. The site's content policy (vercel.json)
 * allows images from data: but not blob:, so a blob address never shows.
 */
export function imageDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error("Unreadable"));
    reader.readAsDataURL(file);
  });
}
