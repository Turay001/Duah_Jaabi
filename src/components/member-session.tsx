import { createContext, useContext } from "react";

export const MemberSessionContext = createContext<{ signedIn: boolean; ready: boolean }>({
  signedIn: false,
  ready: false,
});

export function useMemberSession() {
  return useContext(MemberSessionContext);
}
