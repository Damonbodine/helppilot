import type { QueryCtx, MutationCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";

// HelpPilot has two kinds of people:
// - Requesters: anyone who signs up. They file tickets and only ever see their
//   own tickets, their own notifications and published knowledge articles.
// - Staff: people with an ACTIVE agent record. Only an Admin can create or
//   activate one (Admin > Team). The agent's department encodes the staff role.

export type StaffRole = "Admin" | "TeamLead" | "Agent";

export function staffRole(agent: Doc<"agents">): StaffRole {
  if (agent.department === "Admin") return "Admin";
  if (agent.department === "Team Lead") return "TeamLead";
  return "Agent";
}

/** The caller's agent record, only if it is active. Requesters get null. */
export async function getActiveAgent(ctx: QueryCtx | MutationCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  const agent = await ctx.db
    .query("agents")
    .withIndex("by_userId", (q) => q.eq("userId", identity.subject))
    .first();
  if (!agent || !agent.isActive) return null;
  return agent;
}

/** Throws unless the caller is active staff (optionally with one of `roles`). */
export async function requireStaff(ctx: QueryCtx | MutationCtx, roles?: StaffRole[]) {
  const agent = await getActiveAgent(ctx);
  if (!agent) throw new Error("Staff access required");
  if (roles && !roles.includes(staffRole(agent))) throw new Error("Unauthorized");
  return agent;
}

/** True if the caller is active staff with one of `roles`. */
export async function hasStaffRole(ctx: QueryCtx | MutationCtx, roles: StaffRole[]) {
  const agent = await getActiveAgent(ctx);
  return !!agent && roles.includes(staffRole(agent));
}
