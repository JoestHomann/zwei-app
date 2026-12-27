// Uses the system share sheet on touch devices, where installed web apps cannot
// reliably download files, and a regular download elsewhere.
const cancelled = (error) => error?.name === "AbortError";

export const canShareText = (nav = globalThis.navigator) =>
  typeof nav?.share === "function";

export async function shareText(text, nav = navigator) {
  try {
    await nav.share({ text });
    return "shared";
  } catch (error) {
    if (cancelled(error)) return "cancelled";
    throw error;
  }
}

export async function deliverFile(
  { content, name, type },
  {
    nav = navigator,
    touch = matchMedia("(pointer: coarse)").matches,
    download = downloadFile,
  } = {},
) {
  if (touch && typeof nav.share === "function") {
    const files = [new File([content], name, { type })];
    if (nav.canShare?.({ files })) {
      try {
        await nav.share({ files });
        return "shared";
      } catch (error) {
        if (cancelled(error)) return "cancelled";
        // For example, the tap no longer counts as recent. A download still works.
      }
    }
  }
  download({ content, name, type });
  return "downloaded";
}

function downloadFile({ content, name, type }) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
