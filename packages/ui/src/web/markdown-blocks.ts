const documentSyntax = /^\s*(?:\[|<|:::|\$\$)/m;
const fencePattern = /^ {0,3}(`{3,}(?![^`\n]*`)|~{3,})/;
const continuation = /^(?:[ \t]|(?:[-*+]|\d{1,9}[.)])(?:[ \t]|$))/;

export function markdownBlocks(text: string): string[] {
  if (
    text.startsWith("\ufeff") ||
    text.includes("\r") ||
    documentSyntax.test(text) ||
    text.includes("[^")
  )
    return [text];
  const blocks: string[] = [];
  let start = 0;
  let offset = 0;
  let fence: string | undefined;
  let indent = 0;
  let blank = false;
  for (const line of text.split("\n")) {
    const marker = fencePattern.exec(line)?.[1];
    if (fence) {
      if (/\S/.test(line.slice(0, indent))) return [text];
      if (
        marker &&
        marker[0] === fence[0] &&
        marker.length >= fence.length &&
        line.trim() === marker
      )
        fence = undefined;
    } else if (!line.trim()) blank = true;
    else {
      if (blank && offset > start && !continuation.test(line)) {
        blocks.push(text.slice(start, offset));
        start = offset;
      }
      blank = false;
      fence = marker;
      if (marker) indent = line.indexOf(marker);
    }
    offset += line.length + 1;
  }
  blocks.push(text.slice(start));
  return blocks;
}
