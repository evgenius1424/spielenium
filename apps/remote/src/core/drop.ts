export async function readDrop(data: DataTransfer): Promise<File[]> {
  const files = [...data.files];
  const entries = [...data.items].flatMap(
    (item) => item.webkitGetAsEntry?.() ?? [],
  );
  if (!entries.some((entry) => entry.isDirectory)) return files;
  return (await Promise.all(entries.map(readEntry))).flat();
}

async function readEntry(entry: FileSystemEntry): Promise<File[]> {
  if (entry.name.startsWith(".")) return [];
  if (entry.isDirectory) {
    const children = await readDirectory(entry as FileSystemDirectoryEntry);
    return (await Promise.all(children.map(readEntry))).flat();
  }
  const file = await new Promise<File>((resolve, reject) =>
    (entry as FileSystemFileEntry).file(resolve, reject),
  );
  Object.defineProperty(file, "webkitRelativePath", {
    value: entry.fullPath.slice(1),
  });
  return [file];
}

async function readDirectory(
  directory: FileSystemDirectoryEntry,
): Promise<FileSystemEntry[]> {
  const reader = directory.createReader();
  const children: FileSystemEntry[] = [];
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject),
    );
    if (batch.length === 0) return children;
    children.push(...batch);
  }
}
