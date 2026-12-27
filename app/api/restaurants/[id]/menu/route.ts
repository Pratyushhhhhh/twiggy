import { currentUser } from "@/lib/auth";
import { getMenu } from "@/lib/commerce";
import { route } from "@/lib/http";

export const GET = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => getMenu(await currentUser(req), (await params).id));
