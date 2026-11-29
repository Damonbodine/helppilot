import { v } from "convex/values";
import { query, mutation, internalMutation } from "./_generated/server";
import { getActiveAgent, requireStaff, staffRole } from "./authHelpers";

const roleValidator = v.union(v.literal("Requester"), v.literal("Agent"), v.literal("TeamLead"), v.literal("Admin"));

export const getCurrentUser = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const userId = identity.subject;
    // Only an ACTIVE agent record makes someone staff. Everyone else is a Requester.
    const agent = await getActiveAgent(ctx);
    return {
      userId,
      name: identity.name ?? "User",
      email: identity.email ?? "",
      imageUrl: identity.pictureUrl,
      role: agent ? staffRole(agent) : ("Requester" as const),
      agentId: agent?._id ?? null,
    };
  },
});

// Records the signed-in person on first sign-in so an Admin can find them in
// Admin > Team. Identity comes from the verified session, never the browser.
// It grants no access by itself: new people are Requesters.
export const upsertCurrentUser = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");
    const name = identity.name ?? identity.givenName ?? identity.email ?? "New user";
    const email = identity.email ?? "";
    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .unique();
    if (existing) {
      if (existing.name !== name || existing.email !== email) {
        await ctx.db.patch(existing._id, { name, email });
      }
      return existing._id;
    }
    return await ctx.db.insert("users", { clerkId: identity.subject, name, email, createdAt: Date.now() });
  },
});

// Admin only: everyone who has signed in, with their current role.
export const listWithRoles = query({
  args: {},
  handler: async (ctx) => {
    const me = await getActiveAgent(ctx);
    if (!me || staffRole(me) !== "Admin") return [];
    const users = await ctx.db.query("users").order("desc").take(500);
    return await Promise.all(
      users.map(async (u) => {
        const agent = await ctx.db
          .query("agents")
          .withIndex("by_userId", (q) => q.eq("userId", u.clerkId))
          .first();
        return {
          _id: u._id,
          clerkId: u.clerkId,
          name: u.name,
          email: u.email,
          role: agent && agent.isActive ? staffRole(agent) : ("Requester" as const),
          isMe: u.clerkId === me.userId,
        };
      })
    );
  },
});

// Admin only: make someone staff (Agent, Team Lead, Admin) or back to Requester.
export const setRole = mutation({
  args: { userId: v.id("users"), role: roleValidator },
  handler: async (ctx, args) => {
    const me = await requireStaff(ctx, ["Admin"]);
    const target = await ctx.db.get(args.userId);
    if (!target) throw new Error("User not found");
    if (target.clerkId === me.userId) throw new Error("You can't change your own role");
    const agent = await ctx.db
      .query("agents")
      .withIndex("by_userId", (q) => q.eq("userId", target.clerkId))
      .first();
    if (args.role === "Requester") {
      if (agent && agent.isActive) await ctx.db.patch(agent._id, { isActive: false, availabilityStatus: "Offline" });
    } else {
      // Agents keep their existing team (e.g. "Networking"); otherwise default to IT Support.
      const agentDepartment =
        agent && agent.department !== "Admin" && agent.department !== "Team Lead" ? agent.department : "IT Support";
      const department = args.role === "Admin" ? "Admin" : args.role === "TeamLead" ? "Team Lead" : agentDepartment;
      if (agent) {
        await ctx.db.patch(agent._id, { department, isActive: true });
      } else {
        await ctx.db.insert("agents", {
          userId: target.clerkId,
          department,
          specialties: [],
          maxTicketLoad: 10,
          currentTicketCount: 0,
          availabilityStatus: "Available",
          ticketsResolved: 0,
          isActive: true,
          createdAt: Date.now(),
        });
      }
    }
    await ctx.db.insert("auditLogs", {
      userId: me.userId,
      action: "Update",
      entityType: "UserRole",
      entityId: args.userId,
      newValue: JSON.stringify({ role: args.role }),
      createdAt: Date.now(),
    });
  },
});

// Bootstrap the first Admin in a fresh deployment. Not callable from the
// browser; run it from the Convex CLI after that person has signed in once:
//   npx convex run users:activateAdmin '{"email":"admin@example.org"}' --prod
export const activateAdmin = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    const matches = (await ctx.db.query("users").take(1000)).filter(
      (u) => u.email.toLowerCase() === args.email.toLowerCase()
    );
    if (matches.length !== 1) {
      throw new Error(`Expected one user with that email, found ${matches.length}`);
    }
    const user = matches[0];
    const agent = await ctx.db
      .query("agents")
      .withIndex("by_userId", (q) => q.eq("userId", user.clerkId))
      .first();
    if (agent) {
      await ctx.db.patch(agent._id, { department: "Admin", isActive: true });
    } else {
      await ctx.db.insert("agents", {
        userId: user.clerkId,
        department: "Admin",
        specialties: [],
        maxTicketLoad: 20,
        currentTicketCount: 0,
        availabilityStatus: "Available",
        ticketsResolved: 0,
        isActive: true,
        createdAt: Date.now(),
      });
    }
    return user._id;
  },
});
