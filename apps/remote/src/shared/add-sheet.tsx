import { ClipboardPaste, FolderArchive, Images } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "@repo/ui/components/button";
import { Textarea } from "@repo/ui/components/textarea";

import { Sheet } from "./sheet";

const TILE_CLASS =
  "flex h-28 flex-col justify-between rounded-2xl bg-secondary p-3.5 text-left text-[15px] leading-tight font-medium active:bg-accent [&_svg]:size-6";
const FILE_TYPES = ".zip,.json,.txt,.csv,image/*,video/*";

export function AddSheet({
  open,
  onOpenChange,
  onFiles,
  onWords,
  onPaste,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onFiles: (files: File[]) => void;
  onWords: (text: string) => void;
  onPaste: () => void;
  children?: React.ReactNode;
}) {
  const [words, setWords] = useState("");

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Add content"
      description="Folders inside a ZIP become categories. A backup opens as its own deck."
    >
      <div className="grid grid-cols-3 gap-3">
        <FileButton
          label="Photos, videos"
          accept="image/*,video/*"
          onFiles={onFiles}
        >
          <Images />
        </FileButton>
        <FileButton label="ZIP or files" accept={FILE_TYPES} onFiles={onFiles}>
          <FolderArchive />
        </FileButton>
        <button type="button" onClick={onPaste} className={TILE_CLASS}>
          <ClipboardPaste />
          Paste
        </button>
      </div>
      <Textarea
        value={words}
        onChange={(event) => setWords(event.target.value)}
        aria-label="Words"
        placeholder={"# Animals\nElephant\nOctopus\n# Cities\nLisbon"}
        className="mt-3 min-h-36 rounded-2xl p-4 text-base md:text-base"
      />
      <p className="mt-2 text-sm text-muted-foreground">
        One word or phrase per line. A line starting with # begins a category.
      </p>
      <Button
        className="mt-4 h-14 w-full rounded-2xl text-lg"
        disabled={!words.trim()}
        onClick={() => {
          onWords(words);
          setWords("");
        }}
      >
        Add words
      </Button>
      {children}
    </Sheet>
  );
}

function FileButton({
  label,
  accept,
  onFiles,
  children,
}: {
  label: string;
  accept: string;
  onFiles: (files: File[]) => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => ref.current?.click()}
        className={TILE_CLASS}
      >
        {children}
        {label}
      </button>
      <input
        ref={ref}
        type="file"
        multiple
        hidden
        accept={accept}
        aria-label={label}
        onChange={(event) => {
          onFiles([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />
    </>
  );
}
