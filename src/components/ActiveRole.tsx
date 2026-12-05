import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { supabase } from "../lib/supabase";

type RoleState = {
  userId?: string;
  roles: string[];
  activeRole: string;
  roleError: string;
};

type RoleContext = RoleState & {
  rolePending: boolean;
  selectRole: (role: string) => void;
  refreshRoles: (preferredRole: string) => void;
};

const emptyRoles: RoleState = { roles: [], activeRole: "", roleError: "" };
const ActiveRoleContext = createContext<RoleContext>({
  ...emptyRoles,
  rolePending: false,
  selectRole: () => {},
  refreshRoles: () => {},
});

export function useActiveRole() {
  return useContext(ActiveRoleContext);
}

function readRolePreference(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storeRolePreference(key: string, role: string) {
  try {
    localStorage.setItem(key, role);
  } catch {
    // The verified role still applies for the current session.
  }
}

export function ActiveRoleProvider({
  userId,
  children,
}: {
  userId: string | undefined;
  children: ReactNode;
}) {
  const [state, setState] = useState(emptyRoles);
  const preferredRole = useRef<{ userId: string; role: string } | undefined>(
    undefined,
  );
  const [refreshVersion, setRefreshVersion] = useState(0);
  const preferenceKey = userId ? `sp_active_role:${userId}` : "";
  // A response for a previous identity never becomes navigation state.
  const currentRoles = userId && state.userId === userId ? state : emptyRoles;

  useEffect(() => {
    if (!supabase || !userId) {
      preferredRole.current = undefined;
      setState(emptyRoles);
      return;
    }
    let current = true;
    void supabase
      .from("user_roles")
      .select("role_code")
      .eq("user_id", userId)
      .is("revoked_at", null)
      .then(({ data, error }) => {
        if (!current) return;
        if (error) {
          setState({ ...emptyRoles, userId, roleError: error.message });
          return;
        }
        const roles = (data ?? []).map(({ role_code }) => String(role_code));
        const request = preferredRole.current;
        preferredRole.current = undefined;
        const preference =
          request?.userId === userId
            ? request.role
            : readRolePreference(preferenceKey);
        const activeRole =
          preference && roles.includes(preference)
            ? preference
            : (roles[0] ?? "");
        if (activeRole) storeRolePreference(preferenceKey, activeRole);
        setState({ userId, roles, activeRole, roleError: "" });
      });
    return () => {
      current = false;
    };
  }, [userId, preferenceKey, refreshVersion]);

  function selectRole(role: string) {
    if (!currentRoles.roles.includes(role)) return;
    preferredRole.current = undefined;
    storeRolePreference(preferenceKey, role);
    setState({ ...currentRoles, activeRole: role });
  }

  return (
    <ActiveRoleContext.Provider
      value={{
        ...currentRoles,
        rolePending: Boolean(userId && currentRoles.userId !== userId),
        selectRole,
        refreshRoles: (role) => {
          if (!userId) return;
          preferredRole.current = { userId, role };
          setRefreshVersion((version) => version + 1);
        },
      }}
    >
      {children}
    </ActiveRoleContext.Provider>
  );
}
