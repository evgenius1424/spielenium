import { toast } from "sonner";

export async function copyLink(url: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(url);
    toast.success("Link copied. Whoever opens it gets the remote.");
  } catch {
    toast(url, { duration: 15_000 });
  }
}
