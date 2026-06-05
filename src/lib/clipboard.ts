// Cross-browser clipboard copy with Safari/legacy fallback.
// Safari requires the call to happen synchronously inside a user gesture
// and only supports navigator.clipboard in secure (HTTPS) contexts.
export function copyToClipboard(text: string): boolean {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard && window.isSecureContext) {
      // Fire-and-forget; Safari resolves this within the gesture.
      navigator.clipboard.writeText(text).catch(() => {
        legacyCopy(text);
      });
      return true;
    }
    return legacyCopy(text);
  } catch {
    return legacyCopy(text);
  }
}

function legacyCopy(text: string): boolean {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "0";
    ta.style.left = "0";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    // iOS Safari needs a selection range to copy.
    const selection = document.getSelection();
    const previousRange = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    if (previousRange && selection) {
      selection.removeAllRanges();
      selection.addRange(previousRange);
    }
    return ok;
  } catch {
    return false;
  }
}
