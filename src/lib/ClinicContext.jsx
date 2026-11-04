import React, { createContext, useState, useContext, useEffect, useCallback, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { permissionsStore } from '@/lib/permissions';

const ClinicContext = createContext();

export const ClinicProvider = ({ children }) => {
  const { user, isAuthenticated } = useAuth();
  const [clinics, setClinics] = useState([]);
  const [selectedClinic, setSelectedClinic] = useState(null);
  const [loading, setLoading] = useState(true);
  const [holdings, setHoldings] = useState([]);
  const [members, setMembers] = useState([]);
  const [simulatedRole, setSimulatedRoleRaw] = useState(null);

  const setSimulatedRole = (role) => {
    setSimulatedRoleRaw(role);
    if (role) {
      permissionsStore.updateRolePermissions(role.name, role.permissions || permissionsStore.blankPerms());
      permissionsStore.setCurrentRoleOverride(role.name);
    } else {
      permissionsStore.setCurrentRoleOverride(null);
    }
  };

  useEffect(() => {
    if (isAuthenticated && user) {
      loadClinicData();
    } else {
      setClinics([]);
      setSelectedClinic(null);
      setHoldings([]);
      setSimulatedRole(null);
      setLoading(false);
    }
  }, [isAuthenticated, user]);

  // Keep a live ref to members so the realtime subscription callback below doesn't
  // need to re-subscribe every time the member list is refetched.
  const membersRef = useRef(members);
  useEffect(() => { membersRef.current = members; }, [members]);

  // Resolve the logged-in user's real permissions from their ClinicMember role and
  // push them into the permissions store so usePermissions() reflects them.
  // Admins/master get full access elsewhere; a plain member with a custom_role_id
  // needs that Role's permission map loaded.
  const resolveMyPermissions = useCallback(async () => {
    const clinicId = selectedClinic?.id;
    if (!isAuthenticated || !user || user.role === 'master' || !clinicId) {
      permissionsStore.setCurrentUserRole(null);
      return;
    }
    const myMember = membersRef.current.find(m => m.organization_id === clinicId);
    if (!myMember || myMember.role === 'admin' || !myMember.custom_role_id) {
      permissionsStore.setCurrentUserRole(null);
      return;
    }
    try {
      const roles = await base44.entities.Role.filter({ clinic_id: clinicId });
      const r = roles.find(x => x.id === myMember.custom_role_id);
      if (r) {
        permissionsStore.updateRolePermissions(r.name, r.permissions || permissionsStore.blankPerms());
        permissionsStore.setCurrentUserRole(r.name);
      } else {
        permissionsStore.setCurrentUserRole(null);
      }
    } catch {
      /* keep whatever permissions we already had */
    }
  }, [isAuthenticated, user, selectedClinic?.id]);

  useEffect(() => { resolveMyPermissions(); }, [resolveMyPermissions, members]);

  // Make permission changes land in every open session, including other users'.
  // When an admin edits a Role, Base44's realtime socket pushes the change here
  // and we re-resolve. A visibility refetch covers the case where the socket
  // dropped an event (or realtime isn't available in this environment).
  useEffect(() => {
    if (!isAuthenticated || !user || !selectedClinic?.id) return;
    const clinicId = selectedClinic.id;

    let unsubscribe;
    try {
      unsubscribe = base44.entities.Role.subscribe((event) => {
        const roleClinicId = event?.data?.clinic_id;
        if (event?.type !== 'delete' && roleClinicId && roleClinicId !== clinicId) return;
        resolveMyPermissions();
      });
    } catch {
      /* realtime unavailable — the visibility refetch below still covers it */
    }

    const onVisible = () => { if (document.visibilityState === 'visible') resolveMyPermissions(); };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      try { unsubscribe?.(); } catch { /* noop */ }
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isAuthenticated, user, selectedClinic?.id, resolveMyPermissions]);

  const loadClinicData = async () => {
    setLoading(true);
    try {
      // Master user: load all holdings
      // Load ClinicMember records for this user, matched by e-mail (case/whitespace-insensitive:
      // an invite typed as "Joao@Clinica.com" must still match a login of "joao@clinica.com", or
      // the row can never get linked and its status stays stuck on "invited" forever).
      let memberRecords = [];
      try {
        const email = (user.email || '').trim();
        memberRecords = await base44.entities.ClinicMember.filter({ email });
        if (memberRecords.length === 0 && email) {
          const escaped = email.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
          try {
            memberRecords = await base44.entities.ClinicMember.filter({
              email: { $regex: `^${escaped}$`, $options: 'i' },
            });
          } catch (e) {
            // Backend may not support case-insensitive regex filtering — fall back to none found.
          }
        }
        setMembers(memberRecords);
      } catch (e) {
        setMembers([]);
      }

      if (user.role === 'master') {
        const allHoldings = await base44.entities.Holding.list();
        setHoldings(allHoldings);
        const allOrgs = [];
        for (const h of allHoldings) {
          try {
            const orgs = await base44.entities.Organization.filter({ holding_id: h.id });
            allOrgs.push(...orgs);
          } catch (e) {}
        }
        setClinics(allOrgs);
        setSelectedClinic(prev => (prev && allOrgs.find(o => o.id === prev.id) ? prev : null));
        setLoading(false);
        return;
      }

      let clinicIds = user.clinic_ids || user.data?.clinic_ids || [];
      let holdingId = user.holding_id || user.data?.holding_id;

      // Reconcile membership from the live ClinicMember rows on EVERY load — not only when
      // clinic_ids was empty. The old code only ever linked/activated a user's very first
      // clinic: any membership added later (a new clinic, or a move to another holding) was
      // silently ignored, which is exactly why a newly added clinic never shows up and its
      // ClinicMember row stays stuck on "invited".
      //
      // Organization/CustomFieldDefinition access is scoped by a single holding_id (see their
      // RLS), so a user can be fully "in" only one holding at a time. If they still have a
      // membership in their current (cached) holding, keep it; only switch holdings when that
      // membership is gone (e.g. it was deleted after moving them elsewhere).
      if (memberRecords.length > 0) {
        const stillInCachedHolding = holdingId && memberRecords.some(m => m.holding_id === holdingId);
        if (!stillInCachedHolding) {
          const mostRecent = [...memberRecords].sort((a, b) =>
            new Date(b.updated_date || b.created_date || 0) - new Date(a.updated_date || a.created_date || 0)
          )[0];
          holdingId = mostRecent?.holding_id || holdingId;
        }

        const holdingMembers = memberRecords.filter(m => m.holding_id === holdingId);
        clinicIds = [...new Set(holdingMembers.map(m => m.organization_id).filter(Boolean))];

        // Self-heal: link + activate any of this user's own rows in the active holding that
        // aren't linked/active yet. Runs every time, so it covers every clinic they're added
        // to, not just the first.
        const needsLinking = holdingMembers.filter(m => m.user_id !== user.id || m.status !== 'active');
        if (needsLinking.length > 0) {
          try {
            await base44.entities.ClinicMember.bulkUpdate(
              needsLinking.map(m => ({ id: m.id, user_id: user.id, status: 'active' }))
            );
          } catch (e) {
            console.error('Could not auto-link ClinicMember records:', e);
          }
        }

        // Organization/CustomFieldDefinition RLS reads these cached fields directly off the
        // User record — if they drift from reality, real data silently becomes invisible.
        const cachedIds = user.clinic_ids || user.data?.clinic_ids || [];
        const cachedHoldingId = user.holding_id || user.data?.holding_id;
        const idsChanged = clinicIds.length !== cachedIds.length || clinicIds.some(id => !cachedIds.includes(id));
        if (idsChanged || holdingId !== cachedHoldingId) {
          try {
            await base44.auth.updateMe({ clinic_ids: clinicIds, holding_id: holdingId });
          } catch (e) {
            console.error('Could not sync clinic_ids/holding_id on user:', e);
          }
        }
      }

      // Load organizations (clinics) from the holding, filtered by membership
      if (holdingId) {
        const allOrgs = await base44.entities.Organization.filter({ holding_id: holdingId });
        const userOrgs = allOrgs.filter(o => clinicIds.includes(o.id));
        setClinics(userOrgs);
        setSelectedClinic(prev => (prev && userOrgs.find(o => o.id === prev.id) ? prev : (userOrgs[0] || null)));
        // Non-master users never load the full holdings list (that's master-only, above) — but
        // the sidebar still needs this one holding's own record for its name and customization.
        try {
          const ownHolding = await base44.entities.Holding.filter({ id: holdingId });
          setHoldings(ownHolding);
        } catch (e) {
          setHoldings([]);
        }
      } else {
        setClinics([]);
        setSelectedClinic(null);
      }
    } catch (error) {
      console.error('Error loading clinic data:', error);
    } finally {
      setLoading(false);
    }
  };

  const selectClinic = (clinicOrId) => {
    const clinic = typeof clinicOrId === 'string'
      ? clinics.find(c => c.id === clinicOrId)
      : clinicOrId;
    if (clinic) {
      setSelectedClinic(clinic);
      setSimulatedRole(null);
    }
  };

  const clearClinicSelection = () => {
    setSelectedClinic(null);
    setSimulatedRole(null);
  };

  const clinicRole = user?.role === 'master'
    ? 'admin'
    : (members.find(m => m.organization_id === selectedClinic?.id)?.role || null);

  return (
    <ClinicContext.Provider value={{
      clinics,
      selectedClinic,
      selectedClinicId: selectedClinic?.id,
      holdingId: selectedClinic?.holding_id || user?.holding_id || user?.data?.holding_id,
      selectClinic,
      clearClinicSelection,
      loading,
      holdings,
      members,
      clinicRole,
      reload: loadClinicData,
      isMaster: user?.role === 'master',
      simulatedRole,
      setSimulatedRole,
    }}>
      {children}
    </ClinicContext.Provider>
  );
};

export const useClinic = () => {
  const context = useContext(ClinicContext);
  if (!context) throw new Error('useClinic must be used within ClinicProvider');
  return context;
};