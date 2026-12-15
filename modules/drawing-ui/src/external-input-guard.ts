type TransferData = {
  types: readonly string[];
  items?: ArrayLike<{ kind: string; type: string }>;
  files?: ArrayLike<unknown>;
};

// Clipboard and drag data may hide file contents until drop. Type metadata
// is sufficient to reject them without reading or decoding external bytes.
export function hasExternalImageOrFile(data: TransferData | null): boolean {
  if (!data) return false;
  return Boolean(data.files?.length) ||
    Array.from(data.types).some((type) => type.toLowerCase() === "files" || type.toLowerCase().startsWith("image/")) ||
    Array.from(data.items ?? []).some((item) => item.kind === "file" || item.type.toLowerCase().startsWith("image/"));
}

export function bindExternalInputGuard(root: HTMLElement) {
  function block(event: Event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  function drag(event: DragEvent) {
    const data = event.dataTransfer;
    if (hasExternalImageOrFile(data) || Array.from(data?.types ?? []).some((type) => type === "text/uri-list")) {
      if (data) data.dropEffect = "none";
      block(event);
    }
  }
  function paste(event: ClipboardEvent) {
    if (hasExternalImageOrFile(event.clipboardData)) block(event);
  }
  root.addEventListener("dragover", drag, true);
  root.addEventListener("drop", drag, true);
  root.addEventListener("paste", paste, true);
  return {
    destroy() {
      root.removeEventListener("dragover", drag, true);
      root.removeEventListener("drop", drag, true);
      root.removeEventListener("paste", paste, true);
    },
  };
}
