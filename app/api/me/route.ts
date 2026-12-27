import { currentUser, profileInput, updateProfile } from "@/lib/auth";
import { body, route } from "@/lib/http";

export const GET = route(currentUser);
export const PUT = route(async (req) => {
  const user = await currentUser(req);
  await updateProfile(user.id, await body(req, profileInput));
  return currentUser(req);
});
