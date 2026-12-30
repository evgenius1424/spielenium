import { toast } from "sonner";

export const SCREEN_COPIED = "Link copied. Whatever opens it becomes a screen.";

export async function copyLink(
  url: string,
  message = "Link copied. Whoever opens it gets the remote.",
): Promise<void> {
  try {
    await navigator.clipboard.writeText(url);
    toast.success(message);
  } catch {
    toast(url, { duration: 15_000 });
  }
}
