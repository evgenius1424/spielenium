import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@repo/ui/components/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@repo/ui/components/drawer";

import { isDesktop } from "../lib/device";

const TITLE_CLASS = "text-2xl font-semibold tracking-tight break-words";
const DESCRIPTION_CLASS = "mt-1 mb-5 text-base leading-snug";

export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  if (isDesktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="block max-h-[88dvh] overflow-y-auto rounded-3xl bg-popover p-7">
          <DialogTitle className={`${TITLE_CLASS} pr-8 leading-tight`}>
            {title}
          </DialogTitle>
          <DialogDescription className={DESCRIPTION_CLASS}>
            {description}
          </DialogDescription>
          {children}
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Drawer open={open} onOpenChange={onOpenChange} repositionInputs={false}>
      <DrawerContent className="bg-popover data-[vaul-drawer-direction=bottom]:max-h-[92dvh] data-[vaul-drawer-direction=bottom]:rounded-t-3xl">
        <div className="mx-auto w-full max-w-lg overflow-y-auto px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <DrawerTitle className={TITLE_CLASS}>{title}</DrawerTitle>
          <DrawerDescription className={DESCRIPTION_CLASS}>
            {description}
          </DrawerDescription>
          {children}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
