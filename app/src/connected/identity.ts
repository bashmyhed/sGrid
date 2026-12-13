import type { paths } from "./api-types";
import { request } from "./client";

type Login = paths["/auth/login"]["post"];
type Credentials = Login["requestBody"]["content"]["application/json"];
type Session = Login["responses"][200]["content"]["application/json"];
type Identity =
  paths["/auth/me"]["get"]["responses"][200]["content"]["application/json"];

export async function signIn(credentials: Credentials): Promise<string> {
  const session: Session = await request("/auth/login", "POST", credentials);
  return session.access_token;
}

export async function loadIdentity(): Promise<Identity> {
  return request("/auth/me");
}
