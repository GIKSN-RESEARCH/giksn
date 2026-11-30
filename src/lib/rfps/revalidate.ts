import { revalidatePath } from "next/cache";

export function revalidateRfps() {
  // This layout tag covers the index, details and generated share images,
  // including sibling navigation and dependencies on other proposals.
  revalidatePath("/rfps", "layout");
  revalidatePath("/sitemap.xml");
}
