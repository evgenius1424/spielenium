import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@repo/ui/components/drawer";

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
  return (
    <Drawer open={open} onOpenChange={onOpenChange} repositionInputs={false}>
      <DrawerContent className="bg-popover data-[vaul-drawer-direction=bottom]:max-h-[92dvh] data-[vaul-drawer-direction=bottom]:rounded-t-3xl">
        <div className="mx-auto w-full max-w-lg overflow-y-auto px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <DrawerTitle className="text-2xl font-semibold tracking-tight break-words">
            {title}
          </DrawerTitle>
          <DrawerDescription className="mt-1 mb-5 text-base leading-snug">
            {description}
          </DrawerDescription>
          {children}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
