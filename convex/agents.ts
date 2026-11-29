import { v } from "convex/values";
import { query, mutation } from "./_generated/server";
import { getActiveAgent, requireStaff, staffRole } from "./authHelpers";

export const list = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return [];
    const active = await ctx.db.query("agents").withIndex("by_isActive", (q) => q.eq("isActive", true)).collect();
    if (await getActiveAgent(ctx)) return active;
    // Requesters only see the agents working on their own tickets (to label replies).
    const myTickets = await ctx.db
      .query("tickets")
      .withIndex("by_requesterId", (q) => q.eq("requesterId", identity.subject))
      .order("desc")
      .take(50);
    const agentIds = new Set<string>();
    const authorIds = new Set<string>();
    for (const t of myTickets) {
      if (t.assignedAgentId) agentIds.add(t.assignedAgentId);
      const replies = await ctx.db.query("ticketReplies").withIndex("by_ticketId", (q) => q.eq("ticketId", t._id)).take(100);
      for (const r of replies) if (!r.isInternal) authorIds.add(r.authorId);
    }
    return active.filter((a) => agentIds.has(a._id) || authorIds.has(a.userId));
  },
});

export const getById = query({
  args: { agentId: v.id("agents") },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    if (!(await getActiveAgent(ctx))) return null;
    return await ctx.db.get(args.agentId);
  },
});

export const getByUserId = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    return await ctx.db.query("agents").withIndex("by_userId", (q) => q.eq("userId", identity.subject)).first();
  },
});

// Admin only. The department sets the staff role ("Admin", "Team Lead", anything
// else is Agent), so this can never be open to non-admins.
export const create = mutation({
  args: { userId: v.string(), department: v.string(), specialties: v.array(v.string()), maxTicketLoad: v.number() },
  handler: async (ctx, args) => {
    await requireStaff(ctx, ["Admin"]);
    return await ctx.db.insert("agents", { ...args, currentTicketCount: 0, availabilityStatus: "Available", ticketsResolved: 0, isActive: true, createdAt: Date.now() });
  },
});

// Admins can edit any agent. Other staff can only change their own availability.
export const update = mutation({
  args: { agentId: v.id("agents"), department: v.optional(v.string()), specialties: v.optional(v.array(v.string())), maxTicketLoad: v.optional(v.number()), availabilityStatus: v.optional(v.union(v.literal("Available"), v.literal("Busy"), v.literal("Away"), v.literal("Offline"))), isActive: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const me = await requireStaff(ctx);
    const isAdmin = staffRole(me) === "Admin";
    const { agentId, ...updates } = args;
    if (!isAdmin) {
      const onlyAvailability = Object.entries(updates).every(([key, val]) => key === "availabilityStatus" || val === undefined);
      if (agentId !== me._id || !onlyAvailability) throw new Error("Unauthorized");
    } else if (agentId === me._id && (args.isActive === false || (args.department !== undefined && args.department !== "Admin"))) {
      throw new Error("You can't remove your own admin access");
    }
    const filtered = Object.fromEntries(Object.entries(updates).filter(([, val]) => val !== undefined));
    await ctx.db.patch(agentId, filtered);
  },
});
