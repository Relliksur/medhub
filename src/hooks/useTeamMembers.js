import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";

export function useTeamMembers(clinicId) {
  const [members, setMembers] = useState([]);
  useEffect(() => {
    if (!clinicId) return;
    let active = true;
    (async () => {
      try {
        const list = await base44.entities.ClinicMember.filter({ organization_id: clinicId });
        if (!active) return;
        const userIds = list.map(m => m.user_id).filter(Boolean);
        let userMap = {};
        if (userIds.length > 0) {
          try {
            const users = await base44.entities.User.filter({ id: { $in: userIds } });
            users.forEach(u => {
              userMap[u.id] = u.data?.display_name || u.full_name || "";
            });
          } catch {
            // ignore — fall back to email
          }
        }
        const enriched = list.map(m => ({
          ...m,
          display_name: userMap[m.user_id] || "",
        }));
        if (active) setMembers(enriched);
      } catch {
        if (active) setMembers([]);
      }
    })();
    return () => { active = false; };
  }, [clinicId]);
  return members;
}