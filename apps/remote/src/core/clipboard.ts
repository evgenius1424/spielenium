export type Pasted = { files: File[]; text: string };

const UNNAMED = /^image\.\w+$/i;

export function readPaste(data: DataTransfer): Pasted {
  return prefer([...data.files], data.getData("text/plain"));
}

export async function readClipboard(): Promise<Pasted> {
  const files: File[] = [];
  let text = "";
  for (const item of await navigator.clipboard.read()) {
    const type = item.types.find((name) => name.startsWith("image/"));
    if (type) {
      const extension = type.split("/")[1]!.split("+")[0];
      files.push(
        new File([await item.getType(type)], `image.${extension}`, { type }),
      );
    }
    if (item.types.includes("text/plain")) {
      text += await (await item.getType("text/plain")).text();
    }
  }
  return prefer(files, text);
}

export function isUnnamed(file: File): boolean {
  return UNNAMED.test(file.name);
}

function prefer(files: File[], text: string): Pasted {
  const isRenderedText = text.trim() !== "" && files.every(isUnnamed);
  return isRenderedText ? { files: [], text } : { files, text: "" };
}
