import { manageMailbox } from "@/lib/manage-mailbox";

export async function POST(request: Request) {
  return manageMailbox(request, "disconnect");
}
