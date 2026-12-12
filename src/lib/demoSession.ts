import { Profile } from "./types";

/** სადემონსტრაციო რეჟიმში მიმდინარე როლი — API-მ იცის, ვის აქვს მომხმარებლების მართვა. */
let actor: Profile | null = null;

export function setDemoActor(profile: Profile | null) {
  actor = profile;
}

export function getDemoActor(): Profile | null {
  return actor;
}
