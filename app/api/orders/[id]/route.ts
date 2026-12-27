import { currentUser } from "@/lib/auth";
import { cancelOrder, trackOrder } from "@/lib/commerce";
import { route } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };
export const GET = route<Ctx>(async (req, { params }) => trackOrder(await currentUser(req), (await params).id));
export const DELETE = route<Ctx>(async (req, { params }) => cancelOrder(await currentUser(req), (await params).id));
