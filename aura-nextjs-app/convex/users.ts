// convex/users.ts
import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";

// Query to get a user by username
export const getUserByUsername = query({
  args: { username: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("users")
      .withIndex("by_username", (q) => q.eq("username", args.username))
      .first();
  },
});

// Mutation to create a new user (if not found)
export const createUser = mutation({
  args: { username: v.string() },
  handler: async (ctx, args) => {
    const userId = await ctx.db.insert("users", {
      username: args.username,
      createdAt: Date.now(),
    });
    return userId;
  },
});

// Query to get user progress for all modules
export const getUserProgress = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const userProgress = await ctx.db
      .query("userProgress")
      .withIndex("by_userId", (q) => q.eq("userId", args.userId))
      .collect();

    // Optionally, enrich with module titles
    const progressWithModuleInfo = await Promise.all(
      userProgress.map(async (progress) => {
        const module = await ctx.db.get(progress.moduleId);
        return {
          ...progress,
          moduleTitle: module?.title,
          moduleSubject: module?.subject,
        };
      })
    );
    return progressWithModuleInfo;
  },
});

// Mutation to update or create user progress for a module
export const updateModuleProgress = mutation({
  args: {
    userId: v.id("users"),
    moduleId: v.id("modules"),
    status: v.union(v.literal("started"), v.literal("completed")),
    completionPercentage: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const existingProgress = await ctx.db
      .query("userProgress")
      .withIndex("by_user_module", (q) =>
        q.eq("userId", args.userId).eq("moduleId", args.moduleId)
      )
      .first();

    if (existingProgress) {
      await ctx.db.patch(existingProgress._id, {
        status: args.status,
        lastAccessed: Date.now(),
        completionPercentage: args.completionPercentage,
      });
      return existingProgress._id;
    } else {
      const newProgressId = await ctx.db.insert("userProgress", {
        userId: args.userId,
        moduleId: args.moduleId,
        status: args.status,
        lastAccessed: Date.now(),
        completionPercentage: args.completionPercentage,
      });
      return newProgressId;
    }
  },
});