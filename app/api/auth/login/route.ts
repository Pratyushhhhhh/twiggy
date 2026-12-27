import { login, loginInput } from "@/lib/auth";
import { body, route } from "@/lib/http";

export const POST = route(async (req) => login(await body(req, loginInput)));
