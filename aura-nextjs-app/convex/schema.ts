// schema.ts
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  modules: defineTable({
    title: v.string(),
    // Add an optional array of strings for alternative titles
    alternativeTitles: v.optional(v.array(v.string())),
    description: v.string(),
    content: v.string(),
    spokenText: v.string(),
    createdAt: v.string(),
    subject: v.string(),
    qaPairs: v.optional(v.array(v.object({
      question: v.string(),
      answer: v.string(),
      keywords: v.array(v.string()),
    }))),
  }),
  feedback: defineTable({
    moduleId: v.id("modules"),
    userId: v.string(),
    comments: v.string(),
    rating: v.number(),
    createdAt: v.string(),
  }),
  users: defineTable({
    username: v.string(),
    createdAt: v.number(),
  }).index("by_username", ["username"]), // Add an index for efficient username lookup

  userProgress: defineTable({
    userId: v.id("users"),
    moduleId: v.id("modules"),
    status: v.union(v.literal("started"), v.literal("completed")), // 'started' or 'completed'
    lastAccessed: v.number(),
    completionPercentage: v.optional(v.number()), // 0-100
  })
    .index("by_userId", ["userId"])
    .index("by_user_module", ["userId", "moduleId"]), // For quickly finding a specific user's progress on a module

});