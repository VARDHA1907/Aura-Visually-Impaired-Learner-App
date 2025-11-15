// convex/modules.ts
import { query } from "./_generated/server";
import { v } from "convex/values";

export const getAllModules = query({
  handler: async (ctx) => {
    return await ctx.db.query("modules").collect();
  },
});

export const getModuleById = query({
  args: { moduleId: v.id("modules") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.moduleId);
  },
});

// You would also move getSubjects and getModulesBySubject here if you want them in the same "modules" namespace
// Example:
export const getSubjects = query({
  args: {},
  handler: async (ctx) => {
    const allModules = await ctx.db.query("modules").collect();
    const uniqueSubjects = new Set<string>();
    for (const module of allModules) {
      uniqueSubjects.add(module.subject);
    }
    return Array.from(uniqueSubjects);
  },
});

export const getModulesBySubject = query({
  args: { subject: v.string() },
  handler: async (ctx, args) => {
    const results = await ctx.db
      .query("modules")
      .filter(q => q.eq(q.field("subject"), args.subject))
      .collect();
    return results;
  }
});