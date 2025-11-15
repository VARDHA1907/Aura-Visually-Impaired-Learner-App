// convex/addModule.ts
import { mutation } from "../_generated/server";
import { v } from "convex/values";

export const addModule = mutation({
  args: {
    title: v.string(),
    description: v.string(),
    content: v.string(),
    spokenText: v.string(),
    subject: v.string(),
    // NEW: Include qaPairs in args
    qaPairs: v.optional(v.array(v.object({
      question: v.string(),
      answer: v.string(),
      keywords: v.array(v.string()),
    }))),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("modules", {
      title: args.title,
      description: args.description,
      content: args.content,
      spokenText: args.spokenText,
      subject: args.subject,
      createdAt: new Date().toISOString(),
      qaPairs: args.qaPairs || [], // Ensure it's an array, even if empty
    });
  },
});